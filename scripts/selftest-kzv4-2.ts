/**
 * Ujian sendiri KZ-V4-2: halaman kelas pendidik v4.
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-2.ts
 *
 * Semakan statik terhadap fail sumber sahaja; tidak menyentuh pangkalan
 * data. Ujian ini memeriksa:
 *   (a) halaman membaca parameter q daripada URL sebagai nilai awal carian,
 *   (b) setiap fungsi yang diimport halaman daripada "@/lib/data" wujud
 *       dalam data.ts SEBELUM tiket ini (semakan menentang data.ts semasa,
 *       yang hanya boleh dibaca, bukan ditulis),
 *   (c) kunci i18n baharu KZ-V4-2 wujud dalam en.ts dan ms.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf-8');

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

const HALAMAN = 'src/app/educator/classes/page.tsx';
const KOMPONEN = 'src/components/educator/KadKelasV4.tsx';
const halaman = read(HALAMAN);

/* ===== (a) halaman membaca parameter q daripada URL ===== */

check(
  '(a) halaman membaca parameter q (URLSearchParams)',
  halaman.includes('URLSearchParams') && /get\(["']q["']\)/.test(halaman),
);
check(
  '(a) nilai q menjadi nilai awal medan carian',
  /setCari\(q\)/.test(halaman),
);

/* ===== (b) fungsi yang diimport daripada @/lib/data wujud ===== */

const data = read('src/lib/data.ts');
const importMatch = halaman.match(/from "@\/lib\/data"/);
check('(b) halaman mengimport dari @/lib/data', !!importMatch);
if (importMatch) {
  // Bentuk import: import { a, b as c, type X } from "@/lib/data";
  const barisImport = halaman.split('\n').find((l) => l.includes('from "@/lib/data"')) || '';
  const dalamKurungan = barisImport.slice(barisImport.indexOf('{') + 1, barisImport.lastIndexOf('}'));
  const namaFungsi = dalamKurungan
    .split(',')
    .map((s) => s.trim())
    // "type X" ialah jenis, bukan fungsi; langkau daripada semakan fungsi.
    .filter((s) => !s.startsWith('type '))
    .map((s) => s.split(/\s+as\s+/)[0])
    .filter((s) => s.length > 0);
  check('(b) senarai import data.ts tidak kosong', namaFungsi.length > 0, namaFungsi);
  for (const nama of namaFungsi) {
    const corak = new RegExp('function ' + nama + '\\s*\\(');
    check('(b) data.ts ada fungsi ' + nama, corak.test(data));
  }
}

/* ===== (c) kunci i18n baharu wujud dalam en.ts dan ms.ts ===== */

const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');

const KUNCI = [
  'needsGradingLabel',
  'needsGradingDesc',
  'weeklyActivityLabel',
  'weeklyActivityDesc',
  'inviteCardLabel',
  'inviteCardDesc',
  'openClass',
  'hostQuiz',
  'newClassCard',
  'engagementRecent',
  'engagementStale',
  'daysAgo',
];
for (const k of KUNCI) {
  check('(c) en.ts ada kunci ' + k, en.includes(k + ':'));
  check('(c) ms.ts ada kunci ' + k, ms.includes(k + ':'));
}

/* ===== Semakan tambahan grid dan kad v4 ===== */

check('grid kad kelas guna minmax(320px)', halaman.includes('minmax(320px,1fr)'));
check('kad cipta kelas bergaris putus #c9b6ff', halaman.includes('#c9b6ff'));
const komponen = read(KOMPONEN);
check('komponen KadKelasV4 wujud', komponen.includes('export default function KadKelasV4'));
check('KadKelasV4 pautan hos kuiz bawa classId', komponen.includes('/educator/live?classId='));

/* ===== Ringkasan ===== */

console.log('');
if (fail === 0) {
  console.log(`SEMUA LULUS (${pass} semakan)`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}
