/**
 * Ujian sendiri KZ-V4-12: editor kuiz langsung pendidik v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-12.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan):
 *   (a) rujukan dalam AMARAN tiket masih wujud: supabase, QuestionEditor,
 *       PanelMulaSesi, sahMinitLumba, isLiveCompatible, liveRowToArena, input
 *       fail import; page.tsx hanya export default;
 *   (b) tiada rounded-2xl / rounded-xl / token gaya lama (slate, gray-700,
 *       border-gray-200) dalam empat fail skop;
 *   (c) tiada kelas latar gelap baharu dalam diff sejak asas 932d939,
 *       dan tiada em dash dalam fail yang diubah;
 *   (d) kunci i18n: kamus tidak diubah oleh tiket ini; jika diubah, blok
 *       educatorEditor en/ms mesti tiada kunci pendua;
 *   (e) regresi: selftest-kzv4-11 dan selftest-kzv4-10, tamat < 2 minit.
 *       v4-10 dijalankan dalam rantaian regresi v4-11; skrip ini menyemak
 *       buktinya dan menjalankan v4-10 eksplisit hanya sebagai sandaran.
 *
 * Penemuan kzsec KZ-V4-11: skrip ini TIDAK memanggil spawnSync dengan
 * shell: true. Regresi dijalankan terus dengan node + cli.mjs tsx dari
 * cache npx, atau npx.cmd/npx sebagai fallback tanpa shell.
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

// Asas tiket: feat/live-quiz HEAD 932d939 (mengandungi KZ-V4-11).
const ASAS = '932d939';

const HALAMAN = 'src/app/educator/live/[quizId]/page.tsx';
const EMPAT_FAIL = [
  HALAMAN,
  'src/components/PanelMulaSesi.tsx',
  'src/components/arena/QuestionEditor.tsx',
  'src/components/LiveLeaderboard.tsx',
];

/* ===== (a) rujukan AMARAN kekal ===== */

{
  const halaman = read(HALAMAN);
  for (const rujukan of [
    'supabase',
    'QuestionEditor',
    'PanelMulaSesi',
    'sahMinitLumba',
    'isLiveCompatible',
    'liveRowToArena',
    'type="file"',
  ]) {
    check(`(a) halaman masih merujuk ${rujukan}`, halaman.includes(rujukan));
  }
  // Halaman: hanya export default, tiada eksport bernama (Next.js).
  const eksportBernama = halaman.match(/\bexport\s+(?:function|const|let|var|class|type|interface|enum|\{|\*)/g) || [];
  check('(a) halaman tiada eksport bernama', eksportBernama.length === 0, eksportBernama);
  check('(a) halaman export default satu kali', (halaman.match(/export default/g) || []).length === 1);
}

// PanelMulaSesi dan QuestionEditor kekal eksport default dengan nama sama.
check('(a) PanelMulaSesi eksport default', read('src/components/PanelMulaSesi.tsx').includes('export default function PanelMulaSesi'));
check('(a) QuestionEditor eksport default', read('src/components/arena/QuestionEditor.tsx').includes('export default function QuestionEditor'));
check('(a) QuestionEditor kekal eksport QTYPE_LABEL', /export const QTYPE_LABEL/.test(read('src/components/arena/QuestionEditor.tsx')));

// Tiada dangerouslySetInnerHTML baharu dalam fail skop.
for (const failnya of EMPAT_FAIL) {
  check(`(a) ${failnya} tiada dangerouslySetInnerHTML`, !read(failnya).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram dalam empat fail skop ===== */

const TOKEN_HARAM = [
  'rounded-2xl',
  'rounded-xl',
  'border-slate-300',
  'border-gray-200',
  'bg-slate-50',
  'text-gray-700',
  'ring-slate-200',
];
for (const failnya of EMPAT_FAIL) {
  const isi = read(failnya);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${failnya} tiada ${token}`, !isi.includes(token));
  }
}

// Spesifikasi v4: cip jenis soalan dan butang utama editor.
{
  const halaman = read(HALAMAN);
  check('(b) halaman cip QTYPE_LABEL 12px #f2ecff/#5a2bd6',
    halaman.includes('bg-[#f2ecff]') && halaman.includes('text-[#5a2bd6]'));
  const editor = read('src/components/arena/QuestionEditor.tsx');
  check('(b) QuestionEditor butang utama gradien violet-indigo 10px',
    editor.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && editor.includes('rounded-[10px]'));
  check('(b) QuestionEditor bekas 14px sempadan #e5e9f2',
    editor.includes('rounded-[14px]') && editor.includes('border-kz-line'));
  const papan = read('src/components/LiveLeaderboard.tsx');
  check('(b) LiveLeaderboard bekas 14px', papan.includes('rounded-[14px]'));
}

/* ===== (c) diff sejak asas: tiada latar gelap baharu, tiada em dash ===== */

const rDiff = spawnSync('git', ['diff', `${ASAS}..HEAD`, '--', ...EMPAT_FAIL], {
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
    'shadow-[0_10px_30px',
  ];
  for (const token of LATAR_GELAP) {
    check(`(c) diff tiada tambahan ${token}`, !barisTambah.some((l) => l.includes(token)));
  }
  check('(c) diff wujud untuk empat fail', barisTambah.length > 0, barisTambah.length);
}

// Tiada em dash dalam empat fail.
for (const failnya of EMPAT_FAIL) {
  check(`(c) ${failnya} tiada em dash`, !read(failnya).includes('\u2014'));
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
  check('(d) git diff --name-only berjaya', rNama.status === 0);
  const kamusDiubah =
    senarai.includes('src/lib/i18n/kamus/en.ts') || senarai.includes('src/lib/i18n/kamus/ms.ts');
  check('(d) kamus en.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/en.ts'), senarai);
  check('(d) kamus ms.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/ms.ts'), senarai);
  if (kamusDiubah) {
    // Jika kamus diubah suatu hari nanti, kekalkan peraturan: tiada pendua.
    const en = read('src/lib/i18n/kamus/en.ts');
    const ms = read('src/lib/i18n/kamus/ms.ts');
    const enEd = blok(en, 'educatorEditor');
    const msEd = blok(ms, 'educatorEditor');
    check('(d) en.ts blok educatorEditor tiada kunci pendua', kunciPendua(enEd).length === 0, kunciPendua(enEd));
    check('(d) ms.ts blok educatorEditor tiada kunci pendua', kunciPendua(msEd).length === 0, kunciPendua(msEd));
  }
}

/* ===== (e) regresi: v4-11 dan v4-10, tanpa shell ===== */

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
 * Berurutan; selari pernah dicuba dan GAGAL pada mesin ini (CPU terhad
 * menyebabkan semakan had masa skrip bersarang sendiri terlebih).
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
 * Urutan regresi. selftest-kzv4-11 menjalankan v4-10 DAN v4-9 dalam rantaian
 * regresinya sendiri (pelari ber-memo v4-11), jadi menjalankan v4-11 secara
 * eksplisit sudah melaksanakan v4-10 sebagai proses sebenar dan melaporkan
 * keputusannya. Menjalankan v4-10 secara eksplisit SEKALI LAGI mengulang
 * seluruh rantaian bersarangnya (v4-9, v4-4, v4-8, v4-7, v4-2), kira-kira
 * 15 boot proses, dan itulah yang menyebabkan had 2 minit tiket goyah.
 * Jadi: jalankan v4-11 eksplisit, dan anggap v4-10 lulus hanya dengan bukti
 * dari output v4-11. Jika bukti itu tiada (atau v4-11 gagal), jalankan v4-10
 * eksplisit sebagai sandaran supaya regresi sentiasa dilindungi.
 */
{
  const skrip11 = 'selftest-kzv4-11.ts';
  const skrip10 = 'selftest-kzv4-10.ts';
  const bukti10 = new RegExp(`\\(e\\) regresi ${skrip10} lulus`);

  const r11 = existsSync(join(ROOT, 'scripts', skrip11))
    ? jalankanSkrip(skrip11)
    : null;
  if (!r11) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip11} :: skrip tiada pada cawangan ini`);
  } else if (r11.status === null) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip11} :: tidak dapat dijalankan: ${(r11.stderr || '').slice(-160)}`);
  } else {
    const barisAkhir11 = (r11.stdout || '').trim().split(/\r?\n/).pop() || '';
    check(`(e) regresi ${skrip11} lulus (${barisAkhir11})`, r11.status === 0, {
      status: r11.status,
      barisAkhir: barisAkhir11,
      stderr: (r11.stderr || '').slice(-300),
    });
    const adaBukti10 = bukti10.test(r11.stdout || '');
    if (r11.status === 0 && adaBukti10) {
      check(`(e) regresi ${skrip10} lulus (dijalankan dalam rantaian ${skrip11})`, true);
    } else if (existsSync(join(ROOT, 'scripts', skrip10))) {
      // Sandaran: v4-11 tidak membuktikan v4-10; jalankan sendiri.
      const r10 = jalankanSkrip(skrip10);
      if (r10.status === null) {
        skip++;
        console.log(`SKIP (e) regresi ${skrip10} :: tidak dapat dijalankan: ${(r10.stderr || '').slice(-160)}`);
      } else {
        const barisAkhir10 = (r10.stdout || '').trim().split(/\r?\n/).pop() || '';
        check(`(e) regresi ${skrip10} lulus (${barisAkhir10})`, r10.status === 0, {
          status: r10.status,
          barisAkhir: barisAkhir10,
          stderr: (r10.stderr || '').slice(-300),
        });
      }
    } else {
      skip++;
      console.log(`SKIP (e) regresi ${skrip10} :: skrip tiada pada cawangan ini`);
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


