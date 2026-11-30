/**
 * Ujian sendiri KZ-V4-7: tab Orang v4 (GAYA SAHAJA).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-7.ts
 *
 * Semakan statik terhadap fail sumber; tidak menyentuh pangkalan data
 * dan tidak mengimport komponen klien (supabase/React) supaya selamat
 * dijalankan dalam Node. Memeriksa (ikut kriteria penerimaan tiket):
 *   (a) kunci i18n baharu KZ-V4-7 (subtabsLabel) wujud dalam en.ts DAN
 *       ms.ts tanpa kunci pendua dalam objek people,
 *   (b) semua fungsi/rujukan AMARAN masih wujud dalam page.tsx: klikUrut,
 *       IkonUrut, LaciMarkahPeserta, eksport CSV, import CSV pasukan
 *       (dryRun dan sah), qm_team_invites, RPC qm_team_member_counts,
 *       EducatorsCard, EmailExportButton, namaAhli, serta susunan lajur,
 *   (c) fungsi tulen padananCari DINILAI DARIPADA SUMBER (bukan salinan)
 *       dengan rentetan kosong, huruf besar/kecil, nilai null dan
 *       berbilang nilai,
 *   (d) tiada ciri yang sengaja tidak dibina: butang jemput pelajar,
 *       lajur E-mel/Aktif terakhir, "Memaparkan N daripada M", "Muat lagi",
 *       tiada pertanyaan rangkaian/jadual baharu, tiada dangerouslySetInnerHTML,
 *   (e) regresi: selftest-kzv4-6, -kzv4-5, -kzv4-2 (SKIP dengan mesej jika
 *       skrip tiada pada cawangan; cawangan asas feat/live-quiz belum
 *       mengandungi selftest-kzv4-6).
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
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

// Ambik blok objek `people: { ... }` daripada kamus untuk semakan pendua.
function blokPeople(isi: string): string {
  const mula = isi.indexOf('people: {');
  if (mula < 0) return '';
  const selepas = isi.slice(mula);
  // Cari kurungan penutup sepadan dengan kiraan kasar sedar petikan.
  let dalam = 0;
  let dalamRentetan: string | null = null;
  for (let i = selepas.indexOf('{'); i < selepas.length; i += 1) {
    const c = selepas[i];
    if (dalamRentetan) {
      if (c === '\\') i += 1;
      else if (c === dalamRentetan) dalamRentetan = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      dalamRentetan = c;
      continue;
    }
    if (c === '{') dalam += 1;
    else if (c === '}') {
      dalam -= 1;
      if (dalam === 0) return selepas.slice(0, i + 1);
    }
  }
  return '';
}

// Kunci pendua dalam satu objek menyebabkan TS1117; kesan semua kunci
// `kata:` pada permulaan baris dalam blok dan kesan penduanya.
function kunciPendua(blok: string): string[] {
  const bilang: Record<string, number> = {};
  for (const baris of blok.split(/\r?\n/)) {
    const m = /^\s{4,}([A-Za-z0-9_]+):/.exec(baris);
    if (m) bilang[m[1]] = (bilang[m[1]] || 0) + 1;
  }
  return Object.entries(bilang)
    .filter(([, n]) => n > 1)
    .map(([k]) => k);
}

const HALAMAN = 'src/app/educator/classes/[id]/people/page.tsx';
const halaman = read(HALAMAN);
const halamanKod = buangKomen(halaman);
const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');
const enPeople = blokPeople(en);
const msPeople = blokPeople(ms);

/* ===== (a) kunci i18n baharu wujud tanpa pendua ===== */

check('(a) en.ts ada kunci subtabsLabel', enPeople.includes('subtabsLabel:'));
check('(a) ms.ts ada kunci subtabsLabel', msPeople.includes('subtabsLabel:'));
// Nilai: teks UI Inggeris pada en, Melayu pada ms, kedua-duanya bukan kosong.
check(
  '(a) en.ts subtabsLabel bernilai People sections',
  /subtabsLabel:\s*'People sections'/.test(enPeople)
);
check(
  '(a) ms.ts subtabsLabel bernilai Bahagian orang',
  /subtabsLabel:\s*'Bahagian orang'/.test(msPeople)
);
// TS1117: tiada kunci pendua dalam objek people kedua-dua kamus.
check('(a) en.ts tiada kunci pendua dalam people', kunciPendua(enPeople).length === 0, kunciPendua(enPeople));
check('(a) ms.ts tiada kunci pendua dalam people', kunciPendua(msPeople).length === 0, kunciPendua(msPeople));
// Kunci lama yang dipakai halaman tidak hilang.
for (const k of ['tabStudents', 'tabTeams', 'tabEducators', 'searchPeople', 'exportCsv']) {
  check('(a) en.ts kekal kunci ' + k, enPeople.includes(k + ':'));
  check('(a) ms.ts kekal kunci ' + k, msPeople.includes(k + ':'));
}

/* ===== (b) fungsi dan rujukan AMARAN kekal ===== */

check('(b) klikUrut masih wujud', /const klikUrut = \(kunci: KunciUrut/.test(halamanKod));
check('(b) IkonUrut masih wujud', /const IkonUrut = /.test(halamanKod));
check('(b) kedua-dua dipanggil oleh kepala lajur', halamanKod.includes('klikUrut("nama", 1)') && halamanKod.includes('<IkonUrut kunci="nama" />'));
check('(b) LaciMarkahPeserta kekal dipasang', /<LaciMarkahPeserta/.test(halamanKod));
check('(b) eksport CSV kekal ke laluan members/export', halamanKod.includes('/api/classes/${id}/members/export'));
check('(b) import CSV pasukan kekal (dryRun dan sah)', halamanKod.includes('teams/import-csv${confirm ? "" : "?dryRun=1"}'));
check('(b) templat import kekal', halamanKod.includes('/api/classes/${id}/teams/template'));
check('(b) jemputan pasukan kekal qm_team_invites', halamanKod.includes('qm_team_invites'));
check('(b) RPC qm_team_member_counts kekal', halamanKod.includes('rpc("qm_team_member_counts"'));
check('(b) EducatorsCard kekal dipasang', /<EducatorsCard classId=\{id\} \/>/.test(halamanKod));
check('(b) EmailExportButton kekal dipasang', /<EmailExportButton classId=\{id\} \/>/.test(halamanKod));
check('(b) namaAhli kekal dipakai', halamanKod.includes('namaAhli(m)'));
// Susunan lajur jadual pelajar TIDAK berubah (AMARAN).
const susunanDikehendaki = ['key: "nama"', 'key: "status"', 'key: "serta"', 'key: "aktiviti"', 'key: "langsung"', 'key: "jumlah"', 'key: "kedudukan"'];
const kedudukanLajur = susunanDikehendaki.map((k) => halamanKod.indexOf(k));
check(
  '(b) susunan lajur pelajar kekal sama',
  kedudukanLajur.every((p) => p >= 0) && kedudukanLajur.every((p, i) => i === 0 || p > kedudukanLajur[i - 1]),
  kedudukanLajur
);
// Kedua-dua jadual masih memanggil klikUrut yang sama (tiada susunan salinan):
// 5 kepala lajur boleh disusun + 1 Select mudah alih = 6 panggilan.
const panggilanKlik = (halamanKod.match(/klikUrut\(/g) || []).length;
check('(b) tiada logik susunan disalin (klikUrut dipanggil 6 kali)', panggilanKlik === 6, panggilanKlik);

/* ===== (c) fungsi tulen padananCari dinilai daripada sumber ===== */

// Potong badan fungsi daripada FAIL SUMBER dan nilaikan dalam Node supaya
// ujian menguji kod sebenar yang dipakai halaman, bukan salinan.
function potongPadananCari(isi: string): string {
  const mula = isi.indexOf('export function padananCari');
  if (mula < 0) throw new Error('fungsi padananCari tidak dijumpai dalam ' + HALAMAN);
  const selepas = isi.slice(mula);
  const j = selepas.indexOf('\n}');
  if (j < 0) throw new Error('penutup fungsi padananCari tidak dijumpai');
  // new Function melaksana JavaScript biasa: ganti tandatangan TypeScript
  // dengan tandatangan biasa (parameter rehat menjadi parameter biasa).
  return selepas
    .slice(0, j + 2)
    .replace(
      /^export function padananCari\(q: string, \.\.\.nilai: \(string \| null \| undefined\)\[\]\): boolean \{/,
      'function padananCari(q, ...nilai) {'
    );
}

const padananCari = new Function('return ' + potongPadananCari(halaman))() as (
  q: string,
  ...nilai: (string | null | undefined)[]
) => boolean;

// Jarum kosong: semua baris sepadan (tiada tapisan).
check('(c) padananCari("") sepadan semua', padananCari('', 'Ali', 'Abu') === true);
check('(c) padananCari("   ") sepadan semua (jarum ruang sahaja)', padananCari('   ', 'Ali') === true);
// Sepadan separa dan tidak peka huruf besar/kecil.
check('(c) padananCari("ali", "Ahmad Ali") benar', padananCari('ali', 'Ahmad Ali') === true);
check('(c) padananCari("AHMAD", "ahmad ali") benar (huruf besar)', padananCari('AHMAD', 'ahmad ali') === true);
check('(c) padananCari("zain", "Ahmad Ali") palsu', padananCari('zain', 'Ahmad Ali') === false);
// Berbilang nilai: sepadan jika mana-mana satu mengandungi jarum.
check('(c) berbilang nilai, sepadan kedua', padananCari('pasukan', 'Ali', 'Pasukan Merah') === true);
check('(c) berbilang nilai, tiada sepadan', padananCari('gamma', 'Ali', 'Pasukan Merah') === false);
// Nilai null/undefined/selamat dikosongkan, tidak melontar ralat.
check('(c) nilai null selamat', padananCari('ali', null, undefined, 'Ali') === true);
check('(c) nilai null sahaja tidak sepadan jarum', padananCari('ali', null, undefined, '') === false);
// Fungsi benar-benar dipakai oleh kedua-dua tapisan halaman, bukan kod mati.
check('(c) padananCari dipakai tapisan pelajar', halamanKod.includes('padananCari(q, name(m))'));
check('(c) padananCari dipakai tapisan pasukan', halamanKod.includes('padananCari(q, String(tm.name || ""))'));

/* ===== (d) ciri yang sengaja tidak dibina dan gaya v4 ===== */

// Butang jemput pelajar: tiada aliran jemputan dalam halaman, jadi tiada.
check('(d) tiada modal jemputan pelajar dibina', !/InviteParticipantsModal|inviteParticipants/.test(halamanKod));
check('(d) tiada kunci i18n jemput pelajar baharu', !enPeople.includes('inviteStudent') && !msPeople.includes('inviteStudent'));
// Lajur E-mel dan Aktif terakhir tidak ditambah (data tidak dimuat).
check('(d) tiada lajur E-mel pada jadual pelajar', !halamanKod.includes('key: "email"'));
check('(d) tiada lajur Aktif terakhir', !halamanKod.includes('key: "lastActive"'));
// Bilangan lajur jadual kekal: 7 pelajar + 3 pasukan, tiada lajur baharu.
const bilLajur = (halamanKod.match(/key: "([a-z]+)",/g) || []).length;
check('(d) bilangan lajur kekal 10 (7 pelajar + 3 pasukan)', bilLajur === 10, bilLajur);
// "Memaparkan N daripada M" dan "Muat lagi" tidak dibina.
check('(d) tiada Memaparkan N daripada M', !/showing|memaparkan/i.test(halamanKod));
check('(d) tiada butang Muat lagi', !/loadMore|muatLagi|Load more|Muat lagi/.test(halamanKod));
// Tiada pertanyaan rangkaian/jadual/API baharu: panggilan jadual sedia ada
// kekal (2 select qm_team_invites, 1 RPC kiraan ahli), tiada jadual lain.
const dariJadual = (halamanKod.match(/\.from\("([a-z_]+)"\)/g) || []);
const rpcJadual = (halamanKod.match(/\.rpc\("([a-z_]+)"/g) || []);
check(
  '(d) tiada pertanyaan jadual baharu',
  dariJadual.length === 2 &&
    dariJadual.every((s) => s.includes('qm_team_invites')) &&
    rpcJadual.length === 1 &&
    rpcJadual[0].includes('qm_team_member_counts'),
  { dariJadual, rpcJadual }
);
// Laluan fetch kekal dua yang sedia ada: members/export dan teams/import-csv.
const laluanFetch = (halamanKod.match(/fetch\(`\/api\/classes\/\$\{id\}\/(members\/export|teams\/import-csv)/g) || []);
check(
  '(d) laluan fetch kekal dua sedia ada',
  laluanFetch.length === 2 &&
    laluanFetch.some((s) => s.includes('members/export')) &&
    laluanFetch.some((s) => s.includes('teams/import-csv')),
  laluanFetch
);
check('(d) tiada dangerouslySetInnerHTML', !halamanKod.includes('dangerouslySetInnerHTML'));
check('(d) tiada em dash dalam halaman', !halaman.includes('\u2014'));

// Segmen v4: putih, sempadan hairline (#dbdfea), sudut 10px, aktif
// #f2ecff / #5a2bd6, teks 14px, bilangan pelajar dan pasukan.
check('(d) segmen latar putih sempadan hairline sudut 10px', halamanKod.includes('bg-white border border-hairline rounded-[10px]'));
check('(d) segmen item aktif #f2ecff teks #5a2bd6', halamanKod.includes('bg-[#f2ecff] text-[#5a2bd6]'));
check('(d) segmen teks 14px', halamanKod.includes('rounded-[8px] text-[14px] font-medium'));
check('(d) segmen role tablist dengan aria-label i18n', halamanKod.includes("role=\"tablist\"") && halamanKod.includes("t('educator.people.subtabsLabel')"));
check('(d) segmen bawa bilangan pelajar', halamanKod.includes('members.length > 0 ? ` (${members.length})` : ""'));
check('(d) segmen bawa bilangan pasukan teams.length', halamanKod.includes('teams.length > 0 ? ` (${teams.length})` : ""'));
check('(d) segmen menggantikan Tabs kit', !halamanKod.includes('<Tabs'));
// Bar tindakan di kanan segmen: carian sedia ada, eksport sedia ada,
// EmailExportButton sedia ada, bungkus ke bawah pada skrin kecil.
check('(d) bar tindakan di kanan (ml-auto, flex-wrap)', halamanKod.includes('flex items-center gap-3 flex-wrap ml-auto'));
check('(d) medan carian kekal', halamanKod.includes('value={q}') && halamanKod.includes('onChange={(e) => setQ(e.target.value)}'));
// Kepala jadual: 12px huruf besar #6e7f99 atas latar #f8f9fc (kedua-dua jadual).
check('(d) kepala 12px huruf besar #6e7f99', halamanKod.includes('text-[12px] font-semibold uppercase tracking-wide text-[#6e7f99]'));
check('(d) latar kepala #f8f9fc pelajar', halamanKod.includes('className="[&_thead_tr]:bg-[#f8f9fc]"'));
check('(d) dua jadual sama-sama guna latar kepala v4', (halamanKod.match(/\[&_thead_tr\]:bg-\[#f8f9fc\]/g) || []).length === 2);
// Lajur nama: avatar 32px (size sm kit) + nama 15px tebal #1f2b3a.
check('(d) nama pelajar 15px tebal #1f2b3a', halamanKod.includes('text-[15px] font-bold text-[#1f2b3a]'));
check('(d) avatar kekal size sm (32px kit)', halamanKod.includes('<Avatar name={name(m)} size="sm" index={i} />'));
// Teks lain 14px #526484; lencana pending kekal 12px.
check('(d) teks biasa 14px #526484', halamanKod.includes('text-[14px] text-[#526484]'));
check('(d) lencana pending kekal 12px', halamanKod.includes('rounded-full text-[12px] bg-[#FBF0DC] text-[#96661A]'));

/* ===== (e) regresi selftest v4 terdahulu ===== */

const REGRESI = ['selftest-kzv4-6.ts', 'selftest-kzv4-5.ts', 'selftest-kzv4-2.ts'];
for (const skrip of REGRESI) {
  if (!existsSync(join(ROOT, 'scripts', skrip))) {
    skip++;
    console.log('SKIP (e) regresi ' + skrip + ' :: skrip tiada pada cawangan ini (belum digabung ke feat/live-quiz)');
    continue;
  }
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
  console.log(`SEMUA LULUS (${pass} semakan${skip > 0 ? `, ${skip} SKIP` : ''})`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}
