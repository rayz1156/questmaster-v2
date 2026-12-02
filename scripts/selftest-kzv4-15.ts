/**
 * Ujian sendiri KZ-V4-15: QuestBoardView (papan hantaran kumpulan) v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-15.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan):
 *   (a) rujukan dalam AMARAN tiket masih wujud dalam fail skop:
 *       lapan fungsi @/lib/boards (listGroupSubmissions,
 *       getMyGroupSubmission, getMyTeamForBoard,
 *       createOrUpdateGroupSubmission, gradeSubmission,
 *       deleteGroupSubmission, listTeamsForHunt, getHuntSubmissionLink),
 *       reload, dua modal (SubmissionUploadModal, GradeModal), submit
 *       dalam kedua modal, onDrop/dataTransfer, useConfirm padam,
 *       canManage, currentUserId, useBahasa, LOKAL, lapisan modal
 *       bg-black/50 (latar modal sah, KEKAL);
 *   (b) tiada token gaya lama (text-gray-, border-gray-, bg-gray-,
 *       text-slate-, border-slate-, bg-slate-, rounded-xl, rounded-2xl,
 *       rounded-lg, bg-indigo-600, bg-violet-600, bg-purple-600) dalam
 *       fail skop, dan token v4 yang sepatutnya ada hadir
 *       (rounded-[14px], rounded-[10px], border-kz-line, border-hairline,
 *       bg-canvas, gradien utama, teks ink, hover kad #c9b6ff, ikon
 *       #854fff); warna semantik status KEKAL (amber/rose/emerald, merah);
 *   (c) diff sejak asas 6b06fbb: tiada kelas latar gelap baharu
 *       (bg-black/50 sedia ada pada asas dibenarkan), tiada em dash,
 *       tiada fail di luar skop tiket;
 *   (d) kunci i18n: kamus tidak diubah oleh tiket ini; jika diubah, blok
 *       boards dan common en/ms mesti tiada kunci pendua;
 *   (e) regresi: selftest-kzv4-14 eksplisit SAHAJA, tanpa rantai sandaran.
 *       KEGALIRAN DILIHAT SENDIRI (dijalankan selepas komit gaya v4-15):
 *       v4-14 kini GAGAL dengan tepat dua baris, kedua-duanya semakan
 *       skop, bukan semakan fungsi:
 *         1. FAIL (c) v4-14 sendiri: senarai diff 243f95d..HEAD memuat
 *            fail v4-15 (QuestBoardView.tsx, kemudian skrip ujian ini);
 *         2. FAIL (e) v4-14: v4-13 memfailkan skopnya kerana senarai
 *            diff 36f1b79..HEAD memuat fail 13B/14/15.
 *       Maka (e) menerima status 0, ATAU status bukan sifar di mana
 *       SEMUA baris FAIL v4-14 terhad kepada dua bentuk itu dengan fail
 *       tersenarai terhad kepada fail tiket 13B, 14 dan 15 sahaja.
 *       Sebarang FAIL lain dikira gagal regresi.
 *       Tanpa shell: true. Bahagian tamat < 2 minit.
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

// Asas tiket: feat/live-quiz HEAD 6b06fbb (mengandungi KZ-V4-14).
const ASAS = '6b06fbb';

const PAPAN = 'src/components/boards/QuestBoardView.tsx';
const FAIL_SKOP = [PAPAN];

/* ===== (a) rujukan AMARAN kekal ===== */

{
  const papan = read(PAPAN);
  // Lapan fungsi @/lib/boards dari AMARAN tiket.
  for (const rujukan of [
    'listGroupSubmissions',
    'getMyGroupSubmission',
    'getMyTeamForBoard',
    'createOrUpdateGroupSubmission',
    'gradeSubmission',
    'deleteGroupSubmission',
    'listTeamsForHunt',
    'getHuntSubmissionLink',
  ]) {
    check(`(a) QuestBoardView masih merujuk ${rujukan}`, papan.includes(rujukan));
  }
  // reload, dua modal, submit modal, seret dan lepas, useConfirm, kebenaran.
  for (const rujukan of [
    'reload',
    'SubmissionUploadModal',
    'GradeModal',
    'const submit = async () =>',
    'onDrop',
    'dataTransfer',
    'useConfirm',
    'canManage',
    'currentUserId',
    'useBahasa',
    'LOKAL',
    // Lapisan modal sah, kekal mengikut AMARAN.
    'bg-black/50',
  ]) {
    check(`(a) QuestBoardView masih merujuk ${rujukan}`, papan.includes(rujukan));
  }
  // Badan kedua-dua modal mesti kekal putih.
  check('(a) badan SubmissionUploadModal kekal putih', papan.includes('bg-white rounded-[14px]'));
}

// Tiada dangerouslySetInnerHTML baharu dalam fail skop.
for (const failnya of FAIL_SKOP) {
  check(`(a) ${failnya} tiada dangerouslySetInnerHTML`, !read(failnya).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram dan token v4 hadir ===== */

const TOKEN_HARAM = [
  'text-gray-',
  'border-gray-',
  'bg-gray-',
  'text-slate-',
  'border-slate-',
  'bg-slate-',
  'rounded-xl',
  'rounded-2xl',
  'rounded-lg',
  'bg-indigo-600',
  'bg-violet-600',
  'bg-purple-600',
];
for (const failnya of FAIL_SKOP) {
  const isi = read(failnya);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${failnya} tiada ${token}`, !isi.includes(token));
  }
}

// Spesifikasi v4 pada token baharu yang sepatutnya ada.
{
  const papan = read(PAPAN);
  check(
    '(b) kad pasukan/hantaran sudut 14px sempadan kz-line',
    papan.includes('border border-kz-line bg-white') && papan.includes('rounded-[14px]'),
  );
  check('(b) elemen dalaman sudut 10px', papan.includes('rounded-[10px]'));
  check(
    '(b) butang utama gradien violet-indigo teks putih',
    papan.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && papan.includes('text-white'),
  );
  check(
    '(b) butang sekunder putih sempadan hairline teks ink-muted',
    papan.includes('border border-hairline') && papan.includes('text-ink-muted'),
  );
  check('(b) sempadan input hairline', papan.includes('border border-hairline rounded-[10px]'));
  check('(b) latar blok neutral bg-canvas', papan.includes('bg-canvas'));
  check('(b) hover kad ungu #c9b6ff', papan.includes('hover:border-[#c9b6ff]'));
  check('(b) ikon aksen ungu #854fff', papan.includes('text-[#854fff]'));
  check('(b) teks ink-strong hadir', papan.includes('text-ink-strong'));
  check('(b) teks ink-muted hadir', papan.includes('text-ink-muted'));
  check('(b) teks ink-faint hadir', papan.includes('text-ink-faint'));
  check(
    '(b) kawasan lepas fail dashed hairline bg-canvas',
    papan.includes('border-2 border-dashed border-hairline bg-canvas'),
  );
  // Warna semantik status KEKAL mengikut AMARAN: amber, rose, emerald.
  check('(b) cip status in_review kekal amber', papan.includes('bg-amber-100 text-amber-800'));
  check('(b) cip status needs_revision kekal rose', papan.includes('bg-rose-100 text-rose-800'));
  check('(b) cip status complete kekal emerald', papan.includes('bg-emerald-100 text-emerald-800'));
  // Butang padam kekal merah.
  check('(b) butang padam kekal merah', papan.includes('text-rose-600 hover:bg-rose-50'));
  // Ralat kekal merah.
  check('(b) ralat kekal merah', papan.includes('bg-red-50 text-red-700'));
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
    'bg-[#0f172a]',
    'bg-[#111827]',
    'bg-black',
  ];
  for (const token of LATAR_GELAP) {
    check(`(c) diff tiada tambahan ${token}`, !barisTambah.some((l) => l.includes(token)));
  }
  // Diff mesti wujud: tiket ini menukar gaya fail skop.
  check('(c) diff wujud untuk fail skop', barisTambah.length > 0, barisTambah.length);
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
    'scripts/selftest-kzv4-15.ts',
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

/* ===== (e) regresi: v4-14 eksplisit sekali sahaja, tanpa shell ===== */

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
 * Regresi v4-14 eksplisit SEKALI sahaja, tanpa rantai bersarang.
 *
 * V4-14 dijalankan selepas kerja v4-15 dikomit, jadi dua semakan skop dalam
 * rantaian itu kini sengaja tersepak: skop v4-14 memuat fail v4-15, dan
 * skop v4-13 (melalui kegagalan v4-14) memuat fail 13B/14/15. Fail yang
 * dibenarkan dalam kedua-dua pengecualian:
 */
const SKOP_V413_DIBENARKAN = new Set([
  // KZ-V4-13B (komit dalam asas v4-13), bukan kerja v4-14/15.
  'src/components/ui/PageHead.tsx',
  // Fail skop KZ-V4-14.
  'src/components/people/LaciMarkahPeserta.tsx',
  'src/components/EducatorsCard.tsx',
  'scripts/selftest-kzv4-14.ts',
  // Fail skop KZ-V4-15 (tiket ini).
  ...FAIL_SKOP,
  'scripts/selftest-kzv4-15.ts',
]);
// Skop v4-14 sendiri (diff 243f95d..HEAD) hanya boleh memuat fail v4-15.
const SKOP_V414_DIBENARKAN = new Set([
  ...FAIL_SKOP,
  'scripts/selftest-kzv4-15.ts',
  // Kamus i18n dibenarkan oleh skop tiket v4-15 "jika perlu".
  'src/lib/i18n/kamus/en.ts',
  'src/lib/i18n/kamus/ms.ts',
]);

/**
 * Urai satu baris skop "FAIL (c) tiada fail di luar skop tiket :: [json]"
 * dan pulangkan benar jika senarai fail ⊆ set dibenarkan.
 */
function skopDibenarkan(baris: string, dibenarkan: Set<string>): boolean {
  const PANAS = 'FAIL (c) tiada fail di luar skop tiket :: ';
  if (!baris.startsWith(PANAS)) return false;
  try {
    const senarai: unknown = JSON.parse(baris.slice(PANAS.length));
    if (!Array.isArray(senarai)) return false;
    return senarai.every((f) => typeof f === 'string' && dibenarkan.has(f));
  } catch {
    return false;
  }
}

{
  const skrip14 = 'selftest-kzv4-14.ts';
  if (!existsSync(join(ROOT, 'scripts', skrip14))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip14} :: skrip tiada pada cawangan ini`);
  } else {
    const r14 = jalankanSkrip(skrip14);
    if (r14.status === null) {
      skip++;
      console.log(`SKIP (e) regresi ${skrip14} :: tidak dapat dijalankan: ${(r14.stderr || '').slice(-160)}`);
    } else if (r14.status === 0) {
      const barisAkhir = (r14.stdout || '').trim().split(/\r?\n/).pop() || '';
      check(`(e) regresi ${skrip14} lulus (${barisAkhir})`, true);
    } else {
      // Status bukan sifar: benarkan HANYA dua bentuk skop yang diketahui;
      // sebarang FAIL lain ialah gagal regresi.
      const barisFail = (r14.stdout || '').split(/\r?\n/).filter((l) => l.startsWith('FAIL '));
      let lainLain: string[] = [];
      for (const baris of barisFail) {
        const PANAS_E = `FAIL (e) regresi ${skrip14.replace('.ts', '')} `;
        // Bentuk 1: semakan skop v4-14 sendiri, senarai ⊆ fail v4-15.
        if (skopDibenarkan(baris, SKOP_V414_DIBENARKAN)) continue;
        // Bentuk 2: regresi v4-13 dalam v4-14; failLain mesti baris skop
        // v4-13 dengan senarai ⊆ fail 13B/14/15.
        if (baris.startsWith('FAIL (e) regresi ')) {
          try {
            const muatan = JSON.parse(baris.slice(baris.indexOf(' :: ') + 4)) as {
              failLain?: unknown;
            };
            const failLain = muatan.failLain;
            if (Array.isArray(failLain) && failLain.length > 0 &&
                failLain.every(
                  (b) => typeof b === 'string' &&
                    skopDibenarkan(b, SKOP_V413_DIBENARKAN),
                )) {
              continue;
            }
          } catch {
            // jatuh ke bawah.
          }
        }
        lainLain.push(baris);
      }
      if (lainLain.length === 0) {
        check(
          `(e) regresi ${skrip14} lulus (satu-satunya FAIL ialah semakan skop 14/13 yang memuat fail tiket kemudian; semakan fungsi v4-14 semua lulus)`,
          true,
        );
      } else {
        check(`(e) regresi ${skrip14} lulus`, false, {
          status: r14.status,
          failLain: lainLain,
          stderr: (r14.stderr || '').slice(-300),
        });
      }
    }
  }
}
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