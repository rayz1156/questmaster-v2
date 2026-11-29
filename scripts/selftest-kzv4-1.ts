/**
 * Ujian sendiri KZ-V4-1: token v4 dan rangka bersama.
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-1.ts
 *
 * Semakan statik terhadap fail sumber sahaja; tidak menyentuh pangkalan
 * data. Kenapa fail ini wujud: kriteria penerimaan tiket KZ-V4-1 tidak
 * boleh disahkan oleh `npx tsc` mahupun `npm run build`, dan gelombang
 * begini (ganti sudut merentas 45 fail) sangat senyap menghilangkan
 * satu baris. Skrip ini memeriksa:
 *   (a) tiada `rounded-[4px]` yang tertinggal di bawah src,
 *   (b) Shell dan AdminShell guna lebar 248px dan bukan 290px,
 *   (c) ClassShell masih mempunyai lapan href tab kelas,
 *   (d) kunci i18n baharu wujud dalam en.ts dan ms.ts.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');
const SRC = join(ROOT, 'src');

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log('PASS ' + name);
  } else {
    fail++;
    console.log('FAIL ' + name + ' :: ' + JSON.stringify(extra));
  }
}

/** Kumpulkan semua fail .ts/.tsx di bawah satu direktori. */
function senaraiFail(dir: string): string[] {
  const keluar: string[] = [];
  for (const nama of readdirSync(dir)) {
    const p = join(dir, nama);
    const st = statSync(p);
    if (st.isDirectory()) keluar.push(...senaraiFail(p));
    else if (/\.(ts|tsx)$/.test(nama)) keluar.push(p);
  }
  return keluar;
}

/* ===== (a) tiada rounded-[4px] di bawah src ===== */

const tinggal: string[] = [];
for (const f of senaraiFail(SRC)) {
  if (readFileSync(f, 'utf-8').includes('rounded-[4px]')) tinggal.push(f);
}
check('(a) tiada rounded-[4px] dalam src', tinggal.length === 0, tinggal);

/* ===== (b) Shell dan AdminShell: 248px, bukan 290px ===== */

const shell = readFileSync(join(SRC, 'components', 'Shell.tsx'), 'utf-8');
const adminShell = readFileSync(join(SRC, 'components', 'admin', 'AdminShell.tsx'), 'utf-8');

check('(b) Shell.tsx ada w-[248px]', shell.includes('w-[248px]'));
check('(b) Shell.tsx tiada w-[290px]', !shell.includes('w-[290px]'));
check('(b) AdminShell.tsx ada w-[248px]', adminShell.includes('w-[248px]'));
check('(b) AdminShell.tsx tiada w-[290px]', !adminShell.includes('w-[290px]'));
check('(b) mod kecil 72px kekal dalam Shell', shell.includes('w-[72px]'));

/* ===== (c) ClassShell masih mempunyai 8 href tab ===== */

const classShell = readFileSync(join(SRC, 'components', 'ClassShell.tsx'), 'utf-8');

// Lapan laluan tab kelas (susunan sedia ada; tiket KZ-V4-1 baris 39-40).
const LAPAN_TAB = [
  '`/educator/classes/${classId}`',
  '`/educator/classes/${classId}/people`',
  '`/educator/classes/${classId}/board`',
  '`/educator/classes/${classId}/learning-board`',
  '`/educator/classes/${classId}/ai-rooms`',
  '`/educator/classes/${classId}/lna`',
  '`/educator/classes/${classId}/certificates`',
  '`/educator/classes/${classId}/peer-review`',
];
for (const laluan of LAPAN_TAB) {
  check("(c) ClassShell ada href tab " + laluan, classShell.includes(laluan));
}
check('(c) ClassShell ada lapan tab', LAPAN_TAB.every((l) => classShell.includes(l)));

/* ===== (d) kunci i18n baharu wujud dalam en.ts dan ms.ts ===== */

const en = readFileSync(join(SRC, 'lib', 'i18n', 'kamus', 'en.ts'), 'utf-8');
const ms = readFileSync(join(SRC, 'lib', 'i18n', 'kamus', 'ms.ts'), 'utf-8');

const KUNCI = [
  'mulaKuizLangsung',
  'carianKelas',
  'kbCtrlK',
  'pelanSemasa',
  'penggunaanKelas',
  'qrCode',
];
for (const k of KUNCI) {
  check('(d) en.ts ada kunci nav.' + k, en.includes(k + ':'));
  check('(d) ms.ts ada kunci nav.' + k, ms.includes(k + ':'));
}

/* ===== Ringkasan ===== */

console.log('');
if (fail === 0) {
  console.log(`SEMUA LULUS (${pass} semakan)`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}