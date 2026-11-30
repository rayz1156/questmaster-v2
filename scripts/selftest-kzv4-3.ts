/**
 * Ujian sendiri KZ-V4-3: blok ringkasan kelas v4 pada tab Gambaran kelas pendidik.
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-3.ts
 *
 * Semakan statik terhadap fail sumber ditambah ujian unit fungsi tulen
 * yang dieksport komponen RingkasanKelasV4; tidak menyentuh pangkalan
 * data. Ujian ini memeriksa (ikut kriteria penerimaan tiket):
 *   (a) setiap fungsi/jenis yang diimport halaman dan komponen daripada
 *       "@/lib/data" wujud dalam data.ts (data.ts BACA sahaja),
 *   (b) logik susunan aktiviti akan datang dengan data contoh termasuk
 *       end_at null (end_at paling dekat dahulu, null di hujung),
 *   (c) pengiraan "kira-kira N ahli setiap pasukan" termasuk pasukan 0,
 *   (d) kunci i18n baharu KZ-V4-3 wujud dalam en.ts dan ms.ts,
 *   (e) tiada teks "Pengumuman" atau "Purata markah" dibina, dan tiada
 *       dangerouslySetInnerHTML.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { susunAktivitiAkanDatang, kiraAhliSetiapPasukan, type AktivitiRingkas } from '../src/components/educator/RingkasanKelasV4';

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

const HALAMAN = 'src/app/educator/classes/[id]/page.tsx';
const halaman = read(HALAMAN);
const komponen = read('src/components/educator/RingkasanKelasV4.tsx');
const data = read('src/lib/data.ts');

// Buang komen blok dan baris supaya semakan (e) tidak tersalah baca
// perkataan yang hanya muncul dalam komen (contoh: nota "tidak dibina").
function buangKomen(isi: string): string {
  return isi
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s+\/\/(?!\*).*$/gm, '');
}
const halamanKod = buangKomen(halaman);
const komponenKod = buangKomen(komponen);

/* ===== (a) fungsi dan jenis yang diimport daripada @/lib/data wujud ===== */

// Import daripada dua fail: halaman dan komponen. Setiap nama mesti wujud
// dalam data.ts sebagai fungsi (function nama() atau export type.
const failImport = [HALAMAN, 'src/components/educator/RingkasanKelasV4.tsx'];
for (const failTik of failImport) {
  const isi = read(failTik);
  const barisImport = isi.split('\n').find((l) => l.includes('from "@/lib/data"'));
  check('(a) ' + failTik + ' mengimport dari @/lib/data', !!barisImport);
  if (!barisImport) continue;
  const dalamKurungan = barisImport.slice(barisImport.indexOf('{') + 1, barisImport.lastIndexOf('}'));
  const nama = dalamKurungan
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    // "type X" ialah jenis; simpan penanda supaya semakan berbeza.
    .map((s) => (s.startsWith('type ') ? { nama: s.slice(5).trim(), jenis: true } : { nama: s.split(/\s+as\s+/)[0], jenis: false }))
    .filter((s) => s.nama.length > 0);
  for (const n of nama) {
    if (n.jenis) {
      // Jenis dieksport data.ts: "export type X" atau dalam senarai
      // "export type { Hunt, ... }".
      const corak = new RegExp('export type\\s+\\{[^}]*\\b' + n.nama + '\\b|export type\\s+' + n.nama + '\\b');
      check('(a) data.ts ada jenis ' + n.nama, corak.test(data));
    } else {
      // Nama tanpa "type" boleh jadi fungsi ATAU jenis (import nilai
      // gaya lama, contoh "Klass"): benarkan kedua-dua bentuk eksport.
      const corakFungsi = new RegExp('function ' + n.nama + '\\s*\\(');
      const corakJenis = new RegExp('export type\\s+\\{[^}]*\\b' + n.nama + '\\b|export type\\s+' + n.nama + '\\b');
      check('(a) data.ts ada fungsi/jenis ' + n.nama, corakFungsi.test(data) || corakJenis.test(data));
    }
  }
}

/* ===== (b) logik susunan aktiviti akan datang ===== */

// Tarikh contoh relatif supaya ujian tidak bergantung pada tarikh hari ini.
const SEKARANG = Date.now();
const iso = (t: number) => new Date(t).toISOString();
const esok = iso(SEKARANG + 86400000);
const lusa = iso(SEKARANG + 2 * 86400000);
const semalam = iso(SEKARANG - 86400000);

const contohAktiviti: AktivitiRingkas[] = [
  { id: 'tanpa-end', title: 'Tiada end_at', status: 'active', start_at: null, end_at: null },
  { id: 'end-lusa', title: 'Tutup lusa', status: 'active', start_at: null, end_at: lusa },
  { id: 'end-esok', title: 'Tutup esok', status: 'active', start_at: null, end_at: esok },
  { id: 'draf', title: 'Draf', status: 'draft', start_at: null, end_at: null },
  { id: 'tamat', title: 'Tamat', status: 'archived', start_at: null, end_at: semalam },
  { id: 'end-esok-2', title: 'Tutup esok juga', status: 'active', start_at: null, end_at: esok },
];

const susunan = susunAktivitiAkanDatang(contohAktiviti, 5);
check('(b) hanya aktiviti aktif dipulangkan', susunan.every((a) => a.status === 'active'), susunan.map((a) => a.id));
check('(b) draf/tamat ditapis', !susunan.some((a) => a.id === 'draf' || a.id === 'tamat'));
check('(b) end_at paling dekat dahulu', susunan[0]?.id === 'end-esok' && susunan[1]?.id === 'end-esok-2' && susunan[2]?.id === 'end-lusa', susunan.map((a) => a.id));
check('(b) end_at null di hujung', susunan[susunan.length - 1]?.id === 'tanpa-end', susunan.map((a) => a.id));
check('(b) had maksimum 5 baris dipatuhi', susunan.length <= 5, susunan.length);

// Had maksimum benar-benar memotong bila melebihi.
const banyak: AktivitiRingkas[] = Array.from({ length: 7 }, (_, i) => ({
  id: 'aktif-' + i, title: 'A' + i, status: 'active', start_at: null, end_at: iso(SEKARANG + (i + 1) * 86400000),
}));
check('(b) tujuh aktiviti dipotong kepada lima', susunAktivitiAkanDatang(banyak, 5).length === 5);
check('(b) fungsi tidak mengubah senarai asal (salinan)', (() => {
  const asal = [...contohAktiviti];
  susunAktivitiAkanDatang(contohAktiviti, 5);
  return contohAktiviti.length === asal.length && contohAktiviti[0].id === asal[0].id;
})());

/* ===== (c) kira-kira N ahli setiap pasukan ===== */

check('(c) 30 pelajar / 4 pasukan = 8', kiraAhliSetiapPasukan(30, 4) === 8, kiraAhliSetiapPasukan(30, 4));
check('(c) 31 pelajar / 4 pasukan = 8 (bulat)', kiraAhliSetiapPasukan(31, 4) === 8, kiraAhliSetiapPasukan(31, 4));
check('(c) 5 pelajar / 2 pasukan = 3 (bulat naik)', kiraAhliSetiapPasukan(5, 2) === 3, kiraAhliSetiapPasukan(5, 2));
check('(c) pasukan 0 memulangkan 0', kiraAhliSetiapPasukan(30, 0) === 0, kiraAhliSetiapPasukan(30, 0));
check('(c) pasukan negatif memulangkan 0', kiraAhliSetiapPasukan(30, -2) === 0, kiraAhliSetiapPasukan(30, -2));
check('(c) 0 pelajar / 4 pasukan = 0', kiraAhliSetiapPasukan(0, 4) === 0, kiraAhliSetiapPasukan(0, 4));

/* ===== (d) kunci i18n baharu wujud dalam en.ts dan ms.ts ===== */

const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');
const KUNCI = [
  'statStudentsLabel', 'statStudentsDesc',
  'statTeamsLabel', 'statTeamsDesc',
  'statActivitiesLabel', 'statActivitiesDesc',
  'upcomingTitle', 'upcomingEmpty', 'upcomingBrowse',
  'upcomingCloses', 'upcomingOpens',
  'topTeamsTitle', 'topTeamsFull', 'topTeamsHidden',
];
for (const k of KUNCI) {
  check('(d) en.ts ada kunci ' + k, en.includes(k + ':'));
  check('(d) ms.ts ada kunci ' + k, ms.includes(k + ':'));
}

/* ===== (e) ciri yang sengaja tidak dibina ===== */
/* Semakan dibuat terhadap kod sahaja (komen disenyihkan) supaya nota
   "tidak dibina" dalam komen tidak tersalah kira sebagai teks UI. */

check('(e) halaman tiada "Pengumuman"', !halamanKod.includes('Pengumuman') && !halamanKod.includes('pengumuman'));
check('(e) halaman tiada "Purata markah"', !halamanKod.includes('Purata markah') && !halamanKod.includes('purata markah'));
check('(e) komponen tiada "Pengumuman"', !komponenKod.includes('Pengumuman') && !komponenKod.includes('pengumuman'));
check('(e) komponen tiada "Purata markah"', !komponenKod.includes('Purata markah') && !komponenKod.includes('purata markah'));
check('(e) tiada dangerouslySetInnerHTML', !halamanKod.includes('dangerouslySetInnerHTML') && !komponenKod.includes('dangerouslySetInnerHTML'));

/* ===== Semakan tambahan spesifikasi KZ-V4-3 ===== */

check('halaman memuat data secara selari (Promise.allSettled)', halaman.includes('Promise.allSettled'));
check('halaman memanggil listTeamsByClass', halaman.includes('listTeamsByClass'));
check('halaman memanggil listMyHuntsByClass', halaman.includes('listMyHuntsByClass'));
check('halaman memanggil listClassTeamScores', halaman.includes('listClassTeamScores'));
check('komponen mengeksport fungsi tulen susunAktivitiAkanDatang', komponen.includes('export function susunAktivitiAkanDatang'));
check('komponen mengeksport fungsi tulen kiraAhliSetiapPasukan', komponen.includes('export function kiraAhliSetiapPasukan'));
check('kad statistik guna sudut 14px dan sempadan #e5e9f2', komponen.includes('rounded-[14px]') && komponen.includes('#e5e9f2'));
check('pautan baris aktiviti ke halaman aktiviti', komponen.includes('`/educator/activities/${'));
check('pautan kedudukan penuh bawa classId', komponen.includes('/educator/rankings?classId='));

/* ===== Ringkasan ===== */

console.log('');
if (fail === 0) {
  console.log(`SEMUA LULUS (${pass} semakan)`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}