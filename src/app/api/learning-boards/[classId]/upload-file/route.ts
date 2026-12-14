import { NextRequest, NextResponse } from 'next/server';
import { requireClassMember } from '@/lib/supabase-route';
import { assertCapability } from '@/lib/capabilities';
import { fileluUpload, fileluShareUrl, fileluDelete } from '@/lib/filelu';
import { fetchRemoteToDisk, checkRateLimit, readTmp, UploadGuardError, imejRasterSebenar } from '@/lib/upload-guard';
import { normMime } from '@/lib/sajianSelamat';
import { s5ObjectKey, s5PutStream, s5PutObject, s5DeleteObject, s5FileCode, S5_PORTFOLIO_PREFIX } from '@/lib/s5';
import { portfolioAccess } from '@/lib/portfolio-route';
import { reserveMuatNaik, rekodMuatNaik } from '@/lib/kuotaStoran';
import { failVideo, MESEJ_SEKAT_VIDEO } from '@/lib/sekatVideo';
import { ralatJson } from '@/lib/i18n/ralatApi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Tiada had tetap. MAX_UPLOAD_BYTES ialah injap operasi dengan lalai tidak
// terhad. Had fizikal sebenar ialah ruang cakera, yang disemak semasa
// penstriman, bukan nombor yang dipilih secara sewenang-wenangnya.
const MAX_BYTES: number | null = (() => {
  const raw = process.env.MAX_UPLOAD_BYTES;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
})();

const MIN_FREE_DISK_BYTES = Number(process.env.MIN_FREE_DISK_BYTES || 5 * 1024 ** 3);

function fileNameFromUrl(u: string): string {
  try {
    const last = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || '');
    return last || 'download';
  } catch {
    return 'download';
  }
}

const ALLOWED_MIME_PREFIXES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument',
  'application/vnd.ms-',
  'application/vnd.oasis.opendocument',
  'application/zip',
  'application/x-zip-compressed',
  'application/rtf',
  'application/json',
  'application/xml',
  'application/x-7z-compressed',
  'application/x-rar-compressed',
  'application/octet-stream',
  'text/',
  'image/',
  'audio/',
  'video/',
];
// KZ-039: 'video/' SENGAJA kekal dalam senarai ini. Laluan source_url
// menghidu MIME daripada bait di dalam upload-guard, dan tanpa entri ini
// upload-guard akan memintas dengan mesejnya sendiri sebelum kita dapat
// memulangkan mesej khusus sekatan video. failVideo() di bawah yang
// menolak fail video dengan 400 di kedua-dua laluan.

function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  if (i < 0 || i === name.length - 1) return '';
  return name.substring(i + 1).toLowerCase();
}

export async function POST(req: NextRequest, { params }: { params: { classId: string } }) {
  const owner = await requireClassMember(req, params.classId);
  if (owner.response) return owner.response;

  const portfolioHuntId = req.nextUrl.searchParams.get('portfolioHuntId');
  if (portfolioHuntId !== null) {
    const access = await portfolioAccess(req, portfolioHuntId, params.classId);
    if (access.response) return access.response;
    if (access.role !== 'participant') return ralatJson('Forbidden', 403);
    if (!(req.headers.get('content-type') || '').includes('multipart/form-data')) {
      return ralatJson('multipart/form-data expected', 400);
    }
  }

  // KZ-017: semakan keupayaan DIKETEGAKAN mengikut jenis fail. Imej raster
  // sebenar (dihidu daripada bait, lihat imejRasterSebenar) tidak pernah
  // disekat oleh keupayaan, jadi gate dipindahkan ke tempat bait diketahui,
  // bukan di sini sebelum badan dibaca.

  // --- Laluan source_url: pelayan yang mengambil fail, bukan model ---
  //
  // Base64 dijana sebagai output model, jadi setiap bait menjadi kos token.
  // Di sini bait tidak pernah menyentuh model langsung. Lihat lib/upload-guard.ts
  // untuk pertahanan SSRF, yang bukan pilihan: Supabase dihoskan sendiri pada
  // VPS ini, jadi URL yang tidak disemak boleh mencapai supabase-db.
  if ((req.headers.get('content-type') || '').includes('application/json')) {
    const body = await req.json().catch(() => ({}) as any);
    const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
    if (!sourceUrl) {
      return ralatJson('sourceUrl required for JSON requests', 400);
    }

    // KZ-039: fail video ditolak sebelum pengambilan supaya fail besar tidak
    // diambil hanya untuk ditolak selepas itu. Ini semakan awal nama fail dan
    // MIME yang diisytihar; MIME sebenar yang dihidu daripada bait disemak
    // semula selepas pengambilan di bawah.
    if (failVideo(String(body.fileName || fileNameFromUrl(sourceUrl)), String(body.mimeType || ''))) {
      return ralatJson(MESEJ_SEKAT_VIDEO, 400);
    }

    const rate = checkRateLimit(owner.user!.id);
    if (!rate.ok) {
      return NextResponse.json(
        { error: `Too many uploads. Try again in ${rate.retryAfterSec}s` },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      );
    }

    // Kuota disemak SEBELUM apa-apa bait diambil (tiket V2-002b). Saiz
    // jauh tidak diketahui lagi, jadi Content-Length dipercayai untuk
    // prasemakan sahaja; qm_record_upload menyemak semula dengan saiz
    // sebenar selepas muat naik.
    const declaredBytes = Number(body.size) || 0;
    if (declaredBytes > 0) {
      const kuota = await reserveMuatNaik(owner.supa, params.classId, declaredBytes, String(body.mimeType || ''));
      if (kuota) return NextResponse.json(kuota.body, { status: kuota.status });
    }

    // KZ-017 P2 (pembetulan kzsec penemuan 2 dan 3): semakan keupayaan KEMBALI
    // ke SEBELUM fetchRemoteToDisk. Tiada pengecualian imej di sini: MIME jauh
    // belum diketahui sebelum pengambilan, dan mengharapkan pelayan memuat
    // turun fail penuh hanya untuk menolak selepas itu ialah pembaziran kerja
    // pelayan dan vektor isian cakera. Jenis fail tetap ditapis oleh senarai
    // dibenarkan selepas bait dihidu. Pemanggil sudah disahkan ahli kelas oleh
    // requireClassMember.
    const cap = await assertCapability(owner.supa, owner.user!.id, 'files', { classId: params.classId });
    if (!cap.ok) return ralatJson(cap.message, cap.status);

    let remote;
    try {
      remote = await fetchRemoteToDisk(sourceUrl, {
        allowedMimePrefixes: ALLOWED_MIME_PREFIXES,
        maxBytes: MAX_BYTES,
        minFreeDiskBytes: MIN_FREE_DISK_BYTES,
        maxRedirects: 3,
      });
    } catch (e: any) {
      const status = e instanceof UploadGuardError ? e.status : 502;
      console.warn(
        `[upload-file/source_url] ditolak user=${owner.user!.id} url=${sourceUrl} sebab=${e?.message || e}`,
      );
      return NextResponse.json({ error: e?.message || 'Fetch failed' }, { status });
    }

    // Setiap laluan keluar selepas fetchRemoteToDisk berjaya mesti lalui
    // finally di bawah (remote.cleanup) supaya fail sementara qm-src-* tidak
    // tertinggal yatim pada cakera (kzsec penemuan 2).
    try {
      // KZ-017 R2-2: MIME yang dihidu daripada bait ternormal (huruf kecil,
      // tanpa parameter) sebelum digunakan untuk kuota, penyimpanan dan rekod,
      // supaya nilai seperti "image/SVG+XML" tidak kekal begitu dalam storan.
      const mimeSebenar = normMime(remote.mimeType) || 'application/octet-stream';

      // Semakan kuota dengan saiz sebenar yang diterima (bukan yang diisytihar).
      const kuotaSebenar = await reserveMuatNaik(owner.supa, params.classId, remote.bytes, mimeSebenar);
      if (kuotaSebenar) return NextResponse.json(kuotaSebenar.body, { status: kuotaSebenar.status });

      const fileName =
        (typeof body.fileName === 'string' && body.fileName.trim()) || fileNameFromUrl(remote.finalUrl);
      // KZ-039: semakan kedua dengan MIME sebenar yang dihidu daripada bait,
      // kerana pelayan jauh boleh mengisytihar apa sahaja pada header.
      if (failVideo(fileName, mimeSebenar)) {
        return ralatJson(MESEJ_SEKAT_VIDEO, 400);
      }
      const key = s5ObjectKey(fileName);
      await s5PutStream(key, readTmp(remote.tmpPath), remote.bytes, mimeSebenar);
      const fileCode = s5FileCode(key);

      // Rekod ialah penentu akhir kuota. Jika gagal (contoh kuota penuh
      // semasa fail ditransit), cuba padam fail daripada storan supaya
      // tidak ada fail yatim yang tidak dikira (kzsec 2/3).
      const rekod = await rekodMuatNaik(
        owner.supa, params.classId, fileCode, remote.bytes, mimeSebenar, 'learning_board_url');
      if (rekod) {
        const padam = await fileluDelete(fileCode);
        console.error(`[upload-file/source_url] rekod gagal, padam=${padam} code=${fileCode}`);
        return NextResponse.json(rekod.body, { status: rekod.status });
      }

      console.log(
        `[upload-file/source_url] user=${owner.user!.id} class=${params.classId} ` +
          `url=${remote.finalUrl} ips=${remote.resolvedIps.join(',')} ` +
          `bytes=${remote.bytes} mime=${mimeSebenar}`,
      );

      return NextResponse.json({
        fileCode,
        fileUrl: fileluShareUrl(fileCode),
        fileluFileUrl: `/api/learning-boards/${params.classId}/file-redirect/${fileCode}`,
        fileName,
        fileMimeType: mimeSebenar,
        fileSizeBytes: remote.bytes,
        fileExtension: extOf(fileName) || null,
        sourceUrl: remote.finalUrl,
      });
    } finally {
      await remote.cleanup();
    }
  }

  // KZ-017 R2-3 (pembetulan kzsec pusingan 2, penemuan 2): semakan pantas
  // SEBELUM badan berbilang bahagian dibaca. req.formData() menimbal seluruh
  // badan dalam memori, jadi permintaan besar daripada peminta tanpa hak
  // ditolak lebih awal. Semakan ini adalah gagal-cepat sahaja; semakan tepat
  // selepas penghiduan bait dikekalkan di bawah.
  const rate = checkRateLimit(owner.user!.id);
  if (!rate.ok) {
    return NextResponse.json(
      { error: `Too many uploads. Try again in ${rate.retryAfterSec}s` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    );
  }
  // Keupayaan dikira SEKALI di sini dan diguna semula selepas penghiduan bait
  // (jangan panggil assertCapability kali kedua). Pengguna tanpa keupayaan
  // fail hanya boleh memuat naik imej raster, jadi had 25 MB pada badan yang
  // diumumkan adalah munasabah sebagai tolakan awal tanpa membaca badan.
  const capAwal = await assertCapability(owner.supa, owner.user!.id, 'files', { classId: params.classId });
  const panjangDiumum = Number(req.headers.get('content-length') || 0);
  if (!capAwal.ok && panjangDiumum > 25 * 1024 * 1024) {
    return ralatJson('Image too large. Maximum 25 MB.', 413);
  }

  const form = await req.formData().catch(() => null);
  if (!form) return ralatJson('multipart/form-data expected', 400);

  const file = form.get('file');
  if (!(file instanceof File)) {
    return ralatJson('file field missing', 400);
  }

  if (file.size <= 0) return ralatJson('empty file', 400);
  if (MAX_BYTES && file.size > MAX_BYTES) {
    return ralatJson(`File too large. Max ${Math.round(MAX_BYTES / 1024 / 1024)} MB, set by MAX_UPLOAD_BYTES`, 413);
  }

  const mime = (file.type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  // KZ-039: failVideo SEBELUM semakan prefix supaya mesej khusus sekatan video
  // yang dipulangkan, bukan 415 "Unsupported file type" (video/ masih ada
  // dalam senarai prefix untuk kepentingan laluan source_url, lihat komentar
  // ALLOWED_MIME_PREFIXES di atas).
  if (failVideo(file.name, file.type)) {
    return ralatJson(MESEJ_SEKAT_VIDEO, 400);
  }
  const isAllowed = ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p));
  if (!isAllowed) {
    return ralatJson(`Unsupported file type: ${mime}`, 415);
  }

  // KZ-017 P1 (pembetulan kzsec penemuan 1): bait dibaca SEKALI di sini, sebelum
  // keputusan keupayaan, supaya jenis MIME untuk keupayaan dihidu daripada
  // tandatangan bait sebenar. PERHATIAN: file.type ialah Content-Type bahagian
  // multipart yang DIKAWAL KLIEN, jadi ia TIDAK dipercayai untuk keputusan
  // keupayaan (ia kekal dipakai untuk senarai dibenarkan dan FileLu sahaja).
  // Imej raster sebenar (PNG/JPEG/GIF/WebP) tidak disekat oleh keupayaan; SVG
  // dan apa-apa yang mengisytihar image/* tetapi bukan raster perlu
  // keupayaan fail, diwarisi daripada pemilik kelas. Pemanggil sudah disahkan
  // ahli kelas oleh requireClassMember.
  const arrayBuf = await file.arrayBuffer();
  const bytes = Buffer.from(arrayBuf);
  const imejRaster = imejRasterSebenar(new Uint8Array(arrayBuf));
  if (!imejRaster && !capAwal.ok) {
    // R2-3: capAwal dikira sekali sebelum formData() dan diguna semula di
    // sini, bukan semakan kedua. Imej raster sebenar tidak perlu keupayaan.
    return ralatJson(capAwal.message, capAwal.status);
  }

  // Kuota disemak SEBELUM bait dihantar ke FileLu (tiket V2-002b).
  const kuota = await reserveMuatNaik(owner.supa, params.classId, file.size, mime);
  if (kuota) return NextResponse.json(kuota.body, { status: kuota.status });

  const ext = extOf(file.name);

  if (portfolioHuntId !== null) {
    const key = s5ObjectKey(file.name, S5_PORTFOLIO_PREFIX + portfolioHuntId + '/' + owner.user!.id + '/');
    const fileCode = s5FileCode(key);
    try {
      await s5PutObject({ key, body: bytes, contentType: mime, cacheControl: 'private, no-store' });
    } catch {
      return ralatJson('Storage upload failed', 502);
    }
    const error = await rekodMuatNaik(owner.supa, params.classId, fileCode, file.size, mime, 'learning_board');
    if (error) {
      await s5DeleteObject(key).catch(() => {});
      return NextResponse.json(error.body, { status: error.status });
    }
    return NextResponse.json({
      fileCode, fileName: file.name, fileMimeType: mime, fileSizeBytes: file.size, fileExtension: ext || null,
    });
  }

  let uploaded;
  try {
    uploaded = await fileluUpload(bytes, file.name || `upload.${ext || 'bin'}`, mime);
  } catch (e: any) {
    return ralatJson(e?.message || 'FileLu upload failed', 502);
  }

  const rekod = await rekodMuatNaik(owner.supa, params.classId, uploaded.fileCode, uploaded.sizeBytes, mime, 'learning_board');
  if (rekod) {
    // Cubaan padam terbaik: jika qm_record_upload menolak, fail tidak
    // boleh kekal di storan tanpa rekod kuota (kzsec 2/3).
    const padam = await fileluDelete(uploaded.fileCode);
    console.error(`[upload-file] rekod gagal, padam=${padam} code=${uploaded.fileCode}`);
    return NextResponse.json(rekod.body, { status: rekod.status });
  }

  // Stable URL that streams the file through our server (sets correct content-type so <img>/<video> can render).
  const fileluFileUrl = `/api/learning-boards/${params.classId}/file-redirect/${uploaded.fileCode}`;
  return NextResponse.json({
    fileCode: uploaded.fileCode,
    fileUrl: fileluShareUrl(uploaded.fileCode),
    fileluFileUrl,
    fileName: uploaded.fileName,
    fileMimeType: uploaded.mimeType,
    fileSizeBytes: uploaded.sizeBytes,
    fileExtension: ext || null,
  });
}
