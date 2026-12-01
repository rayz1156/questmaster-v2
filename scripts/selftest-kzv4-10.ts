/**
 * Ujian sendiri KZ-V4-10: papan hantaran v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-10.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan):
 *   (a) fungsi/rujukan dalam AMARAN tiket masih wujud dalam komponen
 *       (authedFetch, isEducator, isOwner, canEdit, SubmitModal, EditModal,
 *       pratonton pautan, seret dan lepas, cipta/sunting/padam lajur,
 *       peraturan lajur berisi tidak boleh dipadam pelajar),
 *   (b) peta warna ItemTypeBadge sepadan spesifikasi v4,
 *   (c) tiada kelas latar gelap dalam komponen dan halaman,
 *   (d) kunci i18n baharu wujud dalam en.ts DAN ms.ts tanpa pendua,
 *   (e) regresi: selftest-kzv4-9 dan selftest-kzv4-4.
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

const KOMPONEN = 'src/components/submission-board/SubmissionBoardView.tsx';
const HALAMAN = 'src/app/educator/activities/[id]/submissions/page.tsx';
const sumber = read(KOMPONEN);
const halaman = read(HALAMAN);

/* ===== (a) rujukan AMARAN masih wujud ===== */

check('(a) authedFetch wujud', sumber.includes('async function authedFetch'));
check('(a) semakan isEducator wujud', sumber.includes('const isEducator = myRole'));
check('(a) semakan isOwner wujud', sumber.includes('const isOwner = item.submitted_by === myId'));
check('(a) semakan canEdit wujud', sumber.includes('const canEdit = isOwner || isEducator'));
check('(a) SubmitModal wujud', sumber.includes('function SubmitModal'));
check('(a) EditModal wujud', sumber.includes('function EditModal'));
check('(a) laluan pratonton pautan kekal', sumber.includes('/api/learning-boards/link-preview'));
check('(a) seret dan lepas item kekal (draggable)', sumber.includes('draggable'));
check('(a) pengendali lepas kekal (onDrop)', sumber.includes('onDrop'));
check('(a) cipta lajur kekal', sumber.includes('async function createColumn'));
check('(a) namakan semula lajur kekal', sumber.includes('async function renameColumn'));
check('(a) padam lajur kekal', sumber.includes('async function deleteColumn'));
check('(a) alih item kekal', sumber.includes('async function moveItemToColumn'));
// Peraturan: pelajar tidak boleh padam lajur yang ada item.
check(
  '(a) peraturan lajur berisi kekal (pelajar)',
  sumber.includes('itemsHere.length > 0 && !isEducator')
);
// Tiada dangerouslySetInnerHTML baharu.
check('(a) tiada dangerouslySetInnerHTML', !sumber.includes('dangerouslySetInnerHTML'));

/* ===== (b) peta warna ItemTypeBadge ===== */

const mulaWarna = sumber.indexOf('const WARNA_JENIS_HANTARAN');
check('(b) peta WARNA_JENIS_HANTARAN wujud', mulaWarna >= 0);
if (mulaWarna >= 0) {
  const blokWarna = sumber.slice(mulaWarna, sumber.indexOf('};', mulaWarna) + 2);
  const warnaJenis = (jenis: string) => {
    const m = new RegExp(`${jenis}:\\s*'(#([0-9a-f]{6}))'`, 'i').exec(blokWarna);
    return m ? m[1].toLowerCase() : null;
  };
  const spec: Record<string, string> = {
    link: '#1f9254',
    image: '#b5520f',
    text: '#526484',
    file: '#854fff',
    video: '#2f6fde',
    chatbot: '#526484',
  };
  for (const [jenis, hex] of Object.entries(spec)) {
    check(`(b) warna ${jenis} = ${hex}`, warnaJenis(jenis) === hex, warnaJenis(jenis));
  }
  // Gaya label: 12px tebal huruf besar.
  check(
    '(b) label jenis 12px tebal huruf besar',
    /text-\[12px\] font-bold uppercase/.test(sumber.slice(sumber.indexOf('function ItemTypeBadge')))
  );
}

/* ===== (c) tiada latar gelap ===== */

for (const token of [
  '#0f172a',
  '#111827',
  'radial-gradient(1200px',
  'shadow-[0_10px_30px',
  'slate-900',
  'slate-950',
  'bg-gray-900',
  'bg-gray-950',
]) {
  check(`(c) komponen tiada latar gelap ${token}`, !sumber.includes(token));
}
// bg-black polos (tanpa /opasiti) hanya dibenarkan pada bingkai video;
// latar modal dibenarkan bg-black/50 dan butang atas video bg-black/70.
const hitamPolos = sumber.match(/bg-black(?![/\w])/g) || [];
check('(c) hanya satu bg-black polos (bingkai video)', hitamPolos.length === 1, hitamPolos);
check(
  '(c) bg-black polos ialah bingkai video 16/9',
  /w-full bg-black rounded-\[10px\] overflow-hidden group[\s\S]{0,200}aspectRatio: '16\/9'/.test(sumber)
);
// Butang utama v4 gradien violet-600 ke indigo-600 wujud (butang Hantar).
check(
  '(c) butang utama v4 gradien violet/indigo wujud',
  sumber.includes('from-violet-600 to-indigo-600')
);
// Segmen susun atur tiada lagi indigo pejal dengan teks putih.
check('(c) segmen susun atur tiada bg-indigo-600', !sumber.includes('bg-indigo-600'));
// Halaman senarai kelas: kad v4 dan hanya export default.
check('(c) halaman memakai sempadan kad #e5e9f2', halaman.includes('border-[#e5e9f2]'));
check('(c) halaman hover sempadan #c9b6ff', halaman.includes('hover:border-[#c9b6ff]'));
check('(c) halaman nama kelas 15px tebal', halaman.includes('text-[15px] font-bold text-[#1f2b3a]'));
const eksportBernama = halaman.match(/\bexport\s+(?:function|const|let|var|class|type|interface|enum|\{|\*)/g) || [];
check('(c) halaman tiada eksport bernama', eksportBernama.length === 0, eksportBernama);
check('(c) halaman export default satu kali', (halaman.match(/export default/g) || []).length === 1);
// Tiada em dash dalam fail yang diubah.
check('(c) komponen tiada em dash', !sumber.includes('\u2014'));
check('(c) halaman tiada em dash', !halaman.includes('\u2014'));

/* ===== (d) kunci i18n baharu tanpa pendua ===== */

function blok(isi: string, nama: string): string {
  const mula = isi.indexOf(`${nama}: {`);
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
    const m = /^\s{4,}([A-Za-z0-9_]+):/.exec(baris);
    if (m) bilang[m[1]] = (bilang[m[1]] || 0) + 1;
  }
  return Object.entries(bilang).filter(([, n]) => n > 1).map(([k]) => k);
}

const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');
const enSub = blok(en, 'submission');
const msSub = blok(ms, 'submission');
const KUNCI_BAHARU = ['typeLink', 'typeImage', 'typeVideo', 'typeFile', 'typeText', 'typeChatbot'];
for (const k of KUNCI_BAHARU) {
  check(`(d) en.ts ada kunci ${k}`, enSub.includes(k + ':'));
  check(`(d) ms.ts ada kunci ${k}`, msSub.includes(k + ':'));
}
check('(d) en.ts tiada kunci pendua dalam submission', kunciPendua(enSub).length === 0, kunciPendua(enSub));
check('(d) ms.ts tiada kunci pendua dalam submission', kunciPendua(msSub).length === 0, kunciPendua(msSub));
// Komponen memanggil kunci boards.submission.type*.
check(
  '(d) komponen memanggil kunci boards.submission.type*',
  sumber.includes("'boards.submission.typeLink'") && sumber.includes("'boards.submission.typeChatbot'")
);

/* ===== (e) regresi ===== */

// Rantai regresi bersarang (kzv4-9 -> kzv4-8 -> kzv4-7 -> kzv4-6 -> kzv4-5
// -> kzv4-4 -> kzv4-3/kzv4-2) melaksanakan skrip yang sama berulang kali,
// dan setiap `npx tsx` pada Windows kos ~10 saat. Supaya skrip ini tamat
// dalam masa kurang 2 minit seperti yang dituntut tiket:
//   1. tsx dipanggil terus dari cache npx (node <cli.mjs>) tanpa npx;
//   2. shim `npx` sementara pada PATH melayan panggilan `npx tsx` bersarang
//      kepada pelari yang sama;
//   3. pelari ber-MEMO: setiap skrip dalam liputan regresi dilaksanakan
//      SEKALI sahaja setiap jalanan; panggilan berulang diputar semula
//      (status + stdout asli) daripada memo jalanan ini. Liputan semakan
//      kekal sama: setiap skrip unik berjalan penuh sekali dan mesti lulus.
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
  dirTemp = mkdtempSync(join(tmpdir(), 'kzv4-10-'));
  writeFileSync(join(dirTemp, 'npxMemo.js'), [
    "const { spawnSync } = require('child_process');",
    "const fs = require('fs');",
    "const path = require('path');",
    'const args = process.argv.slice(2);',
    "const memoDir = process.env.KZ10_MEMO_DIR || '';",
    "// Hanya pantau 'tsx scripts/<fail>'; selain itu serah kepada npx sebenar.",
    "const pantau = memoDir && args[0] === 'tsx' && /^scripts\\//.test(args[1] || '');",
    'if (!pantau) {',
    "  const r = spawnSync([process.env.KZ10_REAL_NPX].concat(args).join(' '), { shell: true, encoding: 'utf-8' });",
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
    "const cli = process.env.KZ10_TSX_CLI || '';",
    'if (cli && fs.existsSync(cli)) {',
    '  r = spawnSync(process.execPath, [cli].concat(args.slice(1)), { encoding: \'utf-8\' });',
    '} else {',
    "  r = spawnSync([process.env.KZ10_REAL_NPX].concat(args).join(' '), { shell: true, encoding: 'utf-8' });",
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

for (const skrip of ['selftest-kzv4-9.ts', 'selftest-kzv4-4.ts']) {
  if (!existsSync(join(ROOT, 'scripts', skrip))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip} :: skrip tiada pada cawangan ini`);
    continue;
  }
  // Env: shim pada PATH + pemboleh ubah pelari; diwarisi oleh seluruh
  // rantai bersarang kerana setiap skrip memanggil env: { ...process.env }.
  const env: NodeJS.ProcessEnv = { ...process.env, npx_config_yes: 'true' };
  if (dirTemp) {
    env.KZ10_MEMO_DIR = dirTemp;
    env.KZ10_TSX_CLI = tsxCli;
    env.KZ10_REAL_NPX = npxAsal;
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
