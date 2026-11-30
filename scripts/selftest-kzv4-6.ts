/**
 * Ujian sendiri KZ-V4-6: jadual aktiviti v4 dalam tab kelas.
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-6.ts
 *
 * Semakan statik + pelaksanaan fungsi tulen terhadap fail sumber; tidak
 * menyentuh pangkalan data dan tidak mengimport komponen klien (supabase /
 * React) supaya selamat dijalankan dalam Node. Memeriksa (ikut kriteria
 * penerimaan tiket):
 *   (a) susunAktiviti dengan status bercampur dan end_at null,
 *   (b) kiraStatus (kiraan cip status), termasuk status hilang = draf,
 *   (c) kunci i18n baharu KZ-V4-6 wujud dalam en.ts DAN ms.ts tanpa pendua
 *       dalam objek educator.activities,
 *   (d) tiada "Data contoh", "Import dari kelas lain", lajur Jenis/Mod/
 *       Hantaran, tiada dangerouslySetInnerHTML, tiada pertanyaan baharu,
 *   (e) regresi: selftest-kzv4-2, -kzv4-3 dan -kzv4-5 lulus.
 */
import { readFileSync, writeFileSync, unlinkSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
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

const KOMPONEN = 'src/components/educator/JadualAktivitiV4.tsx';
const HALAMAN = 'src/app/educator/activities/page.tsx';
const komponen = read(KOMPONEN);
const komponenKod = buangKomen(komponen);
const halaman = read(HALAMAN);
const halamanKod = buangKomen(halaman);
const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');

/**
 * Potong satu fungsi daripada fail sumber dengan pemadan kurungan kurur
 * (sedar petikan supaya "}" dalam rentetan tidak menutup awal). Dipakai
 * untuk melaksana fungsi tulen SEBENAR daripada sumber, bukan salinan.
 */
function potongFungsi(isi: string, nama: string, betulEksport = true): string {
  const penanda = betulEksport ? `export function ${nama}` : `function ${nama}`;
  const mula = isi.indexOf(penanda);
  if (mula < 0) throw new Error(`fungsi ${nama} tidak dijumpai dalam sumber`);
  // Fasa 1: cari ')' yang menutup senarai parameter. Pengimbas sedar petikan
  // kerana klausa generik mempunyai petikan (Pick<Hunt, "status">).
  let i = mula;
  let paren = 0;
  let rentetan: string | null = null;
  while (i < isi.length) {
    const c = isi[i];
    if (rentetan) {
      if (c === '\\') { i += 2; continue; }
      if (c === rentetan) rentetan = null;
      i += 1; continue;
    }
    if (c === '"' || c === "'" || c === '`') { rentetan = c; i += 1; continue; }
    if (c === '(') paren += 1;
    else if (c === ')') { paren -= 1; if (paren === 0) { i += 1; break; } }
    i += 1;
  }
  if (paren !== 0) throw new Error(`senarai parameter ${nama} tidak ditutup`);
  // Fasa 2: langkau anotasi jenis nilai balik sehingga '{' badan. Jenis objek
  // ("{ all: number }") mempunyai kurungan sendiri, maka ia dilangkau seimbang;
  // jenis ringkas ("T[]", "number") dilangkau hingga '{' pertama.
  while (i < isi.length && /\s/.test(isi[i])) i += 1;
  if (isi[i] === ':') {
    i += 1;
    while (i < isi.length && isi[i] === ' ') i += 1;
    if (isi[i] === '{') {
      let d = 0;
      while (i < isi.length) {
        if (isi[i] === '{') d += 1;
        else if (isi[i] === '}') { d -= 1; if (d === 0) { i += 1; break; } }
        i += 1;
      }
    }
  }
  while (i < isi.length && isi[i] !== '{') i += 1;
  if (i >= isi.length) throw new Error(`fungsi ${nama} tiada badan`);
  // Fasa 3: kira kurungan badan (sedar petikan) sehingga seimbang.
  let dalam = 0;
  let rentetanBadan: string | null = null;
  while (i < isi.length) {
    const c = isi[i];
    if (rentetanBadan) {
      if (c === '\\') { i += 2; continue; }
      if (c === rentetanBadan) rentetanBadan = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { rentetanBadan = c; i += 1; continue; }
    if (c === '{') dalam += 1;
    else if (c === '}') {
      dalam -= 1;
      if (dalam === 0) return isi.slice(mula, i + 1);
    }
    i += 1;
  }
  throw new Error(`penutup fungsi ${nama} tidak dijumpai`);
}

/** Ambil blok objek `activities` dalam kamus (enquery pada deleteConfirm). */
function blokActivities(kamus: string): string {
  const re = /activities: \{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(kamus)) !== null) {
    const tetingkap = kamus.slice(m.index, m.index + 2500);
    if (tetingkap.includes('deleteConfirm')) {
      // Cari penutup objek dengan kiraan kurungan sedar petikan ringkas.
      let dalam = 0;
      for (let i = kamus.indexOf('{', m.index); i < kamus.length; i++) {
        const c = kamus[i];
        if (c === '{') dalam += 1;
        else if (c === '}') {
          dalam -= 1;
          if (dalam === 0) return kamus.slice(m.index, i + 1);
        }
      }
    }
  }
  throw new Error('blok educator.activities tidak dijumpai');
}

(async () => {
  /* ===== (a) + (b): fungsi tulen dilaksana DARIPADA SUMBER ===== */

  // Bina modul sementara daripada teks fungsi sebenar supaya anotasi jenis
  // TypeScript dinilai oleh tsx sendiri, bukan dilucut dengan regex rapuh.
  const sumberFungsi = [
    potongFungsi(komponen, 'kedudukanStatus', false),
    potongFungsi(komponen, 'susunAktiviti'),
    potongFungsi(komponen, 'kiraStatus'),
  ].join('\n\n');
  const dirSementara = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'kzv46-'));
  const failSementara = join(dirSementara, 'fungsi-aktiviti.ts');
  writeFileSync(
    failSementara,
    '// Dijana oleh selftest-kzv4-6: fungsi dilucut terus daripada JadualAktivitiV4.tsx.\n' +
      'type Hunt = { status?: string | null; end_at?: string | null };\n' +
      sumberFungsi.replace(/^export /gm, 'export '),
      'utf-8'
  );
  let susunAktiviti: <T extends { status?: string | null; end_at?: string | null }>(s: T[]) => T[];
  let kiraStatus: (s: { status?: string | null }[]) => { all: number; active: number; draft: number; archived: number };
  try {
    const mod = (await import(pathToFileURL(failSementara).href)) as {
      susunAktiviti: typeof susunAktiviti;
      kiraStatus: typeof kiraStatus;
    };
    susunAktiviti = mod.susunAktiviti;
    kiraStatus = mod.kiraStatus;
  } finally {
    try { unlinkSync(failSementara); } catch { /* abaikan */ }
  }

  // (a) Status bercampur, end_at null dan berbilang, susunan mesti:
  // aktif -> draf -> diarkib; dalam kumpulan end_at terdekat dahulu, null hujung.
  const A = { id: 'A', status: 'active', end_at: '2027-06-01T00:00:00Z' };
  const B = { id: 'B', status: 'draft', end_at: '2026-12-15T00:00:00Z' };
  const C = { id: 'C', status: 'archived', end_at: null };
  const D = { id: 'D', status: 'active', end_at: null };
  const E = { id: 'E', status: 'draft', end_at: '2023-01-01T00:00:00Z' };
  const F = { id: 'F', status: 'archived', end_at: '2023-05-05T00:00:00Z' };
  const G = { id: 'G', status: 'active', end_at: '2026-12-20T00:00:00Z' };
  const H = { id: 'H', status: 'active', end_at: '2026-12-20T00:00:00Z' };
  const dera = [C, F, D, B, A, H, G, E];
  const susun = susunAktiviti(dera);
  // H dan G mempunyai end_at sama; sort stabil kekal ikut turutan input (H dahulu).
  check('(a) susunan lalai aktif/draf/diarkib + end_at null di hujung + ikatan stabil',
    susun.map((x) => x.id).join(',') === 'H,G,A,D,E,B,F,C',
    susun.map((x) => x.id).join(','));
  // Susunan tidak mengubah input (fungsi tulen).
  check('(a) susunAktiviti tidak mengubah senarai input',
    dera.map((x) => x.id).join(',') === 'C,F,D,B,A,H,G,E');
  // Tarikh tidak sah dianggap tiada tarikh (di hujung kumpulan).
  const rosak = [{ id: 'X', status: 'active', end_at: 'bukan-tarikh' }, G];
  check('(a) end_at tidak sah diletak di hujung',
    susunAktiviti(rosak).map((x) => x.id).join(',') === 'G,X',
    susunAktiviti(rosak).map((x) => x.id).join(','));

  // (b) Kiraan cip status. Status hilang (undefined) mesti dikira sebagai draf.
  const Z = { id: 'Z', status: undefined as string | null | undefined, end_at: null };
  const kira = kiraStatus([A, B, C, D, Z]);
  check('(b) kiraStatus all = 5', kira.all === 5, kira);
  check('(b) kiraStatus active = 2', kira.active === 2, kira);
  check('(b) kiraStatus draft = 2 (status undefined dikira draf)', kira.draft === 2, kira);
  check('(b) kiraStatus archived = 1', kira.archived === 1, kira);
  check('(b) kiraStatus senarai kosong semua sifar', kiraStatus([]).all === 0 && kiraStatus([]).draft === 0);

  /* ===== (c) kunci i18n baharu wujud tanpa pendua ===== */

  const KUNCI = [
    'chipAll', 'chipActive', 'chipDraft', 'chipArchived',
    'colActivity', 'colPoints', 'colClosing', 'colStatus', 'colActions',
    'noMatch', 'leaderboardCallout',
  ];
  const blokEn = blokActivities(en);
  const blokMs = blokActivities(ms);
  for (const k of KUNCI) {
    const bilEn = (blokEn.match(new RegExp('\\b' + k + '\\s*:', 'g')) || []).length;
    const bilMs = (blokMs.match(new RegExp('\\b' + k + '\\s*:', 'g')) || []).length;
    check(`(c) en.ts ada kunci ${k} (sekali)`, bilEn === 1, { bilEn });
    check(`(c) ms.ts ada kunci ${k} (sekali)`, bilMs === 1, { bilMs });
  }
  // Nilai ikut spec Figma/ms: cip "Semua", "Aktif", "Draf", "Diarkib".
  check("(c) ms chipAll = 'Semua'", /chipAll:\s*'Semua'/.test(blokMs));
  check("(c) ms chipActive = 'Aktif'", /chipActive:\s*'Aktif'/.test(blokMs));
  check("(c) ms chipDraft = 'Draf'", /chipDraft:\s*'Draf'/.test(blokMs));
  check("(c) ms chipArchived = 'Diarkib' (bukan Diarkibkan)", /chipArchived:\s*'Diarkib'/.test(blokMs));
  check("(c) ms colClosing = 'Tarikh tutup'", /colClosing:\s*'Tarikh tutup'/.test(blokMs));
  check("(c) ms leaderboardCallout sebut papan kedudukan", /leaderboardCallout:\s*'[^']*papan kedudukan/.test(blokMs));
  check('(c) ms leaderboardCallout tiada ayat tukar mod', !/tukar mod|change mode/i.test(blokMs));
  // Kunci dipakai benar dalam halaman/komponen, bukan kunci mati.
  for (const k of ['chipAll', 'chipActive', 'chipDraft', 'chipArchived', 'noMatch', 'leaderboardCallout']) {
    check(`(c) halaman memanggil ${k}`, halamanKod.includes(`educator.activities.${k}`));
  }
  for (const k of ['colActivity', 'colPoints', 'colClosing', 'colStatus', 'colActions']) {
    check(`(c) komponen memanggil ${k}`, komponenKod.includes(`educator.activities.${k}`));
  }

  /* ===== (d) ciri yang sengaja tidak dibina ===== */

  const tiadaTeks = (nama: string, isi: string, teks: string) =>
    check(`(d) tiada "${teks}" dalam ${nama}`, !isi.includes(teks));
  tiadaTeks('komponen', komponenKod, 'Data contoh');
  tiadaTeks('halaman', halamanKod, 'Data contoh');
  tiadaTeks('halaman', halamanKod, 'Import dari kelas lain');
  tiadaTeks('en.ts', en, 'Import dari kelas lain');
  tiadaTeks('ms.ts', ms, 'Import dari kelas lain');
  check('(d) tiada dangerouslySetInnerHTML', !komponenKod.includes('dangerouslySetInnerHTML') && !halamanKod.includes('dangerouslySetInnerHTML'));
  // Lajur jadual mesti tepat lima: Aktiviti, Mata, Tarikh tutup, Status, Tindakan.
  const lajurDijangka = ['colActivity', 'colPoints', 'colClosing', 'colStatus', 'colActions'];
  const lajurDijumpai = Array.from(komponenKod.matchAll(/educator\.activities\.(col\w+)/g)).map((m) => m[1]);
  check('(d) jadual tepat 5 lajur (tiada Jenis/Mod/Hantaran)',
    lajurDijumpai.length === 5 && lajurDijangka.every((k) => lajurDijumpai.includes(k)),
    lajurDijumpai);
  check('(d) tiada kunci lajur Jenis/Mod/Hantaran',
    !/colType|colMode|colSubmissions|colTeam|colPeer/.test(blokEn) && !/colType|colMode|colSubmissions|colTeam|colPeer/.test(blokMs));
  // Tiada pertanyaan rangkaian baharu dalam komponen.
  check('(d) tiada pertanyaan Supabase dalam komponen', !komponenKod.includes('supabase.from(') && !komponenKod.includes('getServiceSupabase'));
  // Cip "Diarkib" disorok bila kosong; carian sentiasa dipaparkan.
  check('(d) cip Diarkib disorok bila 0', halamanKod.includes('c.nilai !== "archived" || c.bilangan > 0'));
  check('(d) syarat carian shown.length > 4 dibuang', !halamanKod.includes('shown.length > 4'));

  /* ===== Spesifikasi v4 dan cabang Library kekal ===== */

  check('pengepala tajuk 24px tebal #1f2b3a', halamanKod.includes('text-[24px] font-bold text-[#1f2b3a]'));
  check('pengepala subtajuk 15px #526484', halamanKod.includes('text-[15px] text-[#526484]'));
  check('cip segmen v4: bekas putih sempadan #dbdfea sudut 10px', halamanKod.includes('bg-white border border-[#dbdfea] rounded-[10px] p-1'));
  check('cip aktif #f2ecff / #5a2bd6', halamanKod.includes('bg-[#f2ecff] text-[#5a2bd6]'));
  check('butang cipta bawa classId', halamanKod.includes('`/educator/activities/new?classId=${classFilter}`'));
  check('jadual kad putih sempadan #e5e9f2 sudut 14px overflow-x-auto', komponenKod.includes('bg-white border border-[#e5e9f2] rounded-[14px] overflow-x-auto'));
  check('kepala jadual 12px huruf besar #6e7f99 latar #f8f9fc', komponenKod.includes('text-[12px] uppercase tracking-wide text-[#6e7f99] bg-[#f8f9fc]'));
  check('baris hover #faf8ff', komponenKod.includes('hover:bg-[#faf8ff]'));
  check('lajur Tarikh tutup disorok bawah 768px (hidden md:table-cell)', komponenKod.includes('hidden md:table-cell'));
  check('lencana mata participant.ptsBadge kekal dipakai', komponenKod.includes('participant.ptsBadge'));
  check('tarikh ikut LOKAL[bahasa] (ms-MY / en-GB)', komponenKod.includes('LOKAL[bahasa]'));
  check('subteks "N hari lagi" guna ui.daysLeft', komponenKod.includes('ui.daysLeft'));
  check('subteks "Tamat" guna papan.ended', komponenKod.includes('papan.ended'));
  check('callout v4 bg-violet-50 border border-violet-200 rounded-xl p-4', halamanKod.includes('bg-violet-50 border border-violet-200 rounded-xl p-4'));
  check('padam kekal melalui useConfirm', halamanKod.includes("await confirm({ title: t('educator.activities.deleteConfirm')"));
  check('pautan hantaran luar kekal noopener', halamanKod.includes('"_blank", "noopener"'));
  check('menu baris guna menuFor sedia ada (RowMenu dalam jadual, halaman lulus menuFor)',
    komponenKod.includes('items={menuFor(h)}') && halamanKod.includes('menuFor={menuFor}'));
  // Cabang Library kekal: penanda v3 masih ada dan onlyActive masih milik Library.
  check('Library kekal guna PageHead/Tabs/ProjectGrid', halamanKod.includes('libraryTitle') && halamanKod.includes('ProjectGrid'));
  check('Library kekal guna onlyActive', halamanKod.includes('onlyActive'));
  check('keadaan kosong dan openHint kekal', halamanKod.includes('emptyTitle') && halamanKod.includes('openHint'));

  /* ===== (e) regresi selftest v4 terdahulu ===== */

  const REGRESI = ['selftest-kzv4-2.ts', 'selftest-kzv4-3.ts', 'selftest-kzv4-5.ts'];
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
})().catch((e) => {
  console.error('RALAT selftest-kzv4-6:', e);
  process.exit(1);
});
