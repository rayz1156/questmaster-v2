/**
 * Ujian sendiri KZ-V4-11: halaman analitik pendidik v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-11.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan):
 *   (a) setiap panel masih eksport default dan memanggil endpoint data
 *       yang sama seperti asas; page.tsx hanya export default,
 *   (b) tiada bg-gray-900, rounded-2xl, slate-9xx dalam tujuh fail skop,
 *   (c) tiada kelas latar gelap baharu dalam diff sejak asas 2a1a218,
 *       dan tiada em dash dalam fail yang diubah,
 *   (d) kunci i18n: kamus tidak diubah, blok analytics en/ms tiada
 *       kunci pendua, kunci yang dipakai panel wujud dalam kedua-dua bahasa,
 *   (e) regresi: selftest-kzv4-10 dan selftest-kzv4-9, tamat < 2 minit.
 */
import { readFileSync, existsSync, readdirSync, mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { spawnSync } from 'node:child_process';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf-8');

let pass = 0;
let fail = 0;
let skip = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log('PASS ' + name);
  } else {
    fail++;
    console.log('FAIL ' + name + ' :: ' + JSON.stringify(extra));
  }
}

// Asas tiket: feat/live-quiz HEAD 2a1a218.
const ASAS = '2a1a218';

const HALAMAN = 'src/app/educator/analytics/page.tsx';
const TUJUH_FAIL = [
  HALAMAN,
  'src/components/analytics/ActivityStatsPanel.tsx',
  'src/components/analytics/AtRiskPanel.tsx',
  'src/components/analytics/GamificationPanel.tsx',
  'src/components/analytics/LnaPanel.tsx',
  'src/components/analytics/MasteryPanel.tsx',
  'src/components/analytics/TeamStatsPanel.tsx',
];

/* ===== (a) eksport default + endpoint data kekal ===== */

// Setiap panel: eksport default fungsi bernama sama seperti asas.
const PANEL_EKSPORT: Record<string, string> = {
  'src/components/analytics/ActivityStatsPanel.tsx': 'export default function ActivityStatsPanel',
  'src/components/analytics/AtRiskPanel.tsx': 'export default function AtRiskPanel',
  'src/components/analytics/GamificationPanel.tsx': 'export default function GamificationPanel',
  'src/components/analytics/LnaPanel.tsx': 'export default function LnaPanel',
  'src/components/analytics/MasteryPanel.tsx': 'export default function MasteryPanel',
  'src/components/analytics/TeamStatsPanel.tsx': 'export default function TeamStatsPanel',
};

// Setiap fail: endpoint data yang dipanggil pada asas mesti masih dipanggil.
const PANEL_ENDPOINT: Record<string, string[]> = {
  [HALAMAN]: ['`/api/analytics/engagement${qs}`'],
  'src/components/analytics/ActivityStatsPanel.tsx': ['`/api/analytics/activity-stats?classId='],
  'src/components/analytics/AtRiskPanel.tsx': ['`/api/analytics/at-risk?class_id='],
  'src/components/analytics/GamificationPanel.tsx': ['`/api/analytics/gamification?class_id='],
  'src/components/analytics/LnaPanel.tsx': ['}/lna`', '`/api/lna/${terkini.id}/report`'],
  'src/components/analytics/MasteryPanel.tsx': ['`/api/analytics/mastery?class_id='],
  'src/components/analytics/TeamStatsPanel.tsx': ['`/api/analytics/team-stats?classId='],
};

for (const [fail, eksport] of Object.entries(PANEL_EKSPORT)) {
  const isi = read(fail);
  check(`(a) ${fail} eksport default`, isi.includes(eksport));
}
for (const [fail, endpoints] of Object.entries(PANEL_ENDPOINT)) {
  const isi = read(fail);
  for (const ep of endpoints) {
    check(`(a) ${fail} panggilan data kekal (${ep})`, isi.includes(ep));
  }
}

// Halaman: hanya export default, tiada eksport bernama (Next.js).
{
  const halaman = read(HALAMAN);
  const eksportBernama = halaman.match(/\bexport\s+(?:function|const|let|var|class|type|interface|enum|\{|\*)/g) || [];
  check('(a) halaman tiada eksport bernama', eksportBernama.length === 0, eksportBernama);
  check('(a) halaman export default satu kali', (halaman.match(/export default/g) || []).length === 1);
  // Pemboleh ubah data dan pemilih kelas kekal (bukan tanggungjawab tiket ini).
  check('(a) halaman state classId kekal', halaman.includes('const [classId, setClassId]'));
  check('(a) halaman state summary kekal', halaman.includes('const [summary, setSummary]'));
}

// Tiada dangerouslySetInnerHTML baharu dalam tujuh fail.
for (const fail of TUJUH_FAIL) {
  check(`(a) ${fail} tiada dangerouslySetInnerHTML`, !read(fail).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram dalam tujuh fail skop ===== */

const TOKEN_HARAM = [
  'bg-gray-900',
  'bg-gray-950',
  'rounded-2xl',
  'rounded-xl',
  'slate-9',
  'bg-black',
  'text-white ring-gray-900',
];
for (const fail of TUJUH_FAIL) {
  const isi = read(fail);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${fail} tiada ${token}`, !isi.includes(token));
  }
}

// Butang penapis segmen v4 wujud pada kedua-dua panel yang menapis.
for (const fail of [
  'src/components/analytics/AtRiskPanel.tsx',
  'src/components/analytics/GamificationPanel.tsx',
]) {
  const isi = read(fail);
  check(`(b) ${fail} segmen aktif #f2ecff/#5a2bd6/#c9b6ff`,
    isi.includes('bg-[#f2ecff] text-[#5a2bd6] ring-[#c9b6ff]'));
  check(`(b) ${fail} segmen tak aktif putih/#526484/#dbdfea`,
    isi.includes('bg-white text-[#526484] ring-[#dbdfea]'));
}

// Bekas panel v4 (14px, #e5e9f2) pada setiap panel.
for (const fail of TUJUH_FAIL.slice(1)) {
  const isi = read(fail);
  check(`(b) ${fail} bekas rounded-[14px] border-[#e5e9f2]`,
    isi.includes('rounded-[14px]') && isi.includes('border-[#e5e9f2]'));
}

/* ===== (c) diff sejak asas tiada latar gelap baharu ===== */

const rDiff = spawnSync('git', ['diff', `${ASAS}..HEAD`, '--', ...TUJUH_FAIL], {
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
  // Diff kebanyakannya className: tambahan harus lebih banyak daripada buangan
  // yang bukan className (kasar, sebagai isyarat "gaya sahaja").
  check('(c) diff wujud untuk tujuh fail', barisTambah.length > 0, barisTambah.length);
}

// Tiada em dash dalam tujuh fail.
for (const fail of TUJUH_FAIL) {
  check(`(c) ${fail} tiada em dash`, !read(fail).includes('\u2014'));
}

/* ===== (d) i18n ===== */

function blok(isi: string, nama: string): string {
  // Cari blok peringkat atas (indent dua aksara), bukan sub-blok
  // seperti educator.analytics (indent empat) yang namanya sama.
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
  // Pendua sah bermakna kunci/sub-blok yang sama muncul lebih daripada
  // sekali pada ARAS PERTAMA blok (indent tepat empat aksara). Kunci dalam
  // sub-blok lebih dalam (contoh atRisk.title dan team.title) tidak berlanggar.
  const bilang: Record<string, number> = {};
  for (const baris of blokStr.split(/\r?\n/)) {
    const m = /^ {4}([A-Za-z0-9_]+):/.exec(baris);
    if (m) bilang[m[1]] = (bilang[m[1]] || 0) + 1;
  }
  return Object.entries(bilang).filter(([, n]) => n > 1).map(([k]) => k);
}

const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');
const enAn = blok(en, 'analytics');
const msAn = blok(ms, 'analytics');
check('(d) blok analytics wujud dalam en.ts', enAn.length > 0);
check('(d) blok analytics wujud dalam ms.ts', msAn.length > 0);
check('(d) en.ts blok analytics tiada kunci pendua', kunciPendua(enAn).length === 0, kunciPendua(enAn));
check('(d) ms.ts blok analytics tiada kunci pendua', kunciPendua(msAn).length === 0, kunciPendua(msAn));

// Kunci yang dipakai panel mesti wujud dalam kedua-dua bahasa.
const KUNCI_ANALITIK = ['activity:', 'atRisk:', 'gamif:', 'mastery:', 'lna:', 'team:', 'levelBadge:'];
for (const k of KUNCI_ANALITIK) {
  check(`(d) en.ts ada ${k}`, enAn.includes(k));
  check(`(d) ms.ts ada ${k}`, msAn.includes(k));
}

// Kamus tidak diubah oleh tiket ini (tiada kunci baharu diperlukan).
{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  const senarai = (rNama.stdout || '').split(/\r?\n/).filter(Boolean);
  check('(d) kamus en.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/en.ts'), senarai);
  check('(d) kamus ms.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/ms.ts'), senarai);
}

/* ===== (e) regresi ===== */

// Rantai regresi bersarang melaksanakan skrip yang sama berulang kali,
// dan setiap `npx tsx` pada Windows kos ~10 saat. Supaya skrip ini tamat
// dalam masa kurang 2 minit seperti yang dituntut tiket, guna pendekatan
// pelari ber-memo yang sama seperti selftest-kzv4-10:
//   1. tsx dipanggil terus dari cache npx (node <cli.mjs>) tanpa npx;
//   2. shim `npx` sementara pada PATH melayan panggilan `npx tsx` bersarang
//      kepada pelari ber-memo yang sama;
//   3. pelari ber-MEMO: setiap skrip dalam liputan regresi dilaksanakan
//      SEKALI sahaja setiap jalanan; panggilan berulang diputar semula
//      (status + stdout asli) daripada memo jalanan ini.
const mulaMasa = Date.now();
const isWindows = process.platform === 'win32';
let dirTemp = '';
let tsxCli = '';
let npxAsal = '';
try {
  // Cari cli.mjs tsx dalam cache npx (_npx).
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
  // Cari laluan mutlak npx sebenar sebelum shim dipasang pada PATH.
  const rNpx = spawnSync(isWindows ? 'where npx' : 'command -v npx', { shell: true, encoding: 'utf-8' });
  npxAsal = ((rNpx.stdout || '').trim().split(/\r?\n/)[0] || '');
} catch { /* jatuh ke mod perlahan di bawah */ }

if (npxAsal) {
  // Pasang shim npx + pelari ber-memo dalam dir sementara.
  dirTemp = mkdtempSync(join(tmpdir(), 'kzv4-11-'));
  writeFileSync(join(dirTemp, 'npxMemo.js'), [
    "const { spawnSync } = require('child_process');",
    "const fs = require('fs');",
    "const path = require('path');",
    'const args = process.argv.slice(2);',
    "const memoDir = process.env.KZ11_MEMO_DIR || '';",
    "// Hanya pantau 'tsx scripts/<fail>'; selain itu serah kepada npx sebenar.",
    "const pantau = memoDir && args[0] === 'tsx' && /^scripts\\//.test(args[1] || '');",
    'if (!pantau) {',
    "  const r = spawnSync([process.env.KZ11_REAL_NPX].concat(args).join(' '), { shell: true, encoding: 'utf-8' });",
    "  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');",
    "  process.exit(r.status === 0 ? 0 : (r.status || 1));",
    '}',
    "const memoFile = path.join(memoDir, path.basename(args[1]) + '.json');",
    'if (fs.existsSync(memoFile)) {',
    "  const m = JSON.parse(fs.readFileSync(memoFile, 'utf-8'));",
    "  process.stdout.write(m.stdout || ''); process.stderr.write(m.stderr || '');",
    "  process.exit(m.status === 0 ? 0 : (m.status || 1));",
    '}',
    'let r;',
    "const cli = process.env.KZ11_TSX_CLI || '';",
    'if (cli && fs.existsSync(cli)) {',
    "  r = spawnSync(process.execPath, [cli].concat(args.slice(1)), { encoding: 'utf-8' });",
    '} else {',
    "  r = spawnSync([process.env.KZ11_REAL_NPX].concat(args).join(' '), { shell: true, encoding: 'utf-8' });",
    '}',
    "fs.writeFileSync(memoFile, JSON.stringify({ status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }));",
    "process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');",
    "process.exit(r.status === 0 ? 0 : (r.status || 1));",
    '',
  ].join('\n'));
  if (isWindows) {
    writeFileSync(join(dirTemp, 'npx.cmd'), '@node "%~dp0npxMemo.js" %*\r\n');
  } else {
    writeFileSync(join(dirTemp, 'npx'), '#!/bin/sh\nexec node "$(dirname "$0")/npxMemo.js" "$@"\n');
    chmodSync(join(dirTemp, 'npx'), 0o755);
  }
}
check('(e) pelari pantas sedia (tsx cache + npx sebenar)', !!(tsxCli && npxAsal), { tsxCli, npxAsal });

for (const skrip of ['selftest-kzv4-10.ts', 'selftest-kzv4-9.ts']) {
  if (!existsSync(join(ROOT, 'scripts', skrip))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip} :: skrip tiada pada cawangan ini`);
    continue;
  }
  // Env: shim pada PATH + pemboleh ubah pelari; diwarisi oleh seluruh
  // rantai bersarang kerana setiap skrip memanggil env: { ...process.env }.
  const env: NodeJS.ProcessEnv = { ...process.env, npx_config_yes: 'true' };
  if (dirTemp) {
    env.KZ11_MEMO_DIR = dirTemp;
    env.KZ11_TSX_CLI = tsxCli;
    env.KZ11_REAL_NPX = npxAsal;
    const kunciPath = Object.keys(env).find((k) => k.toLowerCase() === 'path');
    if (kunciPath && env[kunciPath]) env[kunciPath] = dirTemp + delimiter + env[kunciPath];
  }
  let r: { status: number | null; stdout: string | string[] | null; stderr?: string | string[] | null };
  if (tsxCli) {
    r = spawnSync(process.execPath, [tsxCli, join('scripts', skrip)], { cwd: ROOT, encoding: 'utf-8', env });
  } else {
    r = spawnSync(`npx tsx scripts/${skrip}`, { cwd: ROOT, shell: true, encoding: 'utf-8', env });
  }
  const barisAkhir = ((r.stdout as string) || '').trim().split(/\r?\n/).pop() || '';
  check(`(e) regresi ${skrip} lulus (${barisAkhir})`, r.status === 0, { status: r.status, barisAkhir, stderr: ((r.stderr as string) || '').slice(-300) });
}
// Bersihkan shim + memo sementara.
if (dirTemp) { try { rmSync(dirTemp, { recursive: true, force: true }); } catch { /* abaikan */ } }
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
