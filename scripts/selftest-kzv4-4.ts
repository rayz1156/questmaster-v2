/**
 * Ujian sendiri KZ-V4-4: gaya papan pembelajaran v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-4.ts
 *
 * Semakan statik terhadap fail sumber; tidak menyentuh pangkalan data
 * dan tidak mengimport komponen klien (supabase/React) supaya selamat
 * dijalankan dalam Node. Memeriksa (ikut kriteria penerimaan tiket):
 *   (a) peta warna label jenis kad untuk SEMUA 6 nilai LearningCardType
 *       (video #2f6fde, link #1f9254, image #b5520f, text #526484,
 *       file #854fff, chatbot #5a2bd6),
 *   (b) kunci i18n baharu KZ-V4-4 wujud dalam en.ts DAN ms.ts,
 *   (c) moveCard, moveColumn, SessionRail, MoodBoardGrid, AddCardModal,
 *       EditCardModal masih wujud dalam LearningBoardView.tsx,
 *   (d) tiada teks "KUIZ", "TUGASAN", "BORANG" atau "Data contoh" dibina,
 *       dan tiada dangerouslySetInnerHTML,
 *   (e) aliran tambah kad sedia ada (pemilih topik) kekal dipakai butang
 *       utama v4, dan butang penyunting berpagar isEditor.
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

// Buang komen blok dan baris supaya semakan (d) tidak tersalah baca
// perkataan yang hanya muncul dalam komen (contoh: nota "tidak dibina").
// Guna pengimbas sedar petikan, BUKAN regex: atribut seperti
// accept="image/*" dalam komponen ini mengandungi "/*" yang akan
// membuka "blok komen" palsu dalam pendekatan regex dan menelan
// beratus baris kod.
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
      // Komen baris: buang hingga hujung baris (baris baharu dipelihara).
      while (i < n && isi[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && seterusnya === '*') {
      // Komen blok: buang hingga penutup, kekalkan baris baharu.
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

const KOMPONEN = 'src/components/learning-board/LearningBoardView.tsx';
const komponen = read(KOMPONEN);
const komponenKod = buangKomen(komponen);
const papan = read('src/lib/learning-boards.ts');
const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');

/* ===== (a) peta warna label jenis kad untuk semua 6 nilai ===== */

// LearningCardType mesti sebuah union 6 nilai (jika tidak, peta tidak lengkap).
const barisJenis = papan.split('\n').find((l) => l.includes('export type LearningCardType'));
check('(a) learning-boards.ts ada export type LearningCardType', !!barisJenis, barisJenis);
if (barisJenis) {
  const nilaiJenis = (barisJenis.match(/'([^']+)'/g) || []).map((s) => s.slice(1, -1));
  check('(a) LearningCardType ada tepat 6 nilai', nilaiJenis.length === 6, nilaiJenis);
  check(
    '(a) nilai LearningCardType sepadan spec (video link image text file chatbot)',
    ['video', 'link', 'image', 'text', 'file', 'chatbot'].every((v) => nilaiJenis.includes(v)),
    nilaiJenis
  );
}

// Peta warna v4 dalam LearningBoardView.tsx; setiap jenis mesti wujud
// sebagai kunci peta dengan warna hex tepat seperti spec KZ-V4-4.
const WARNA_SPEC: Record<string, string> = {
  video: '#2f6fde',
  link: '#1f9254',
  image: '#b5520f',
  text: '#526484',
  file: '#854fff',
  chatbot: '#5a2bd6',
};
// Potong badan pemalar WARNA_JENIS_KAD daripada fail komponen.
const potonganPeta = komponenKod.slice(
  komponenKod.indexOf('WARNA_JENIS_KAD'),
  komponenKod.indexOf('KUNCI_JENIS_KAD')
);
check('(a) pemalar WARNA_JENIS_KAD wujud dalam komponen', komponenKod.includes('WARNA_JENIS_KAD'));
for (const [jenis, warna] of Object.entries(WARNA_SPEC)) {
  check(
    `(a) peta warna ${jenis} = ${warna}`,
    new RegExp(`${jenis}\\s*:\\s*['"]${warna.replace('#', '#')}['"]`).test(potonganPeta),
    potonganPeta.slice(0, 200)
  );
}
// Semua 6 jenis juga mesti ada kunci i18n labelnya dalam peta KUNCI_JENIS_KAD.
const potonganKunci = komponenKod.slice(
  komponenKod.indexOf('KUNCI_JENIS_KAD'),
  komponenKod.indexOf('function CardRenderer')
);
for (const jenis of Object.keys(WARNA_SPEC)) {
  check(`(a) peta kunci i18n label jenis ${jenis} wujud`, potonganKunci.includes(`type${jenis.charAt(0).toUpperCase()}${jenis.slice(1)}`));
}
// Label jenis hanya dipaparkan dalam kad mod mood (prop mood).
check('(a) label jenis dipanggil melalui peta (bukan rentetan bertulis)', komponenKod.includes('t(KUNCI_JENIS_KAD[card.card_type])'));

/* ===== (b) kunci i18n baharu wujud dalam en.ts dan ms.ts ===== */

const KUNCI = [
  'addItem',
  'dragHint',
  'typeVideo',
  'typeLink',
  'typeImage',
  'typeText',
  'typeFile',
  'typeChatbot',
];
for (const k of KUNCI) {
  check('(b) en.ts ada kunci ' + k, en.includes(k + ':'));
  check('(b) ms.ts ada kunci ' + k, ms.includes(k + ':'));
}

/* ===== (c) fungsi dan komponen sedia ada kekal wujud ===== */

const SIMBOL = [
  'moveCard',
  'moveColumn',
  'SessionRail',
  'MoodBoardGrid',
  'AddCardModal',
  'EditCardModal',
];
for (const s of SIMBOL) {
  check('(c) komponen mempunyai ' + s, new RegExp(`function ${s}\\s*\\(|const ${s}\\s*=|${s}\\s*\\(`).test(komponenKod) && komponenKod.includes(s));
}
// moveCard/moveColumn mesti masih memanggil laluan /cards/.../move dan /columns/.../move.
check('(c) moveCard memanggil laluan move kad', komponenKod.includes('/move') && komponenKod.includes('moveCard(dragCardId'));
check('(c) moveColumn kekal dipanggil dari menu lajur', komponenKod.includes('moveColumn(column.id'));

/* ===== (d) ciri yang sengaja tidak dibina ===== */

check('(d) tiada "KUIZ" dibina', !komponenKod.includes('KUIZ') && !komponenKod.includes('kuiz'));
check('(d) tiada "TUGASAN" dibina', !komponenKod.includes('TUGASAN') && !komponenKod.includes('tugasan'));
check('(d) tiada "BORANG" dibina', !komponenKod.includes('BORANG') && !komponenKod.includes('borang'));
check('(d) tiada "Data contoh" dibina', !komponenKod.includes('Data contoh') && !komponenKod.includes('data contoh'));
check('(d) tiada dangerouslySetInnerHTML', !komponenKod.includes('dangerouslySetInnerHTML'));

/* ===== (e) aliran sedia ada kekal dipakai ===== */

// Butang utama v4 "Tambah item" memanggil setPickerOpen(true), aliran tambah
// kad sedia ada; bukan aliran kedua. (onClick mendahului label dalam JSX.)
check('(e) butang addItem memanggil setPickerOpen(true)', /onClick=\{\(\) => setPickerOpen\(true\)\}[\s\S]{0,500}boards\.learning\.addItem/.test(komponenKod));
check('(e) aliran pemilih topik kekal (handleStartAdd)', komponenKod.includes('handleStartAdd'));
check('(e) penciptaan lajur kekal melalui NewColumnButton', komponenKod.includes('newColumnBtn'));
// Kawalan penyunting berpagar isEditor: butang tambah item dan NewColumnButton.
check(
  '(e) butang addItem berpagar isEditor',
  /\{isEditor && \([\s\S]{0,700}boards\.learning\.addItem/.test(komponenKod)
);
check('(e) NewColumnButton berpagar isEditor', /\{isEditor && <NewColumnButton/.test(komponenKod));
// Petunjuk seret hanya untuk penyunting.
check('(e) petunjuk seret berpagar isEditor', /\{isEditor && <span className="text-\[#6e7f99\]"> · \{t\('boards.learning.dragHint'\)\}<\/span>/.test(komponenKod));
// Kedua-dua mod masih memuatkan susun atur yang sama melalui changeLayout
// dan storan lb_layout_ tidak berubah.
check('(e) storan lb_layout_ kekal', komponenKod.includes('lb_layout_'));

/* ===== Semakan tambahan spesifikasi KZ-V4-4 ===== */

check('suis susun atur guna sudut 10px dan sempadan #dbdfea', komponenKod.includes('rounded-[10px] border border-[#dbdfea]'));
check('suis susun atur item aktif #f2ecff / #5a2bd6', komponenKod.includes('bg-[#f2ecff] text-[#5a2bd6]'));
check('rel sesi kad putih #e5e9f2 sudut 14px padding 16px', komponenKod.includes('border-[#e5e9f2] rounded-[14px] p-4'));
check('rel sesi lebar 260px pada skrin besar', komponenKod.includes('lg:w-[260px]'));
check('rel sesi sasaran panas putus-putus #854fff', komponenKod.includes('border-dashed border-[#854fff]'));
check('pengepala grid tajuk 22px tebal #1f2b3a', komponenKod.includes('text-[22px] font-bold text-[#1f2b3a]'));
check('pengepala grid subtajuk 14px #526484', komponenKod.includes('text-[14px] text-[#526484]'));
check('butang utama v4 gradien violet-indigo', komponenKod.includes('from-violet-600 to-indigo-600'));
check('grid auto-fill min 240px jarak 16px', komponenKod.includes('grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4'));
check('kad grid bayang halus v4', komponenKod.includes('shadow-[0_1px_2px_rgba(16,24,40,0.04)]'));
check('kad grid hover sempadan #c9b6ff', komponenKod.includes('hover:border-[#c9b6ff]'));
check('tajuk kad mood 16px tebal #1f2b3a line-clamp-2', komponenKod.includes('text-[16px] font-bold text-[#1f2b3a] leading-snug line-clamp-2'));
check('meta kad mood 14px #6e7f99', komponenKod.includes('text-[14px] text-[#6e7f99]'));
check('mod columns lajur sudut 14px', komponenKod.includes('w-[340px] bg-white rounded-[14px] border'));
check('blok <style> line-clamp lapuk dibuang', !komponenKod.includes('-webkit-line-clamp: unset'));
// Zon lepas fail tidak wujud dalam komponen; jangan bina (spesifikasi 5).
check('tiada zon lepas fail dibina (tidak wujud sejak asal)', !/Lepas fail|dropzone|Drop file/i.test(komponenKod));

/* ===== Ringkasan ===== */

console.log('');
if (fail === 0) {
  console.log(`SEMUA LULUS (${pass} semakan)`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}