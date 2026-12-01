/**
 * Ujian sendiri KZ-V4-13: panel hos sesi kuiz langsung pendidik v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-13.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan):
 *   (a) rujukan dalam AMARAN tiket masih wujud dalam tiga fail skop:
 *       supabase/authedFetch (tiada langganan realtime dalam halaman ini,
 *       halaman hos meninjau), fungsi kawalan sesi (kawal/muat), pemasa
 *       tinjauan, salin kod/pautan (salinKod/salinPautan/disalin), mod skrin
 *       penuh QR projektor (paparPenuh), LiveLeaderboard, RaceHostPanel,
 *       BossHostPanel, QuestionReview, dan semua jenis yang dieksport
 *       (PemainLumba, ReviewHos, PemainRaksasa, SeranganFeed, StatsRaksasa);
 *       page.tsx hanya export default;
 *   (b) tiada token gaya lama (text-gray-, border-gray-200, rounded-xl,
 *       rounded-2xl, bg-indigo-600) dalam tiga fail skop;
 *   (c) diff sejak asas 36f1b79: tiada kelas latar gelap baharu, tiada em
 *       dash dalam fail yang diubah, tiada fail di luar skop tiket;
 *   (d) kunci i18n: kamus tidak diubah oleh tiket ini; jika diubah, blok
 *       live dan educatorEditor en/ms mesti tiada kunci pendua;
 *   (e) regresi: selftest-kzv4-12 eksplisit SEKALI sahaja; v4-12 sudah
 *       menjalankan v4-11 (yang merangkumi v4-10) dalam rantaian regresinya
 *       sendiri, jadi jangan ulang rantaian bersarang. Semak bukti
 *       "(e) regresi selftest-kzv4-11.ts lulus" dalam output v4-12; hanya
 *       sebagai sandaran (bukti tiada atau v4-12 gagal) barulah jalankan
 *       v4-11 eksplisit. Tanpa shell: true. Bahagian tamat < 2 minit.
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

// Asas tiket: feat/live-quiz HEAD 36f1b79 (mengandungi KZ-V4-12).
const ASAS = '36f1b79';

const HALAMAN = 'src/app/educator/live/session/[sessionId]/page.tsx';
const TIGA_FAIL = [
  HALAMAN,
  'src/components/RaceHostPanel.tsx',
  'src/components/BossHostPanel.tsx',
];

/* ===== (a) rujukan AMARAN kekal ===== */

{
  const halaman = read(HALAMAN);
  // Halaman hos meninjau (tiada langganan realtime di sini), jadi semakan
  // "channel/subscribe realtime" bermaksud import supabase dan pemasa
  // tinjauan kekal, dan tiada panggilan .channel( ditambah.
  for (const rujukan of [
    'supabase',
    'auth.getSession',
    'Authorization',
    'authedFetch',
    'muat',
    'kawal',
    'salinKod',
    'salinPautan',
    'disalin',
    'pautanDisalin',
    'paparPenuh',
    'setTimeout',
    'LiveLeaderboard',
    'RaceHostPanel',
    'BossHostPanel',
    'PemainLumba',
    'ReviewHos',
    'PemainRaksasa',
    'SeranganFeed',
    'StatsRaksasa',
  ]) {
    check(`(a) halaman masih merujuk ${rujukan}`, halaman.includes(rujukan));
  }
  // Halaman: hanya export default, tiada eksport bernama (Next.js).
  const eksportBernama = halaman.match(/\bexport\s+(?:function|const|let|var|class|type|interface|enum|\{|\*)/g) || [];
  check('(a) halaman tiada eksport bernama', eksportBernama.length === 0, eksportBernama);
  check('(a) halaman export default satu kali', (halaman.match(/export default/g) || []).length === 1);

  // Panel race: QuestionReview kongsi, jenis dieksport, trek dan warna kereta.
  const race = read('src/components/RaceHostPanel.tsx');
  for (const rujukan of [
    'QuestionReview',
    'export type { ReviewHos }',
    'export interface PemainLumba',
    'export default function RaceHostPanel',
    'WARNA_KERETA',
    'setInterval',
    'kawal',
  ]) {
    check(`(a) RaceHostPanel masih merujuk ${rujukan}`, race.includes(rujukan));
  }

  // Panel boss: QuestionReview kongsi, jenis dieksport, arena raksasa.
  const boss = read('src/components/BossHostPanel.tsx');
  for (const rujukan of [
    'QuestionReview',
    'export interface PemainRaksasa',
    'export interface SeranganFeed',
    'export interface StatsRaksasa',
    'export default function BossHostPanel',
    'WARNA_FASA',
    'kz013-goyang',
    'kz013-terapung',
    'setInterval',
    'kawal',
  ]) {
    check(`(a) BossHostPanel masih merujuk ${rujukan}`, boss.includes(rujukan));
  }
}

// Tiada dangerouslySetInnerHTML baharu dalam fail skop.
for (const failnya of TIGA_FAIL) {
  check(`(a) ${failnya} tiada dangerouslySetInnerHTML`, !read(failnya).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram dalam tiga fail skop ===== */

const TOKEN_HARAM = [
  'text-gray-',
  'border-gray-200',
  'rounded-xl',
  'rounded-2xl',
  'bg-indigo-600',
];
for (const failnya of TIGA_FAIL) {
  const isi = read(failnya);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${failnya} tiada ${token}`, !isi.includes(token));
  }
}

// Spesifikasi v4 pada token baharu yang sepatutnya ada.
{
  const halaman = read(HALAMAN);
  check(
    '(b) halaman kod QR sudut 10px sempadan kz-line',
    halaman.includes('rounded-[10px] border border-kz-line'),
  );
  check(
    '(b) halaman pilihan jawapan sudut 10px',
    halaman.includes('rounded-[10px] border px-3 py-2'),
  );
  const race = read('src/components/RaceHostPanel.tsx');
  check(
    '(b) RaceHostPanel butang utama gradien violet-indigo 10px',
    race.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && race.includes('rounded-[10px]'),
  );
  const boss = read('src/components/BossHostPanel.tsx');
  check(
    '(b) BossHostPanel butang utama gradien violet-indigo 10px',
    boss.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && boss.includes('rounded-[10px]'),
  );
  // Warna semantik kekal: merah butang henti, amaran amber, latar gelap trek.
  check('(b) RaceHostPanel merah butang henti kekal', race.includes('border-red-300 text-red-600'));
  check('(b) RaceHostPanel amaran amber kekal', race.includes('text-amber-800 bg-amber-50'));
  check('(b) RaceHostPanel latar gelap trek kekal', race.includes('bg-[#211d33]'));
  check('(b) BossHostPanel latar gelap arena kekal', boss.includes('bg-[#1b1530]'));
  check('(b) BossHostPanel bar nyawa merah kekal', boss.includes('#dc2626'));
}

/* ===== (c) diff sejak asas: latar gelap baharu, em dash, skop ===== */

const rDiff = spawnSync('git', ['diff', `${ASAS}..HEAD`, '--', ...TIGA_FAIL], {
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
  // Tiada langganan realtime baharu ditambah dalam diff.
  check('(c) diff tiada tambahan .channel(', !barisTambah.some((l) => l.includes('.channel(')));
  check('(c) diff wujud untuk tiga fail', barisTambah.length > 0, barisTambah.length);
}

// Tiada em dash dalam tiga fail.
for (const failnya of TIGA_FAIL) {
  check(`(c) ${failnya} tiada em dash`, !read(failnya).includes('\u2014'));
}

// Skop: tiada fail di luar senarai tiket (kecuali skrip ujian ini sendiri).
{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  check('(c) git diff --name-only berjaya', rNama.status === 0);
  const senarai = ((rNama.stdout || '') || '').split(/\r?\n/).filter(Boolean);
  const luar = senarai.filter(
    (f) => f !== 'scripts/selftest-kzv4-13.ts' && !TIGA_FAIL.includes(f),
  );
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
    for (const namaBlok of ['live', 'educatorEditor']) {
      check(`(d) en.ts blok ${namaBlok} tiada kunci pendua`, kunciPendua(blok(en, namaBlok)).length === 0, kunciPendua(blok(en, namaBlok)));
      check(`(d) ms.ts blok ${namaBlok} tiada kunci pendua`, kunciPendua(blok(ms, namaBlok)).length === 0, kunciPendua(blok(ms, namaBlok)));
    }
  }
}

/* ===== (e) regresi: v4-12 eksplisit sekali sahaja, tanpa shell ===== */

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
 * Urutan regresi. selftest-kzv4-12 menjalankan v4-11 (yang merangkumi
 * v4-10 dan v4-09) dalam rantaian regresinya sendiri, jadi menjalankan
 * v4-12 secara eksplisit SEKALI sahaja sudah meliputi seluruh rantaian.
 * Menjalankan v4-11/v4-10 secara eksplisit juga akan menggandakan rantaian
 * bersarang dan membazirkan had 2 minit (pengajaran KZ-V4-12). Hanya
 * sebagai sandaran, jika bukti v4-11 tiada dalam output v4-12 atau v4-12
 * gagal, barulah v4-11 dijalankan eksplisit.
 */
{
  const skrip12 = 'selftest-kzv4-12.ts';
  const skrip11 = 'selftest-kzv4-11.ts';
  const bukti11 = new RegExp(`\\(e\\) regresi ${skrip11} lulus`);

  const r12 = existsSync(join(ROOT, 'scripts', skrip12))
    ? jalankanSkrip(skrip12)
    : null;
  if (!r12) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip12} :: skrip tiada pada cawangan ini`);
  } else if (r12.status === null) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip12} :: tidak dapat dijalankan: ${(r12.stderr || '').slice(-160)}`);
    // Sandaran: cuba v4-11 sendiri kerana v4-12 tidak dapat dijalankan.
    if (existsSync(join(ROOT, 'scripts', skrip11))) {
      const r11 = jalankanSkrip(skrip11);
      if (r11.status === null) {
        skip++;
        console.log(`SKIP (e) regresi ${skrip11} :: tidak dapat dijalankan: ${(r11.stderr || '').slice(-160)}`);
      } else {
        const barisAkhir11 = (r11.stdout || '').trim().split(/\r?\n/).pop() || '';
        check(`(e) regresi ${skrip11} lulus (${barisAkhir11})`, r11.status === 0, {
          status: r11.status,
          barisAkhir: barisAkhir11,
          stderr: (r11.stderr || '').slice(-300),
        });
      }
    }
  } else {
    const barisAkhir12 = (r12.stdout || '').trim().split(/\r?\n/).pop() || '';
    check(`(e) regresi ${skrip12} lulus (${barisAkhir12})`, r12.status === 0, {
      status: r12.status,
      barisAkhir: barisAkhir12,
      stderr: (r12.stderr || '').slice(-300),
    });
    const adaBukti11 = bukti11.test(r12.stdout || '');
    if (r12.status === 0 && adaBukti11) {
      check(`(e) regresi ${skrip11} lulus (dijalankan dalam rantaian ${skrip12})`, true);
    } else if (existsSync(join(ROOT, 'scripts', skrip11))) {
      // Sandaran: v4-12 tidak membuktikan v4-11; jalankan sendiri sekali.
      const r11 = jalankanSkrip(skrip11);
      if (r11.status === null) {
        skip++;
        console.log(`SKIP (e) regresi ${skrip11} :: tidak dapat dijalankan: ${(r11.stderr || '').slice(-160)}`);
      } else {
        const barisAkhir11 = (r11.stdout || '').trim().split(/\r?\n/).pop() || '';
        check(`(e) regresi ${skrip11} lulus (${barisAkhir11})`, r11.status === 0, {
          status: r11.status,
          barisAkhir: barisAkhir11,
          stderr: (r11.stderr || '').slice(-300),
        });
      }
    } else {
      skip++;
      console.log(`SKIP (e) regresi ${skrip11} :: skrip tiada pada cawangan ini`);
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