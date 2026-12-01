/**
 * Ujian sendiri KZ-V4-9: segmen Pasukan / Individu pada tab Kedudukan.
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-9.ts
 *
 * Semakan statik + penilaian fungsi tulen DARIPADA SUMBER (bukan salinan):
 *   (a) pangkatIndividu: markah seri berkongsi pangkat (1,1,3) dan senarai
 *       kosong tidak membingkai,
 *   (b) segmenLalai: pasukan semua 0 => Individu; ada mata => Pasukan,
 *   (c) kunci i18n baharu wujud dalam en.ts DAN ms.ts tanpa pendua,
 *   (d) page.tsx tiada eksport bernama,
 *   (e) regresi: selftest-kzv4-8, -kzv4-7, -kzv4-2.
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

/* ===== fungsi tulen dinilai daripada fail sumber ===== */

// Potong badan fungsi bernama `nama` daripada sumber dengan kiraan kurungan.
// Kurungan dalam TANDATANGAN (cth. jenis parameter { total_score: number })
// tidak dikira; kiraan hanya bermula pada kurungan pembuka badan.
function potongFungsi(isi: string, nama: string): string {
  const mula = isi.indexOf(`export function ${nama}(`);
  if (mula < 0) throw new Error(`fungsi ${nama} tidak dijumpai`);
  // Cari kurungan penutup parameter dengan kiraan kurungan biasa.
  let dalam = 0;
  let i = isi.indexOf('(', mula);
  let penutupParam = -1;
  for (; i < isi.length; i++) {
    if (isi[i] === '(') dalam++;
    else if (isi[i] === ')') { dalam--; if (dalam === 0) { penutupParam = i; break; } }
  }
  if (penutupParam < 0) throw new Error(`parameter ${nama} tidak dijumpai`);
  // Badan bermula pada '{' pertama selepas penutup parameter.
  const mulaBadan = isi.indexOf('{', penutupParam);
  dalam = 0;
  for (let j = mulaBadan; j < isi.length; j++) {
    if (isi[j] === '{') dalam++;
    else if (isi[j] === '}') { dalam--; if (dalam === 0) return isi.slice(mula, j + 1); }
  }
  throw new Error(`penutup fungsi ${nama} tidak dijumpai`);
}

const KOMPONEN = 'src/components/educator/KedudukanIndividuV4.tsx';
const sumberKomponen = read(KOMPONEN);

const pangkatIndividu = new Function(
  potongFungsi(sumberKomponen, 'pangkatIndividu')
    .replace('export function pangkatIndividu(baris: ClassIndividualScore[]): BarisBerpangkat[] {', 'function pangkatIndividu(baris) {')
    .replace('let skorTerkini: number | null = null;', 'let skorTerkini = null;')
    + '\nreturn pangkatIndividu;'
)() as (b: { total_score: number }[]) => { total_score: number; rank: number }[];

const segmenLalai = new Function(
  potongFungsi(sumberKomponen, 'segmenLalai')
    .replace('export function segmenLalai(barisPasukan: { total_score: number }[]): "pasukan" | "individu" {', 'function segmenLalai(barisPasukan) {')
    + '\nreturn segmenLalai;'
)() as (b: { total_score: number }[]) => 'pasukan' | 'individu';

/* ===== (a) pangkatIndividu ===== */

const baris = (n: number) => ({ user_id: `u${n}`, class_id: 'c', display_name: `P${n}`, total_score: n });
// Markah seri berkongsi pangkat: 100, 100, 90 -> 1, 1, 3.
const ujiSeri = pangkatIndividu([baris(100), baris(100), baris(90)]);
check('(a) markah seri berkongsi pangkat (1,1,3)', JSON.stringify(ujiSeri.map(r => r.rank)) === '[1,1,3]', ujiSeri);
// Senarai kosong tidak membingkai.
check('(a) senarai kosong memulangkan array kosong', pangkatIndividu([]).length === 0);
// Susunan menurun dipaksa oleh fungsi itu sendiri.
const takSusun = pangkatIndividu([baris(10), baris(300), baris(10), baris(700)]);
check('(a) fungsi menyusun sendiri menurun', JSON.stringify(takSusun.map(r => r.total_score)) === '[700,300,10,10]' && takSusun[2].rank === 3 && takSusun[3].rank === 3, takSusun);
// Tiada pelajar: pangkat tunggal 1.
check('(a) baris tunggal pangkat 1', pangkatIndividu([baris(5)])[0].rank === 1);

/* ===== (b) segmenLalai ===== */

check('(b) pasukan semua 0 => Individu', segmenLalai([{ total_score: 0 }, { total_score: 0 }]) === 'individu');
check('(b) pasukan kosong => Individu', segmenLalai([]) === 'individu');
check('(b) ada pasukan bermata => Pasukan', segmenLalai([{ total_score: 0 }, { total_score: 12 }]) === 'pasukan');

/* ===== kunci i18n dan pendua ===== */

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
const enRank = blok(en, 'rankings');
const msRank = blok(ms, 'rankings');
const KUNCI_BAHARU = ['segPasukan', 'segIndividu', 'segAria', 'colStudent', 'colLiveQuiz', 'colAdjustment', 'colTotal', 'studentFallback', 'tableLabelIndividu', 'noStudentsTitle', 'noStudentsText'];
for (const k of KUNCI_BAHARU) {
  check(`(c) en.ts ada kunci ${k}`, enRank.includes(k + ':'));
  check(`(c) ms.ts ada kunci ${k}`, msRank.includes(k + ':'));
}
check('(c) en.ts tiada kunci pendua dalam rankings', kunciPendua(enRank).length === 0, kunciPendua(enRank));
check('(c) ms.ts tiada kunci pendua dalam rankings', kunciPendua(msRank).length === 0, kunciPendua(msRank));
// Semakan serasi dengan kzv4-8 (d): tiada substring "individual" huruf kecil.
check('(c) en.ts rankings tiada "individual" huruf kecil', !enRank.includes('individual'));
check('(c) ms.ts rankings tiada "individual" huruf kecil', !msRank.includes('individual'));

/* ===== (d) page.tsx tiada eksport bernama ===== */

const halaman = read('src/app/educator/rankings/page.tsx');
const eksportBernama = halaman.match(/\bexport\s+(?:function|const|let|var|class|type|interface|enum|\{|\*)/g) || [];
check('(d) tiada eksport bernama dalam page.tsx', eksportBernama.length === 0, eksportBernama);
check('(d) export default wujud satu kali', (halaman.match(/export default/g) || []).length === 1);

/* ===== semakan tambahan ikut skop tiket ===== */

// localStorage kunci kz_kedudukan_segmen dipakai dengan try/catch.
check('kunci localStorage kz_kedudukan_segmen wujud', halaman.includes('kz_kedudukan_segmen'));
check('bacaSegmenTersimpan dilindungi try/catch', /function bacaSegmenTersimpan[\s\S]*?try {[\s\S]*?} catch/.test(halaman));
// Muatan individu dengan .catch(() => []).
check('muatIndividu memakai .catch(() => [])', halaman.includes('.catch(() => []'));
check('halaman memanggil listClassIndividualScores', halaman.includes('listClassIndividualScores(classId)'));
// Komponen: tiada dangerouslySetInnerHTML, tiada paparan user_id/e-mel.
check('komponen tiada dangerouslySetInnerHTML', !sumberKomponen.includes('dangerouslySetInnerHTML'));
check('komponen tiada em dash', !sumberKomponen.includes('\u2014'));
check('komponen tidak memaparkan user_id (hanya key)', !/\{r\.user_id\}|>\{r\.user_id\}/.test(sumberKomponen));
check('komponen memakai LeaderboardPodium tanpa ubah LiveLeaderboard', sumberKomponen.includes('LeaderboardPodium') && !read('src/components/LiveLeaderboard.tsx').includes('KZ-V4-9'));
// Segmen hanya dalam cabang classId.
check('segmen dikawal {classId &&', /\{classId && \(/.test(halaman));

/* ===== (e) regresi ===== */

for (const skrip of ['selftest-kzv4-8.ts', 'selftest-kzv4-7.ts', 'selftest-kzv4-2.ts']) {
  if (!existsSync(join(ROOT, 'scripts', skrip))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip} :: skrip tiada pada cawangan ini`);
    continue;
  }
  const r = spawnSync(`npx tsx scripts/${skrip}`, { cwd: ROOT, shell: true, encoding: 'utf-8', env: { ...process.env, npx_config_yes: 'true' } });
  const barisAkhir = (r.stdout || '').trim().split(/\r?\n/).pop() || '';
  check(`(e) regresi ${skrip} lulus (${barisAkhir})`, r.status === 0, { status: r.status, barisAkhir, stderr: (r.stderr || '').slice(-300) });
}

/* ===== ringkasan ===== */

console.log('');
if (fail === 0) {
  console.log(`SEMUA LULUS (${pass} semakan${skip > 0 ? `, ${skip} SKIP` : ''})`);
  process.exit(0);
} else {
  console.log(`GAGAL: ${fail} semakan gagal daripada ${pass + fail}`);
  process.exit(1);
}
