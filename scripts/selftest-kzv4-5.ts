/**
 * Ujian sendiri KZ-V4-5: gaya papan pengenalan v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-5.ts
 *
 * Semakan statik terhadap fail sumber; tidak menyentuh pangkalan data
 * dan tidak mengimport komponen klien (supabase/React) supaya selamat
 * dijalankan dalam Node. Memeriksa (ikut kriteria penerimaan tiket):
 *   (a) kunci i18n baharu KZ-V4-5 wujud dalam en.ts DAN ms.ts,
 *   (b) fungsi IntroUploadModal, IntroVideoLightbox dan pemeriksaan
 *       canManage masih wujud dalam IntroBoardView.tsx,
 *   (c) fungsi tulen inisialNama/warnaAvatar DINILAI DARIPADA SUMBER
 *       (bukan salinan) dan dilaksana dengan nama kosong dan nama
 *       satu perkataan,
 *   (d) tiada teks "Data contoh" dan tiada dangerouslySetInnerHTML,
 *   (e) regresi: selftest-kzv4-2, -kzv4-3 dan -kzv4-4 lulus.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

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

// Buang komen blok dan baris supaya semakan teks tidak tersalah baca
// perkataan yang hanya muncul dalam komen. Guna pengimbas sedar petikan,
// BUKAN regex: atribut seperti accept="image/*" mengandungi "/*" yang
// akan membuka "blok komen" palsu dalam pendekatan regex.
function buangKomen(isi: string): string {
  let keluar = '';
  let i = 0;
  const n = isi.length;
  let dalamRentetan: string | null = null;
  while (i < n) {
    const c = isi[i];
    const seterusnya = isi[i + 1];
    if (dalamRentetan) {
      keluar += c;
      if (c === '\\') {
        keluar += seterusnya ?? '';
        i += 2;
        continue;
      }
      if (c === dalamRentetan) dalamRentetan = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      dalamRentetan = c;
      keluar += c;
      i += 1;
      continue;
    }
    if (c === '/' && seterusnya === '/') {
      while (i < n && isi[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && seterusnya === '*') {
      i += 2;
      while (i < n && !(isi[i] === '*' && isi[i + 1] === '/')) {
        if (isi[i] === '\n') keluar += '\n';
        i += 1;
      }
      i += 2;
      keluar += ' ';
      continue;
    }
    keluar += c;
    i += 1;
  }
  return keluar;
}

const KOMPONEN = 'src/components/boards/IntroBoardView.tsx';
const komponen = read(KOMPONEN);
const komponenKod = buangKomen(komponen);
const pagePendidik = read('src/app/educator/classes/[id]/board/page.tsx');
const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');

/* ===== (a) kunci i18n baharu wujud dalam en.ts dan ms.ts ===== */

const KUNCI = ['titleFallback', 'subtitleFallback', 'addIntro', 'editIntro'];
for (const k of KUNCI) {
  check('(a) en.ts ada kunci ' + k, en.includes(k + ':'));
  check('(a) ms.ts ada kunci ' + k, ms.includes(k + ':'));
}
// Nilai lalai tajuk ms mesti "Papan pengenalan" seperti spec.
check('(a) ms.ts titleFallback = Papan pengenalan', /titleFallback:\s*'Papan pengenalan'/.test(ms));
check('(a) en.ts titleFallback bukan kosong', /titleFallback:\s*'[^']+'/.test(en));
// ms addIntro mesti "Tambah pengenalan" (label butang utama spec 1).
check('(a) ms.ts addIntro = Tambah pengenalan', /addIntro:\s*'Tambah pengenalan'/.test(ms));

/* ===== (b) fungsi dan komponen yang dilindungi AMARAN kekal ===== */

check('(b) IntroUploadModal masih wujud', /function IntroUploadModal\s*\(/.test(komponenKod));
check('(b) IntroUploadModal masih dipanggil', /<IntroUploadModal/.test(komponenKod));
check(
  '(b) IntroVideoLightbox kekal dieksport dengan tandatangan sama',
  /export function IntroVideoLightbox\(\{ boardId, fileId, title, onClose \}/.test(komponen)
);
check('(b) pemeriksaan canManage kekal', komponenKod.includes('canManage: boolean'));
// Kebenaran padam: pengurus ATAU pemilik sahaja, seperti sebelum.
check(
  '(b) butang padam berpagar canManage/pemilik',
  komponenKod.includes('(canManage || p.author_id === currentUserId)')
);
// Butang sunting hanya pemilik kad sendiri, seperti sebelum.
check('(b) butang sunting berpagar pemilik kad', komponenKod.includes('{p.author_id === currentUserId &&'));
// Muat naik kekal: mampatImej dan laluan upload-image asli.
check('(b) mampatImej masih dipakai', komponenKod.includes('mampatImej(file)'));
check('(b) laluan upload-image kekal', komponenKod.includes('/upload-image'));
check('(b) lightbox video intro kekal', komponenKod.includes('/api/intro-boards/${boardId}/embed/${fileId}'));

/* ===== (c) fungsi tulen avatar dilaksana dari sumber ===== */

// Potong badan fungsi dari FAIL SUMBER dan nilaikan dalam Node supaya
// ujian menguji kod sebenar yang dilukis di UI, bukan salinan.
function potongFungsi(isi: string, namaFungsi: string): string {
  const mula = isi.indexOf(`export function ${namaFungsi}`);
  if (mula < 0) throw new Error(`fungsi ${namaFungsi} tidak dijumpai dalam ${KOMPONEN}`);
  const selepas = isi.slice(mula);
  const j = selepas.indexOf('\n}');
  if (j < 0) throw new Error(`penutup fungsi ${namaFungsi} tidak dijumpai`);
  // new Function melaksana JavaScript biasa: buang anotasi jenis TypeScript
  // pada parameter dan nilai balik sebelum menilai blok sumber.
  return selepas
    .slice(0, j + 2)
    .replace(/^export\s+/, '')
    .replace(/^function (\w+)\((\w+): string\): string \{/, 'function $1($2) {');
}

const inisialNama = new Function('return ' + potongFungsi(komponen, 'inisialNama'))() as (n: string) => string;
const warnaAvatar = new Function('return ' + potongFungsi(komponen, 'warnaAvatar'))() as (n: string) => string;

// Nama kosong: string kosong, ruang sahaja dan null-ish.
check('(c) inisialNama("") = ?', inisialNama('') === '?', inisialNama(''));
check('(c) inisialNama("   ") = ?', inisialNama('   ') === '?', inisialNama('   '));
// Nama satu perkataan: huruf pertama sahaja, huruf besar.
check('(c) inisialNama("Ali") = A', inisialNama('Ali') === 'A', inisialNama('Ali'));
check('(c) inisialNama("ali") = A (huruf besar)', inisialNama('ali') === 'A', inisialNama('ali'));
// Nama berbilang perkataan: inisial pertama + terakhir.
check('(c) inisialNama("Ahmad Ali") = AA', inisialNama('Ahmad Ali') === 'AA', inisialNama('Ahmad Ali'));
check('(c) inisialNama("Ahmad bin Ali") = AA (pertama+terakhir)', inisialNama('Ahmad bin Ali') === 'AA', inisialNama('Ahmad bin Ali'));
// Nama berbilang ruang diratakan.
check('(c) inisialNama("Ahmad   Ali") = AA', inisialNama('Ahmad   Ali') === 'AA', inisialNama('Ahmad   Ali'));

// Warna avatar: nama kosong dapat warna pertama palet, sentiasa hex sah,
// dan deterministik untuk nama sama.
const warnaKosong = warnaAvatar('');
check('(c) warnaAvatar("") = warna pertama palet #5a2bd6', warnaKosong === '#5a2bd6', warnaKosong);
check('(c) warnaAvatar("Ali") hex sah', /^#[0-9a-f]{6}$/.test(warnaAvatar('Ali')), warnaAvatar('Ali'));
check('(c) warnaAvatar deterministik', warnaAvatar('Ahmad Ali') === warnaAvatar('Ahmad Ali'));
check('(c) warnaAvatar("   ") = warna pertama palet', warnaAvatar('   ') === '#5a2bd6', warnaAvatar('   '));
// Kedua-dua fungsi dipakai dalam badan kad, bukan kod mati.
check('(c) inisialNama dipakai dalam kad', komponenKod.includes('{inisialNama(namaKad)}'));
check('(c) warnaAvatar dipakai dalam kad', komponenKod.includes('warnaAvatar(namaKad)'));

/* ===== (d) ciri yang sengaja tidak dibina ===== */

check('(d) tiada "Data contoh" dibina', !komponenKod.includes('Data contoh') && !komponenKod.includes('data contoh'));
check('(d) tiada dangerouslySetInnerHTML', !komponenKod.includes('dangerouslySetInnerHTML'));
// Cip pasukan dan tetapan papan tidak dibina (tiada data pasukan / tiada
// tetapan sedia ada; lihat nota KZ-V4-5-nota.md).
check(
  '(d) tiada cip penapis pasukan dibina',
  !/filterTeam|teamFilter|Semua pasukan|All teams/.test(komponenKod)
);
check('(d) tiada butang "Tetapan papan" dibina', !/Tetapan papan|Board settings/.test(komponenKod));
// Tiada pertanyaan rangkaian baharu: hanya listIntroPosts dan getMyIntroPost sedia ada.
check(
  '(d) tiada pertanyaan Supabase baharu dalam komponen',
  !komponenKod.includes('supabase.from(')
);

/* ===== Semakan gaya v4 spesifikasi KZ-V4-5 ===== */

// Pengepala: tajuk 24px tebal #1f2b3a, subtajuk 15px #526484, fallback i18n.
check('pengepala tajuk 24px tebal #1f2b3a', komponenKod.includes('text-[24px] font-bold text-[#1f2b3a]'));
check('pengepala subtajuk 15px #526484', komponenKod.includes('text-[15px] text-[#526484]'));
check('pengepala guna board.title dengan fallback i18n', /board\.title \|\| t\('boards\.intro\.titleFallback'\)/.test(komponenKod));
check('pengepala guna board.description dengan fallback i18n', /board\.description \|\| t\('boards\.intro\.subtitleFallback'\)/.test(komponenKod));
// Butang utama v4: gradien violet-indigo, sudut 10px, aliran sedia ada sahaja.
check('butang utama gradien violet-indigo', komponenKod.includes('from-violet-600 to-indigo-600'));
check('butang utama sudut 10px', komponenKod.includes('rounded-[10px]'));
check(
  'butang utama memanggil setShowModal(true) (bukan aliran kedua)',
  /onClick=\{\(\) => setShowModal\(true\)\}[\s\S]{0,400}boards\.intro\.(addIntro|editIntro)/.test(komponenKod)
);
check('label butang toggol tambah/sunting ikut mine', /mine \? t\('boards\.intro\.editIntro'\) : t\('boards\.intro\.addIntro'\)/.test(komponenKod));
// Grid: auto-isi lebar minimum 260px, jarak 16px.
check('grid auto-fill min 260px jarak 16px', komponenKod.includes('grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4'));
// Kad: putih, sempadan #e5e9f2, sudut 14px, padding 16px, bayang halus, hover #c9b6ff.
check('kad sempadan #e5e9f2 sudut 14px padding 16px', komponenKod.includes('border border-[#e5e9f2] rounded-[14px] p-4'));
check('kad bayang halus v4', komponenKod.includes('shadow-[0_1px_2px_rgba(16,24,40,0.04)]'));
check('kad hover sempadan #c9b6ff', komponenKod.includes('hover:border-[#c9b6ff]'));
// Avatar bulat 40px (w-10 h-10 rounded-full) dengan imej atau inisial.
check('avatar bulat 40px', komponenKod.includes('w-10 h-10 rounded-full'));
// Nama 15px tebal #1f2b3a; teks pengenalan 14px #364a63.
check('nama kad 15px tebal #1f2b3a', komponenKod.includes('text-[15px] font-bold text-[#1f2b3a]'));
check('teks pengenalan 14px #364a63', komponenKod.includes('text-[14px] text-[#364a63]'));
// Media sudut 10px, klik lightbox/video kekal.
check('media kad sudut 10px', komponenKod.includes('rounded-[10px] overflow-hidden'));
// Butang sunting/padam gaya ikon 32px.
check('butang ikon 32px (w-8 h-8)', komponenKod.includes('w-8 h-8 flex items-center justify-center'));
// Keadaan kosong: putus-putus #c9b6ff latar #faf8ff sudut 14px, teks i18n sedia ada.
check('keadaan kosong putus-putus #c9b6ff', komponenKod.includes('border-2 border-dashed border-[#c9b6ff]'));
check('keadaan kosong latar #faf8ff sudut 14px', komponenKod.includes('bg-[#faf8ff]'));
check('keadaan kosong guna teks i18n emptyText sedia ada', komponenKod.includes("t('boards.intro.emptyText')"));
// Pengepala tidak berganda: halaman pendidik tidak lagi melukis pengepala papan.
check('page.tsx pendidik tiada pengepala berganda', !pagePendidik.includes('papanKelas.introBoard'));
check('page.tsx pendidik kekalkan pautan learning-board', pagePendidik.includes('papanKelas.learningBoard'));

/* ===== (e) regresi selftest v4 terdahulu ===== */

const REGRESI = ['selftest-kzv4-2.ts', 'selftest-kzv4-3.ts', 'selftest-kzv4-4.ts'];
for (const skrip of REGRESI) {
  const r = spawnSync(`npx tsx scripts/${skrip}`, {
    cwd: ROOT,
    shell: true,
    encoding: 'utf-8',
    env: { ...process.env, npx_config_yes: 'true' },
  });
  const barisAkhir = (r.stdout || '').trim().split(/\r?\n/).pop() || '';
  check(
    `(e) regresi ${skrip} lulus (${barisAkhir})`,
    r.status === 0,
    { status: r.status, barisAkhir, stderr: (r.stderr || '').slice(-300) }
  );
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
