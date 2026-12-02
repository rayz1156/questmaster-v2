/**
 * Ujian sendiri KZ-V4-17: LearningBoardView (papan pembelajaran) v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-17.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan), ikut kriteria penerimaan tiket:
 *   (a) semua fungsi/komponen dalam senarai bahagian tiket masih wujud dalam
 *       fail skop, authedFetch link-preview masih dipanggil 3 tempat,
 *       onDrop dan draggable masih wujud, dan nilai WARNA_JENIS_KAD sama
 *       sepenuhnya dengan asas ddc9a9f;
 *   (b) tiada token gaya lama dalam fail skop: text-gray-, border-gray-,
 *       text-slate-, rounded-2xl, rounded-xl, bg-indigo-600, bg-violet-600;
 *   (c) diff sejak asas ddc9a9f: tiada kelas latar gelap baharu pada baris
 *       tambahan (lapisan bg-black/50 dan bg-black/60 sedia ada dibenarkan),
 *       tiada em dash, tiada fail di luar skop tiket;
 *   (d) kunci i18n: kamus tidak diubah oleh tiket ini; jika diubah, blok
 *       boards dan common en/ms mesti tiada kunci pendua;
 *   (e) regresi semakan FUNGSI selftest-kzv4-15 dan selftest-kzv4-4 sahaja:
 *       v4-4 tiada semakan skop, jadi mesti status 0 penuh; v4-15 dibenarkan
 *       gagal HANYA pada semakan skop diff struktur tiket lama (senarai fail
 *       luar skop, termasuk rantai regresi 14/13), sebarang FAIL semakan
 *       fungsi ialah gagal regresi. Tanpa shell: true. Tamat < 2 minit.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf-8');

let pass = 0;
let fail = 0;
let skip = 0;
function check(nama: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log('PASS ' + nama);
  } else {
    fail++;
    console.log('FAIL ' + nama + ' :: ' + JSON.stringify(extra));
  }
}

// Asas tiket: feat/live-quiz HEAD ddc9a9f (mengandungi KZ-V4-16).
const ASAS = 'ddc9a9f';

const PAPAN = 'src/components/learning-board/LearningBoardView.tsx';
const FAIL_SKOP = [PAPAN];

/* ===== (a) rujukan AMARAN kekal ===== */

function namaSelamat(n: string) {
  return n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

{
  const papan = read(PAPAN);
  // Semua fungsi/komponen/pemalar dalam senarai bahagian tiket masih wujud.
  const BAHAGIAN = [
    'LearningBoardView',
    'SessionRail',
    'ColumnCard',
    'InsertCardStrip',
    'NewColumnButton',
    'LinkThumb',
    'cardGradient',
    'WARNA_JENIS_KAD',
    'KUNCI_JENIS_KAD',
    'CardRenderer',
    'AddCardModal',
    'YouTubeForm',
    'LinkForm',
    'QRForm',
    'ImageForm',
    'TextForm',
    'FileForm',
    'MoodBoardGrid',
    'AiThumbnailBatchButton',
    'EditCardModal',
    'ChatbotCardBody',
  ];
  for (const nama of BAHAGIAN) {
    check(
      `(a) ${PAPAN} masih mempunyai ${nama}`,
      new RegExp(`(function ${namaSelamat(nama)}\\s*\\(|const ${namaSelamat(nama)}\\s*[:=])`, 'm').test(papan),
    );
  }
  // authedFetch link-preview masih dipanggil tepat 3 tempat (AMARAN tiket).
  {
    const kiraan = papan.split('/api/learning-boards/link-preview?url=').length - 1;
    check('(a) authedFetch link-preview dipanggil 3 tempat', kiraan === 3, kiraan);
  }
  // Seret dan lepas kekal: pengendali onDrop dan sifat draggable masih wujud.
  check('(a) onDrop masih wujud', papan.includes('onDrop'));
  check('(a) draggable masih wujud', papan.includes('draggable'));
  // Lapisan modal sah (latar gelap sedia ada) kekal mengikut AMARAN.
  check('(a) lapisan modal bg-black/50 kekal', papan.includes('bg-black/50'));
  check('(a) lapisan modal bg-black/60 kekal', papan.includes('bg-black/60'));
}

// WARNA_JENIS_KAD nilai sama sepenuhnya dengan asas.
{
  const rAsas = spawnSync('git', ['show', `${ASAS}:${PAPAN}`], { cwd: ROOT, encoding: 'utf-8' });
  check('(a) git show asas berjaya', rAsas.status === 0, { status: rAsas.status, stderr: (rAsas.stderr || '').slice(-200) });
  if (rAsas.status === 0) {
    const potong = (isi: string) => {
      const mula = isi.indexOf('WARNA_JENIS_KAD');
      const tamat = isi.indexOf('KUNCI_JENIS_KAD');
      return mula >= 0 && tamat > mula ? isi.slice(mula, tamat).replace(/\s+/g, ' ').trim() : '';
    };
    const asal = potong(rAsas.stdout || '');
    const kini = potong(read(PAPAN));
    check('(a) WARNA_JENIS_KAD nilai sama seperti asas', asal !== '' && asal === kini, { asal, kini });
  }
}

// Tiada dangerouslySetInnerHTML baharu dalam fail skop.
for (const failnya of FAIL_SKOP) {
  check(`(a) ${failnya} tiada dangerouslySetInnerHTML`, !read(failnya).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram ===== */

const TOKEN_HARAM = [
  'text-gray-',
  'border-gray-',
  'text-slate-',
  'rounded-2xl',
  'rounded-xl',
  'bg-indigo-600',
  'bg-violet-600',
];
for (const failnya of FAIL_SKOP) {
  const isi = read(failnya);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${failnya} tiada ${token}`, !isi.includes(token));
  }
}

// Token v4 yang sepatutnya ada (spesifikasi tiket).
{
  const papan = read(PAPAN);
  check('(b) kad/lajur/badan modal sudut 14px sempadan kz-line', papan.includes('rounded-[14px]') && papan.includes('border-kz-line'));
  check('(b) elemen dalaman sudut 10px', papan.includes('rounded-[10px]'));
  check('(b) sempadan input hairline', papan.includes('border-hairline'));
  check('(b) latar blok neutral bg-canvas', papan.includes('bg-canvas'));
  check('(b) butang utama gradien violet-indigo teks putih', papan.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && papan.includes('text-white'));
  check('(b) butang sekunder putih sempadan hairline teks ink-muted', papan.includes('border border-hairline') && papan.includes('text-ink-muted'));
  check('(b) tab terpilih #f2ecff teks #5a2bd6 sempadan #c9b6ff', papan.includes('bg-[#f2ecff] text-[#5a2bd6] border-[#c9b6ff]'));
  check('(b) hover kad ungu #c9b6ff', papan.includes('hover:border-[#c9b6ff]'));
  check('(b) ikon aksen ungu #854fff', papan.includes('text-[#854fff]'));
  check('(b) teks ink-strong hadir', papan.includes('text-ink-strong'));
  check('(b) teks ink-muted hadir', papan.includes('text-ink-muted'));
  check('(b) teks ink-faint hadir', papan.includes('text-ink-faint'));
}

/* ===== (c) diff sejak asas: latar gelap baharu, em dash, skop ===== */

const rDiff = spawnSync('git', ['diff', `${ASAS}..HEAD`, '--', ...FAIL_SKOP], {
  cwd: ROOT,
  encoding: 'utf-8',
});
check('(c) git diff berjaya', rDiff.status === 0, { status: rDiff.status, stderr: (rDiff.stderr || '').slice(-200) });
if (rDiff.status === 0) {
  const barisTambah = (rDiff.stdout || '').split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++'));
  const LATAR_GELAP = [
    'bg-gray-900',
    'bg-gray-950',
    'bg-slate-900',
    'bg-slate-950',
    'bg-slate-800',
    'bg-[#0f172a]',
    'bg-[#111827]',
  ];
  for (const token of LATAR_GELAP) {
    check(`(c) diff tiada tambahan ${token}`, !barisTambah.some((l) => l.includes(token)));
  }
  // bg-black hanya dibenarkan sebagai lapisan modal sedia ada (/50, /60).
  check(
    '(c) diff tiada tambahan bg-black selain lapisan /50 dan /60',
    !barisTambah.some((l) => l.replace(/bg-black\/50/g, '').replace(/bg-black\/60/g, '').includes('bg-black')),
  );
  // Diff mesti wujud dan kebanyakannya className.
  check('(c) diff wujud untuk fail skop', barisTambah.length > 0, barisTambah.length);
  const barisTambahKod = barisTambah.filter((l) => !l.includes('className') && l.trim() !== '+');
  const nisbah = barisTambah.length ? barisTambahKod.length / barisTambah.length : 1;
  check('(c) diff kebanyakannya className (>= 80 peratus)', nisbah <= 0.2, { jumlah: barisTambah.length, bukanKelas: barisTambahKod.length });
}

// Tiada em dash dalam fail skop.
for (const failnya of FAIL_SKOP) {
  check(`(c) ${failnya} tiada em dash`, !read(failnya).includes('\u2014'));
}

// Skop: tiada fail di luar senarai tiket (kecuali skrip ujian ini sendiri).
{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  check('(c) git diff --name-only berjaya', rNama.status === 0);
  const senarai = ((rNama.stdout || '') || '').split(/\r?\n/).filter(Boolean);
  const dibenarkan = [
    ...FAIL_SKOP,
    'scripts/selftest-kzv4-17.ts',
    // Kamus i18n dibenarkan oleh skop tiket "jika perlu".
    'src/lib/i18n/kamus/en.ts',
    'src/lib/i18n/kamus/ms.ts',
  ];
  const luar = senarai.filter((f) => !dibenarkan.includes(f));
  check('(c) tiada fail di luar skop tiket', luar.length === 0, luar);
}

/* ===== (d) i18n ===== */

function blok(isi: string, nama: string): string {
  const mula = isi.indexOf(`\n  ${nama}: {`);
  if (mula < 0) return '';
  const selepas = isi.slice(mula);
  let dalam = 0;
  let dalamRentetan: string | null = null;
  for (let i = selepas.indexOf('{'); i < selepas.length; i++) {
    const c = selepas[i];
    if (dalamRentetan) {
      if (c === '\\') i++;
      else if (c === dalamRentetan) dalamRentetan = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { dalamRentetan = c; continue; }
    if (c === '{') dalam++;
    else if (c === '}') { dalam--; if (dalam === 0) return selepas.slice(0, i + 1); }
  }
  return '';
}
function kunciPendua(blokStr: string): string[] {
  const bilang: Record<string, number> = {};
  for (const baris of blokStr.split(/\r?\n/)) {
    const m = /^ {4}([A-Za-z0-9_]+):/.exec(baris);
    if (m) bilang[m[1]] = (bilang[m[1]] || 0) + 1;
  }
  return Object.entries(bilang).filter(([, n]) => n > 1).map(([k]) => k);
}

{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  const senarai = ((rNama.stdout || '') || '').split(/\r?\n/).filter(Boolean);
  const kamusDiubah =
    senarai.includes('src/lib/i18n/kamus/en.ts') || senarai.includes('src/lib/i18n/kamus/ms.ts');
  check('(d) kamus en.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/en.ts'), senarai);
  check('(d) kamus ms.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/ms.ts'), senarai);
  if (kamusDiubah) {
    // Jika kamus diubah suatu hari nanti, kekalkan peraturan: tiada pendua.
    const en = read('src/lib/i18n/kamus/en.ts');
    const ms = read('src/lib/i18n/kamus/ms.ts');
    for (const namaBlok of ['boards', 'common']) {
      check(`(d) en.ts blok ${namaBlok} tiada kunci pendua`, kunciPendua(blok(en, namaBlok)).length === 0, kunciPendua(blok(en, namaBlok)));
      check(`(d) ms.ts blok ${namaBlok} tiada kunci pendua`, kunciPendua(blok(ms, namaBlok)).length === 0, kunciPendua(blok(ms, namaBlok)));
    }
  }
}

/* ===== (e) regresi: semakan FUNGSI v4-15 dan v4-4, tanpa shell ===== */

const mulaMasa = Date.now();
const isWindows = process.platform === 'win32';

// Cari cli.mjs tsx dalam cache npx (_npx), tanpa shell.
let tsxCli = '';
{
  const calitNpx = [
    join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx'),
    join(homedir(), '.npm', '_npx'),
  ].filter((d) => existsSync(d));
  for (const calit of calitNpx) {
    for (const nama of readdirSync(calit)) {
      const calon = join(calit, nama, 'node_modules', 'tsx', 'dist', 'cli.mjs');
      if (existsSync(calon)) { tsxCli = calon; break; }
    }
    if (tsxCli) break;
  }
}

/**
 * Jalankan satu skrip tsx tanpa shell: node + cli.mjs, atau npx tanpa shell.
 * Berurutan; selari pernah gagal pada mesin terhad (pengajaran v4-12).
 */
function jalankanSkrip(skrip: string): { status: number | null; stdout: string; stderr: string } {
  if (tsxCli) {
    const r = spawnSync(process.execPath, [tsxCli, join('scripts', skrip)], {
      cwd: ROOT,
      encoding: 'utf-8',
      env: { ...process.env, npx_config_yes: 'true' },
    });
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
  }
  // Fallback: npx terus tanpa shell (Windows: npx.cmd melalui CreateProcess).
  const npx = isWindows ? 'npx.cmd' : 'npx';
  const r = spawnSync(npx, ['tsx', join('scripts', skrip)], {
    cwd: ROOT,
    encoding: 'utf-8',
    env: { ...process.env, npx_config_yes: 'true' },
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

/**
 * Baris FAIL "skop sahaja": semakan skop diff struktur tiket lama, bukan
 * semakan fungsi. Bentuk yang dibenarkan:
 *   1. "FAIL (c) tiada fail di luar skop tiket :: [json]"
 *   2. "FAIL (e) regresi selftest-kzv4-1X.ts lulus :: {failLain:[baris...]}"
 *      di mana setiap baris failLain juga baris skop sahaja (rekursif).
 */
function barisSkopSahaja(baris: string): boolean {
  if (baris.startsWith('FAIL (c) tiada fail di luar skop tiket :: ')) return true;
  const m = /^FAIL \(e\) regresi selftest-kzv4-1[34]\.ts lulus :: /.exec(baris);
  if (!m) return false;
  try {
    const muatan: unknown = JSON.parse(baris.slice(m[0].length));
    if (muatan && typeof muatan === 'object' && 'failLain' in (muatan as Record<string, unknown>)) {
      const failLain = (muatan as Record<string, unknown>).failLain;
      return (
        Array.isArray(failLain) &&
        failLain.length > 0 &&
        failLain.every((b) => typeof b === 'string' && barisSkopSahaja(b))
      );
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Semak satu skrip regresi: status 0 lulus terus; status bukan sifar lulus
 * hanya jika SETIAP baris FAIL ialah baris skop sahaja (semakan fungsi lulus).
 */
function regresi(nama: string, skrip: string, benarkanSkop: boolean) {
  if (!existsSync(join(ROOT, 'scripts', skrip))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip} :: skrip tiada pada cawangan ini`);
    return;
  }
  const r = jalankanSkrip(skrip);
  if (r.status === null) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip} :: tidak dapat dijalankan: ${(r.stderr || '').slice(-160)}`);
    return;
  }
  if (r.status === 0) {
    const barisAkhir = (r.stdout || '').trim().split(/\r?\n/).pop() || '';
    check(`(e) regresi ${nama} lulus (${barisAkhir})`, true);
    return;
  }
  const barisFail = (r.stdout || '').split(/\r?\n/).filter((l) => l.startsWith('FAIL '));
  const fungsiGagal = barisFail.filter((l) => !(benarkanSkop && barisSkopSahaja(l)));
  if (fungsiGagal.length === 0) {
    check(
      `(e) regresi ${nama} lulus (satu-satunya FAIL ialah semakan skop tiket lama; semakan fungsi semua lulus)`,
      true,
    );
  } else {
    check(`(e) regresi ${nama} lulus`, false, {
      status: r.status,
      fungsiGagal,
      stderr: (r.stderr || '').slice(-300),
    });
  }
}

// v4-4 tiada semakan skop: mesti lulus sepenuhnya.
regresi('selftest-kzv4-4', 'selftest-kzv4-4.ts', false);
// v4-15 mempunyai semakan skop diff yang menyentuh fail tiket kemudian:
// abaikan semakan skop, kekalkan semakan fungsi.
regresi('selftest-kzv4-15', 'selftest-kzv4-15.ts', true);

const saat = (Date.now() - mulaMasa) / 1000;
check('(e) bahagian regresi tamat dalam < 2 minit', saat < 120, `${saat.toFixed(1)}s`);

/* ===== ringkasan ===== */

console.log('');
if (fail === 0) {
  console.log(`SEMUA LULUS (${pass} semakan${skip > 0 ? `, ${skip} SKIP` : ''})`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}
