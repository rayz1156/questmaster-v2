/**
 * Ujian sendiri KZ-V4-8: halaman Kedudukan pendidik v4 (GAYA SAHAJA).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-8.ts
 *
 * Semakan statik terhadap fail sumber; tidak menyentuh pangkalan data
 * dan tidak mengimport komponen klien (supabase/React) supaya selamat
 * dijalankan dalam Node. Memeriksa (ikut kriteria penerimaan tiket):
 *   (a) kunci i18n baharu KZ-V4-8 (tieNote) wujud dalam en.ts DAN ms.ts
 *       tanpa kunci pendua dalam objek rankings,
 *   (b) page.tsx tiada eksport bernama (hanya `export default`,
 *       pengajaran KZ-V4-7),
 *   (c) rujukan AMARAN masih wujud: listTeamScores, listClassTeamScores,
 *       listScoreAdjustments, listTeamMembers, kitaran segar semula
 *       (setInterval 8 saat), baris kembang ahli (toggleTeam), pemilih
 *       aktiviti (activeId), cabang tanpa classId (PageHead + pemilih
 *       kelas), podium LeaderboardPodium serta fail LiveLeaderboard.tsx
 *       yang tidak diubah; fungsi pangkat withRank DINILAI DARIPADA
 *       SUMBER (bukan salinan) untuk membuktikan markah seri berkongsi
 *       pangkat yang sama (syarat spesifikasi item 4),
 *   (d) ciri yang sengaja tidak dibina: segmen Pasukan/Individu, suis
 *       "Papar kepada pelajar", lajur "Markah tambahan atau potongan",
 *       teks "Data contoh"; tiada pertanyaan rangkaian baharu, tiada
 *       dangerouslySetInnerHTML, tiada em dash,
 *   (e) regresi: selftest-kzv4-7, -kzv4-6, -kzv4-2 (SKIP dengan mesej
 *       jika skrip tiada pada cawangan; cawangan asas feat/live-quiz
 *       belum mengandungi selftest-kzv4-6).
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

// Ambik blok objek `rankings: { ... }` daripada kamus untuk semakan pendua.
function blokRankings(isi: string): string {
  const mula = isi.indexOf('rankings: {');
  if (mula < 0) return '';
  const selepas = isi.slice(mula);
  // Cari kurungan penutup sepadan dengan kiraan sedar petikan.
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

const HALAMAN = 'src/app/educator/rankings/page.tsx';
const halaman = read(HALAMAN);
const halamanKod = buangKomen(halaman);
const en = read('src/lib/i18n/kamus/en.ts');
const ms = read('src/lib/i18n/kamus/ms.ts');
const enRankings = blokRankings(en);
const msRankings = blokRankings(ms);

/* ===== (a) kunci i18n baharu wujud tanpa pendua ===== */

check('(a) en.ts ada kunci tieNote', enRankings.includes('tieNote:'));
check('(a) ms.ts ada kunci tieNote', msRankings.includes('tieNote:'));
// Nilai: teks UI Inggeris pada en, Melayu pada ms (ikuti teks tiket).
check(
  '(a) en.ts tieNote bernilai Tied scores share the same rank.',
  /tieNote:\s*'Tied scores share the same rank\.'/.test(enRankings)
);
check(
  '(a) ms.ts tieNote bernilai Pangkat sama mendapat kedudukan yang sama.',
  /tieNote:\s*'Pangkat sama mendapat kedudukan yang sama\.'/.test(msRankings)
);
// TS1117: tiada kunci pendua dalam objek rankings kedua-dua kamus.
check('(a) en.ts tiada kunci pendua dalam rankings', kunciPendua(enRankings).length === 0, kunciPendua(enRankings));
check('(a) ms.ts tiada kunci pendua dalam rankings', kunciPendua(msRankings).length === 0, kunciPendua(msRankings));
// Kunci lama yang dipakai halaman tidak hilang.
for (const k of ['colRank', 'colTeam', 'colActivities', 'colProgress', 'colPoints', 'title', 'desc', 'live', 'tableLabel', 'footerNote', 'selectClassAria', 'pickText']) {
  check('(a) en.ts kekal kunci ' + k, enRankings.includes(k + ':'));
  check('(a) ms.ts kekal kunci ' + k, msRankings.includes(k + ':'));
}

/* ===== (b) page.tsx tiada eksport bernama ===== */

// Hanya `export default` dibenarkan (pengajaran KZ-V4-7: eksport bernama
// daripada fail page menyebabkan build Next.js gagal).
const eksportBernama = halamanKod.match(/\bexport\s+(?:function|const|let|var|class|type|interface|enum|\{|\*)/g) || [];
check('(b) tiada eksport bernama dalam page.tsx', eksportBernama.length === 0, eksportBernama);
check('(b) export default wujud satu kali', (halamanKod.match(/export default/g) || []).length === 1);
// KepalaV4 ialah komponen tempatan, bukan eksport.
check('(b) KepalaV4 tidak dieksport', /function KepalaV4\(/.test(halamanKod) && !/export[^\n]*KepalaV4/.test(halamanKod));

/* ===== (c) rujukan AMARAN kekal ===== */

// Panggilan data dalam import tetap sama (tiada fungsi ditukar).
check('(c) import listTeamScores kekal', halamanKod.includes('listTeamScores'));
check('(c) import listClassTeamScores kekal', halamanKod.includes('listClassTeamScores'));
check('(c) import listScoreAdjustments kekal', halamanKod.includes('listScoreAdjustments'));
check('(c) import listTeamMembers kekal', halamanKod.includes('listTeamMembers'));
check('(c) import listMyHuntsByClass kekal', halamanKod.includes('listMyHuntsByClass'));
check('(c) import listMyClasses kekal', halamanKod.includes('listMyClasses'));
// Kitaran segar semula 8 saat kekal.
check('(c) segar semula setInterval 8 saat kekal', halamanKod.includes('setInterval(loadScores, 8000)'));
check('(c) fungsi loadScores kekal', /async function loadScores\(\)/.test(halamanKod));
check('(c) listTeamScores masih dipanggil dalam loadScores', halamanKod.includes('await listTeamScores(activeId)') && halamanKod.includes('await listTeamScores(h.id)'));
check('(c) listClassTeamScores masih dipanggil', halamanKod.includes('await listClassTeamScores(classId)'));
check('(c) listScoreAdjustments masih dipanggil', halamanKod.includes('await listScoreAdjustments(activeId)') && halamanKod.includes('await listScoreAdjustments(h.id)'));
// Baris kembang ahli: toggleTeam + listTeamMembers + renderRowExtra.
check('(c) toggleTeam kekal', /const toggleTeam = async \(teamId: string\)/.test(halamanKod));
check('(c) toggleTeam memanggil listTeamMembers', halamanKod.includes('await listTeamMembers(teamId)'));
check('(c) renderRowExtra kekal pada DataTable', halamanKod.includes('renderRowExtra={(r) =>'));
check('(c) onRowClick kekal toggleTeam', halamanKod.includes('onRowClick={(r) => toggleTeam(r.team_id)}'));
// Pemilih aktiviti activeId kekal.
check('(c) pemilih aktiviti activeId kekal', halamanKod.includes('value={activeId}') && halamanKod.includes('onChange={e => setActiveId(e.target.value)}'));
// Cabang tanpa classId kekal (PageHead + pemilih kelas).
check('(c) cabang tanpa classId kekal (PageHead)', halamanKod.includes('title={t(\'educator.rankings.pageTitle\')}'));
check('(c) pemilih kelas kekal (selectClassAria)', halamanKod.includes("aria-label={t('educator.rankings.selectClassAria')}"));
// Podium: komponen LeaderboardPodium masih dipakai dan LiveLeaderboard.tsx
// tidak diubah (tiada jejak tiket ini dalam fail itu, podium masih dieksport).
const liveLeaderboard = read('src/components/LiveLeaderboard.tsx');
check('(c) LeaderboardPodium kekal dipasang', /<LeaderboardPodium/.test(halamanKod));
check('(c) podium kekal diimport dari LiveLeaderboard', /import \{ LeaderboardPodium \} from "@\/components\/LiveLeaderboard";/.test(halamanKod));
check('(c) LiveLeaderboard.tsx tidak diubah (tiada jejak KZ-V4-8)', !liveLeaderboard.includes('KZ-V4-8'));
check('(c) LeaderboardPodium masih dieksport dari LiveLeaderboard', /export (function|const) LeaderboardPodium/.test(liveLeaderboard));
check('(c) podium dibungkus kad di halaman, bukan diubah komponen', halamanKod.includes('border-[#e5e9f2] rounded-[14px] p-[20px] mb-6'));

/* ===== (c2) fungsi pangkat withRank dinilai daripada sumber ===== */

// Spesifikasi item 4: nota tieNote HANYA dibina jika logik pangkat
// sememangnya beri pangkat sama untuk markah seri. Potong fungsi
// daripada FAIL SUMBER dan nilaikan dalam Node supaya ujian menguji
// kod sebenar yang dipakai halaman, bukan salinan.
function potongWithRank(isi: string): string {
  const mula = isi.indexOf('const withRank = ');
  if (mula < 0) throw new Error('fungsi withRank tidak dijumpai dalam ' + HALAMAN);
  const selepas = isi.slice(mula);
  const j = selepas.indexOf('\n  };');
  if (j < 0) throw new Error('penutup fungsi withRank tidak dijumpai');
  // new Function melaksana JavaScript biasa: ganti tandatangan TypeScript
  // dengan tandatangan biasa, dan buang `const withRank = ` supaya yang
  // dinilai ialah EKSPRESI arrow sahaja (return const ... tidak sah).
  const potongan = selepas
    .slice(0, j + 5)
    .replace(
      /const withRank = \(rows: \{ team_id: string; team_name: string; total_score: number \}\[\]\) =>/,
      'withRankFn = (rows) =>'
    )
    // Buang anotasi TypeScript dalam badan (new Function hanya faham JS).
    .replace('let lastScore: number | null = null;', 'let lastScore = null;');
  return 'const ' + potongan.replace(/\s*$/, '');
}

const withRank = new Function(potongWithRank(halaman) + '\nreturn withRankFn;')() as (
  rows: { team_id: string; team_name: string; total_score: number }[]
) => { team_id: string; team_name: string; total_score: number; rank: number }[];

const barisUji = (a: number, b: number, c: number) => [
  { team_id: 't1', team_name: 'A', total_score: a },
  { team_id: 't2', team_name: 'B', total_score: b },
  { team_id: 't3', team_name: 'C', total_score: c },
];
// Markah seri berkongsi pangkat yang sama (syarat nota tieNote).
check(
  '(c2) markah seri berkongsi pangkat (1,1,3)',
  JSON.stringify(withRank(barisUji(100, 100, 90)).map(r => r.rank)) === '[1,1,3]',
  withRank(barisUji(100, 100, 90))
);
// Pangkat seterusnya melompat selepas seri, buleh menegak berterusan.
check(
  '(c2) pangkat melompat selepas seri (1,1,3 bukan 1,1,2)',
  withRank(barisUji(100, 100, 90))[2].rank === 3
);
// Tanpa seri, pangkat berterusan 1,2,3.
check(
  '(c2) tanpa seri pangkat 1,2,3',
  JSON.stringify(withRank(barisUji(100, 90, 80)).map(r => r.rank)) === '[1,2,3]'
);
// Baris tunggal mendapat pangkat 1.
check('(c2) baris tunggal pangkat 1', withRank([{ team_id: 't1', team_name: 'A', total_score: 5 }])[0].rank === 1);
// withRank dipakai oleh halaman (bukan kod mati).
check('(c2) withRank dipakai untuk ranked', halamanKod.includes('const ranked: BarisRank[] = withRank('));

/* ===== (d) ciri yang sengaja tidak dibina dan gaya v4 ===== */

// Segmen Pasukan/Individu tidak dibina (tiada data individu di sini).
check('(d) tiada segmen Individu', !halamanKod.includes('segmentIndividu') && !/\btabIndividu\b/.test(halamanKod));
check('(d) tiada kunci i18n segmen individu baharu', !enRankings.includes('individual') && !msRankings.includes('individual'));
// Suis "Papar kepada pelajar" tidak dibina.
check('(d) tiada suis Papar kepada pelajar', !/showToStudents|paparKepada|showStudents/.test(halamanKod));
// Lajur "Markah tambahan atau potongan" tidak ditambah.
check('(d) tiada lajur penyesuaian baharu', !halamanKod.includes('key: "adjustments"') && !halamanKod.includes('key: "adjustment"'));
// Teks "Data contoh" tidak dibina.
check('(d) tiada teks Data contoh', !/sampleData|Data contoh|Example data/.test(halamanKod));
// Tiada pertanyaan rangkaian baharu: halaman tidak bersentuhan dengan
// supabase langsung (semua melalui lib/data).
const dariJadual = (halamanKod.match(/\.from\("/g) || []).length;
const rpcJadual = (halamanKod.match(/\.rpc\(/g) || []).length;
const laluanFetch = (halamanKod.match(/fetch\(/g) || []).length;
check('(d) tiada pertanyaan jadah/rpc/fetch baharu', dariJadual === 0 && rpcJadual === 0 && laluanFetch === 0, { dariJadual, rpcJadual, laluanFetch });
check('(d) tiada dangerouslySetInnerHTML', !halamanKod.includes('dangerouslySetInnerHTML'));
check('(d) tiada em dash dalam halaman', !halaman.includes('\u2014'));

// Gaya v4 pengepala: tajuk 24px tebal #1f2b3a, subtajuk 15px #526484.
check('(d) tajuk 24px tebal #1f2b3a', halamanKod.includes('text-[24px] font-bold text-[#1f2b3a]'));
check('(d) subtajuk 15px #526484', halamanKod.includes('text-[15px] text-[#526484] mt-0.5'));
// Kanan: pemilih aktiviti, butang segar semula, penunjuk Langsung kekal.
check('(d) butang Segar semula kekal (outline)', halamanKod.includes('variant="outline"'));
check('(d) penunjuk Langsung kekal', halamanKod.includes("t('educator.rankings.live')"));
// Kepala lajur: 12px huruf besar #6e7f99 (KepalaV4) pada semua 5 lajur.
const kepalaV4Diguna = (halamanKod.match(/<KepalaV4>/g) || []).length;
check('(d) KepalaV4 dipakai pada 5 lajur', kepalaV4Diguna === 5, kepalaV4Diguna);
check('(d) span kepala 12px huruf besar #6e7f99', halamanKod.includes('text-[12px] font-semibold uppercase tracking-wide text-[#6e7f99]'));
// Latar kepala jadual #f8f9fc mengatasi latar kit (corak KZ-V4-7).
check('(d) latar kepala #f8f9fc pada DataTable', halamanKod.includes('className="[&_thead_tr]:bg-[#f8f9fc]"'));
// Nama pasukan 15px tebal #1f2b3a; mata 15px tebal tabular.
check('(d) nama pasukan 15px tebal #1f2b3a', halamanKod.includes('text-[15px] font-bold text-[#1f2b3a] truncate'));
check('(d) mata 15px tebal tabular', halamanKod.includes('text-[15px] font-bold text-[#1f2b3a] tabular-nums'));
// Nota kecil di bawah jadual: 13px #6e7f99 dengan kunci tieNote.
check('(d) nota tieNote 13px #6e7f99', halamanKod.includes('text-[13px] text-[#6e7f99] mt-3'));
check('(d) nota memakai kunci tieNote', halamanKod.includes("t('educator.rankings.tieNote')"));
// footerNote lama kekal dipapar (tiada teks sedia ada dibuang).
check('(d) footerNote kekal dipapar', halamanKod.includes("t('educator.rankings.footerNote')"));
// Kad EmptyState sempadan v4 (kedua-dua cabang).
check('(d) dua kad EmptyState sempadan v4', (halamanKod.match(/bg-white border border-\[#e5e9f2\] rounded-\[14px\] shadow-card/g) || []).length === 2);

/* ===== (e) regresi selftest v4 terdahulu ===== */

const REGRESI = ['selftest-kzv4-7.ts', 'selftest-kzv4-6.ts', 'selftest-kzv4-2.ts'];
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
