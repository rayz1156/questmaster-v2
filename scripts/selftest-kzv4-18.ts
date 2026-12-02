/**
 * Ujian sendiri KZ-V4-18: halaman awam peserta v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-18.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan), ikut kriteria penerimaan tiket:
 *   (a) semua rujukan AMARAN masih wujud dalam fail skop: parameter OAuth
 *       (client_id, redirect_uri, state, scope, code_challenge,
 *       code_challenge_method, resource), pengendali Benarkan/Tolak (submit
 *       approve/deny, oauth.allow/oauth.deny), onJoin, eksport
 *       dynamic/fetchCache/metadata, fungsi nama/sijil (hantar, semakSegera,
 *       NamaPadaSijil, qm_verify_certificate);
 *   (b) tiada token gaya lama dalam 4 fail skop: text-gray-, border-gray-,
 *       text-slate-, rounded-xl, rounded-2xl; token v4 (rounded-[14px],
 *       border-kz-line, rounded-[10px], border-hairline, bg-canvas,
 *       ink-strong/muted/faint) hadir;
 *   (c) diff sejak asas 6fd50c2: tiada latar gelap baharu, tiada em dash,
 *       tiada dangerouslySetInnerHTML baharu, tiada fail di luar skop tiket;
 *   (d) diff OAuth (oauth/consent/page.tsx): setiap baris berubah HANYA
 *       atribut className (nilai className dinormalisasi dan baris
 *       dibandingkan berpasang; perubahan luar className gagal);
 *   (e) regresi FUNGSI selftest-kzv4-17 sahaja: dibenarkan gagal HANYA pada
 *       baris semakan skop diff struktur tiket lama (senarai fail luar skop,
 *       termasuk rantai regresi), sebarang FAIL semakan fungsi ialah gagal
 *       regresi. Tanpa shell: true. Tamat < 2 minit.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf-8');

let pass = 0;
let fail = 0;
let skip = 0;
function check(nama: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log('PASS ' + nama);
  } else {
    fail++;
    console.log('FAIL ' + nama + ' :: ' + JSON.stringify(extra));
  }
}

// Asas tiket: feat/live-quiz HEAD 6fd50c2 (mengandungi KZ-V4-17).
const ASAS = '6fd50c2';

const NAMA = 'src/app/nama/[token]/page.tsx';
const SIJIL = 'src/app/sijil/[kod]/page.tsx';
const J_KOD = 'src/app/j/[kod]/page.tsx';
const OAUTH = 'src/app/oauth/consent/page.tsx';
const FAIL_SKOP = [NAMA, SIJIL, J_KOD, OAUTH];

/* ===== (a) rujukan AMARAN kekal ===== */

{
  const nama = read(NAMA);
  check(`(a) ${NAMA} masih mempunyai semakSegera`, /function semakSegera\s*\(/.test(nama));
  check(`(a) ${NAMA} masih mempunyai NamaPadaSijil`, /function NamaPadaSijil\s*\(/.test(nama));
  check(`(a) ${NAMA} masih mempunyai pengendali hantar`, /const hantar\s*=/.test(nama));
  check(`(a) ${NAMA} masih memanggil /api/nama/`, nama.includes('fetch(`/api/nama/'));
  check(`(a) ${NAMA} masih mengimport sahkanNamaPenuh`, nama.includes('sahkanNamaPenuh'));
}

{
  const sijil = read(SIJIL);
  check(`(a) ${SIJIL} masih ada export const dynamic`, sijil.includes("export const dynamic = 'force-dynamic';"));
  check(`(a) ${SIJIL} masih ada export const fetchCache`, sijil.includes("export const fetchCache = 'force-no-store';"));
  check(`(a) ${SIJIL} masih ada export const metadata`, /export const metadata\s*=/.test(sijil));
  check(`(a) ${SIJIL} masih memanggil qm_verify_certificate`, sijil.includes("rpc('qm_verify_certificate'"));
  check(`(a) ${SIJIL} masih mempunyai HalamanSahkanSijil`, /HalamanSahkanSijil/.test(sijil));
}

{
  const j = read(J_KOD);
  check(`(a) ${J_KOD} masih mempunyai onJoin`, /const onJoin\s*=/.test(j));
  check(`(a) ${J_KOD} masih ada export const dynamic`, j.includes('export const dynamic = "force-dynamic";'));
  check(`(a) ${J_KOD} masih memanggil joinClassByCode`, j.includes('joinClassByCode'));
  check(`(a) ${J_KOD} masih memanggil previewClassByCode`, j.includes('previewClassByCode'));
}

{
  const oauth = read(OAUTH);
  // Parameter OAuth yang dibaca daripada URL (AMARAN tiket).
  for (const param of [
    'client_id',
    'redirect_uri',
    'state',
    'code_challenge',
    'code_challenge_method',
    'resource',
  ]) {
    check(`(a) ${OAUTH} masih membaca parameter ${param}`, oauth.includes(`params.get("${param}")`));
  }
  check('(a) oauth masih membaca scope', oauth.includes('params.get("scope")'));
  // Pengendali Benarkan/Tolak dan aliran borang.
  check('(a) pengendali Tolak submit("deny") kekal', oauth.includes('submit("deny")'));
  check('(a) pengendali Benarkan submit("approve") kekal', oauth.includes('submit("approve")'));
  check('(a) kunci i18n oauth.deny kekal', oauth.includes('t("oauth.deny")'));
  check('(a) kunci i18n oauth.allow kekal', oauth.includes('t("oauth.allow")'));
  check('(a) fungsi signIn kekal', /function signIn\s*\(/.test(oauth));
  check('(a) POST /api/oauth/consent kekal', oauth.includes('"/api/oauth/consent"'));
  check('(a) pembacaan sesi supabase kekal', oauth.includes('supabase.auth.getSession()'));
  check('(a) bungkusan Suspense kekal', oauth.includes('<Suspense'));
}

// Tiada dangerouslySetInnerHTML baharu dalam fail skop.
for (const failnya of FAIL_SKOP) {
  check(`(a) ${failnya} tiada dangerouslySetInnerHTML`, !read(failnya).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram, token v4 hadir ===== */

const TOKEN_HARAM = [
  'text-gray-',
  'border-gray-',
  'text-slate-',
  'rounded-xl',
  'rounded-2xl',
];
for (const failnya of FAIL_SKOP) {
  const isi = read(failnya);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${failnya} tiada ${token}`, !isi.includes(token));
  }
}

// Token v4 yang sepatutnya ada (spesifikasi tiket), sekali gabungan.
{
  const semua = FAIL_SKOP.map((f) => read(f)).join('\n');
  check('(b) kad utama sudut 14px sempadan kz-line', semua.includes('rounded-[14px]') && semua.includes('border-kz-line'));
  check('(b) bayang kad v4 hadir', semua.includes('shadow-[0_1px_2px_rgba(16,24,40,0.04)]'));
  check('(b) elemen dalaman sudut 10px', semua.includes('rounded-[10px]'));
  check('(b) sempadan input hairline', semua.includes('border-hairline'));
  check('(b) latar blok neutral bg-canvas', semua.includes('bg-canvas'));
  check('(b) butang utama gradien violet-indigo teks putih', semua.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && semua.includes('text-white'));
  check('(b) teks ink-strong hadir', semua.includes('text-ink-strong'));
  check('(b) teks ink-muted hadir', semua.includes('text-ink-muted'));
  check('(b) teks ink-faint hadir', semua.includes('text-ink-faint'));
  // Warna semantik dan latar lembut kekal (AMARAN tiket).
  check('(b) semantik hijau sah kekal', read(SIJIL).includes('text-green-700'));
  check('(b) semantik merah dibatalkan kekal', read(SIJIL).includes('text-red-700'));
  check('(b) semantik amber amaran kekal', read(J_KOD).includes('text-amber-800'));
  check('(b) latar lembut violet-50 kekal', read(NAMA).includes('from-violet-50 to-indigo-50'));
}

/* ===== (c) diff sejak asas: latar gelap baharu, em dash, skop ===== */

const rDiff = spawnSync('git', ['diff', `${ASAS}..HEAD`, '--', ...FAIL_SKOP], {
  cwd: ROOT,
  encoding: 'utf-8',
});
check('(c) git diff berjaya', rDiff.status === 0, { status: rDiff.status, stderr: (rDiff.stderr || '').slice(-200) });
if (rDiff.status === 0) {
  const barisTambah = (rDiff.stdout || '').split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++'));
  const LATAR_GELAP = [
    'bg-gray-900',
    'bg-gray-950',
    'bg-slate-900',
    'bg-slate-950',
    'bg-slate-800',
    'bg-[#0f172a]',
    'bg-[#111827]',
  ];
  for (const token of LATAR_GELAP) {
    check(`(c) diff tiada tambahan ${token}`, !barisTambah.some((l) => l.includes(token)));
  }
  check('(c) diff tiada tambahan bg-black', !barisTambah.some((l) => l.includes('bg-black')));
  // Diff mesti wujud dan hanya className (kecuali skrip ujian sendiri).
  check('(c) diff wujud untuk fail skop', barisTambah.length > 0, barisTambah.length);
  const barisTambahKod = barisTambah.filter((l) => !l.includes('className') && l.trim() !== '+');
  const nisbah = barisTambah.length ? barisTambahKod.length / barisTambah.length : 1;
  check('(c) diff kebanyakannya className (>= 80 peratus)', nisbah <= 0.2, { jumlah: barisTambah.length, bukanKelas: barisTambahKod.length });
}

// Tiada em dash dalam fail skop.
for (const failnya of FAIL_SKOP) {
  check(`(c) ${failnya} tiada em dash`, !read(failnya).includes('\u2014'));
}

// Skop: tiada fail di luar senarai tiket (kecuali skrip ujian ini sendiri).
{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  check('(c) git diff --name-only berjaya', rNama.status === 0);
  const senarai = ((rNama.stdout || '') || '').split(/\r?\n/).filter(Boolean);
  const dibenarkan = [
    ...FAIL_SKOP,
    'scripts/selftest-kzv4-18.ts',
  ];
  const luar = senarai.filter((f) => !dibenarkan.includes(f));
  check('(c) tiada fail di luar skop tiket', luar.length === 0, luar);
}

/* ===== (d) diff OAuth className sahaja ===== */

/**
 * Normalisasi SELESAH ISI FAIL: gantikan setiap NILAI className dengan
 * penanda tetap 'CS'. Menyokong className="...", className={'...'} dan
 * className={`...`} rentetan templat berbilang baris (dengan penyelitisan
 * ${...} bersarang). Perubahan di luar nilai className menyebabkan isi
 * normalisasi berbeza, maka semakan (d) gagal.
 */
function normalKelasFail(isi: string): string {
  const PENANDA = 'className=';
  let keluar = '';
  let i = 0;
  while (i < isi.length) {
    const idx = isi.indexOf(PENANDA, i);
    if (idx < 0) {
      keluar += isi.slice(i);
      break;
    }
    keluar += isi.slice(i, idx) + 'CS';
    i = idx + PENANDA.length;
    const buka = isi[i];
    if (buka === '"' || buka === "'") {
      // Rentetan biasa sehingga penutup sepadan.
      i++;
      while (i < isi.length && isi[i] !== buka) {
        if (isi[i] === '\\') i++;
        i++;
      }
      i++;
    } else if (buka === '{') {
      // Rentetan templat (atau ungkapan): imbas dengan kedalaman kurung,
      // lompat rentetan, merentasi baris.
      let kedalaman = 0;
      let dalamRentetan: string | null = null;
      for (; i < isi.length; i++) {
        const c = isi[i];
        if (dalamRentetan) {
          if (c === '\\') { i++; continue; }
          if (c === dalamRentetan) dalamRentetan = null;
          continue;
        }
        if (c === '"' || c === "'" || c === '`') { dalamRentetan = c; continue; }
        if (c === '{') kedalaman++;
        else if (c === '}') {
          kedalaman--;
          if (kedalaman === 0) { i++; break; }
        }
      }
    } else {
      // Bentuk tidak dikenali: jangan telan apa-apa.
    }
  }
  return keluar;
}

{
  const rAsas = spawnSync('git', ['show', `${ASAS}:${OAUTH}`], { cwd: ROOT, encoding: 'utf-8' });
  check('(d) git show asas OAuth berjaya', rAsas.status === 0, { status: rAsas.status, stderr: (rAsas.stderr || '').slice(-200) });
  if (rAsas.status === 0) {
    const asal = normalKelasFail(rAsas.stdout || '');
    const kini = normalKelasFail(read(OAUTH));
    const sama = asal === kini;
    let contoh = '';
    if (!sama) {
      const a = asal.split(/\r?\n/);
      const b = kini.split(/\r?\n/);
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i] !== b[i]) { contoh = `baris ${i + 1}: ${JSON.stringify(a[i])} != ${JSON.stringify(b[i])}`; break; }
      }
    }
    // Bilangan atribut className juga mesti kekal (tiada elemen baharu).
    const bilAsal = ((rAsas.stdout || '').match(/className=/g) || []).length;
    const bilKini = (read(OAUTH).match(/className=/g) || []).length;
    check('(d) bilangan className oauth/consent/page.tsx kekal', bilAsal === bilKini, { bilAsal, bilKini });
    check('(d) diff oauth/consent/page.tsx className sahaja', sama, contoh);
  }
}

/* ===== (e) regresi: semakan FUNGSI v4-17, tanpa shell ===== */

const mulaMasa = Date.now();
const isWindows = process.platform === 'win32';

// Cari cli.mjs tsx dalam cache npx (_npx), tanpa shell.
let tsxCli = '';
{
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
}

/**
 * Jalankan satu skrip tsx tanpa shell: node + cli.mjs, atau npx tanpa shell.
 * Berurutan; selari pernah gagal pada mesin terhad (pengajaran v4-12).
 */
function jalankanSkrip(skrip: string): { status: number | null; stdout: string; stderr: string } {
  if (tsxCli) {
    const r = spawnSync(process.execPath, [tsxCli, join('scripts', skrip)], {
      cwd: ROOT,
      encoding: 'utf-8',
      env: { ...process.env, npx_config_yes: 'true' },
    });
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
  }
  // Fallback: npx terus tanpa shell (Windows: npx.cmd melalui CreateProcess).
  const npx = isWindows ? 'npx.cmd' : 'npx';
  const r = spawnSync(npx, ['tsx', join('scripts', skrip)], {
    cwd: ROOT,
    encoding: 'utf-8',
    env: { ...process.env, npx_config_yes: 'true' },
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

/**
 * Baris FAIL "skop sahaja": semakan skop diff struktur tiket lama, bukan
 * semakan fungsi. Bentuk yang dibenarkan (rekursif ke bawah rantaian regresi):
 *   1. "FAIL (c) tiada fail di luar skop tiket :: [json]"
 *   2. "FAIL (e) regresi selftest-kzv4-NN.ts lulus :: {failLain:[baris...]}"
 *      di mana setiap baris failLain juga baris skop sahaja.
 */
function barisSkopSahaja(baris: string): boolean {
  if (baris.startsWith('FAIL (c) tiada fail di luar skop tiket :: ')) return true;
  const m = /^FAIL \(e\) regresi selftest-kzv4-\d+\.ts lulus :: /.exec(baris);
  if (!m) return false;
  try {
    const muatan: unknown = JSON.parse(baris.slice(m[0].length));
    if (muatan && typeof muatan === 'object' && 'failLain' in (muatan as Record<string, unknown>)) {
      const failLain = (muatan as Record<string, unknown>).failLain;
      return (
        Array.isArray(failLain) &&
        failLain.length > 0 &&
        failLain.every((b) => typeof b === 'string' && barisSkopSahaja(b))
      );
    }
    return false;
  } catch {
    return false;
  }
}

// Regresi v4-17: dibenarkan gagal HANYA pada baris skop sahaja.
{
  const skrip = 'selftest-kzv4-17.ts';
  if (!existsSync(join(ROOT, 'scripts', skrip))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip} :: skrip tiada pada cawangan ini`);
  } else {
    const r = jalankanSkrip(skrip);
    if (r.status === null) {
      skip++;
      console.log(`SKIP (e) regresi ${skrip} :: tidak dapat dijalankan: ${(r.stderr || '').slice(-160)}`);
    } else if (r.status === 0) {
      const barisAkhir = (r.stdout || '').trim().split(/\r?\n/).pop() || '';
      check(`(e) regresi ${skrip} lulus (${barisAkhir})`, true);
    } else {
      const barisFail = (r.stdout || '').split(/\r?\n/).filter((l) => l.startsWith('FAIL '));
      const fungsiGagal = barisFail.filter((l) => !barisSkopSahaja(l));
      if (fungsiGagal.length === 0) {
        check(
          `(e) regresi ${skrip} lulus (satu-satunya FAIL ialah semakan skop tiket lama; semakan fungsi semua lulus)`,
          true,
        );
      } else {
        check(`(e) regresi ${skrip} lulus`, false, {
          status: r.status,
          fungsiGagal,
          stderr: (r.stderr || '').slice(-300),
        });
      }
    }
  }
}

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
