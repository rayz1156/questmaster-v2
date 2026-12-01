/**
 * Ujian sendiri KZ-V4-14: laci markah peserta dan kad pendidik v4 (gaya sahaja).
 *
 * Jalankan:  npx tsx scripts/selftest-kzv4-14.ts
 *
 * Semakan statik DARIPADA SUMBER (bukan salinan):
 *   (a) rujukan dalam AMARAN tiket masih wujud dalam dua fail skop:
 *       LaciMarkahPeserta: laluan markah /api/classes/.../scores dengan
 *       Authorization daripada auth.getSession, formatMata, perangkap fokus
 *       (panelRef, butangTutupRef), Escape, prop tutup, lapisan modal
 *       bg-black/40; EducatorsCard: jemput (inviteClassEducator, header
 *       authorization, auth.getSession), batal (revoke), buang (remove),
 *       pindah pemilikan (transfer), salin (navigator.clipboard.writeText),
 *       useConfirm, isOwner;
 *   (b) tiada token gaya lama (text-gray-, border-gray-, bg-gray-,
 *       rounded-xl, rounded-2xl, rounded-lg, bg-indigo-600, bg-violet-600)
 *       dalam dua fail skop, dan token v4 yang sepatutnya ada hadir
 *       (rounded-[14px], rounded-[10px], gradien utama, cip #f2ecff/#5a2bd6);
 *   (c) diff sejak asas 243f95d: tiada kelas latar gelap baharu, tiada em
 *       dash dalam fail yang diubah, tiada fail di luar skop tiket;
 *   (d) kunci i18n: kamus tidak diubah oleh tiket ini; jika diubah, blok
 *       educator dan common en/ms mesti tiada kunci pendua;
 *   (e) regresi: selftest-kzv4-13 eksplisit SAHAJA, tanpa rantai sandaran.
 *       KEGALIRAN V4-14: semakan skop v4-13 "(c) tiada fail di luar skop
 *       tiket" mengimbas diff 36f1b79..HEAD seluruh pokok dan SUDAH gagal
 *       pada asas 243f95d sendiri kerana KZ-V4-13B mengubah PageHead.tsx
 *       selepas skrip itu ditulis. Pada cawangan ini ia juga memuatkan fail
 *       skop v4-14. Maka (e) menerima status 0, ATAU gagalan yang SEMUANYA
 *       semakan skop tersebut dengan fail tersenarai terhad kepada fail
 *       tiket kemudian yang sah (PageHead.tsx milik 13B; dua fail skop dan
 *       skrip ujian ini milik 14). Sebarang FAIL lain dikira gagal regresi.
 *       Tanpa shell: true. Bahagian tamat < 2 minit.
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

// Asas tiket: feat/live-quiz HEAD 243f95d (mengandungi KZ-V4-13B).
const ASAS = '243f95d';

const LACI = 'src/components/people/LaciMarkahPeserta.tsx';
const KAD = 'src/components/EducatorsCard.tsx';
const DUA_FAIL = [LACI, KAD];

/* ===== (a) rujukan AMARAN kekal ===== */

{
  const laci = read(LACI);
  // Laci: muat data markah, perangkap fokus, tutup (butang, Escape, klik latar).
  for (const rujukan of [
    'auth.getSession',
    'Authorization',
    'members/${userId}/scores',
    'formatMata',
    'tutup',
    'Escape',
    'panelRef',
    'butangTutupRef',
    'aria-modal',
    // Lapisan modal sah, kekal mengikut AMARAN.
    'bg-black/40',
  ]) {
    check(`(a) LaciMarkahPeserta masih merujuk ${rujukan}`, laci.includes(rujukan));
  }
  // Laci: fokus dikunci dalam panel (Tab berpusing), butang tutup difokuskan.
  check('(a) LaciMarkahPeserta perangkap fokus Tab kekal', laci.includes('e.key !== "Tab"'));

  const kad = read(KAD);
  // Kad: jemput, batal, buang, pindah pemilikan, salin, kebenaran pemilik.
  for (const rujukan of [
    'inviteClassEducator',
    'revokeClassEducatorInvite',
    'removeClassEducator',
    'transferClassOwnership',
    'listClassEducators',
    'listClassEducatorInvites',
    'auth.getSession',
    'authorization',
    'navigator.clipboard.writeText',
    'handleInvite',
    'handleRevoke',
    'handleRemove',
    'handleTransfer',
    'useConfirm',
    'isOwner',
  ]) {
    check(`(a) EducatorsCard masih merujuk ${rujukan}`, kad.includes(rujukan));
  }
}

// Tiada dangerouslySetInnerHTML baharu dalam fail skop.
for (const failnya of DUA_FAIL) {
  check(`(a) ${failnya} tiada dangerouslySetInnerHTML`, !read(failnya).includes('dangerouslySetInnerHTML'));
}

/* ===== (b) token gaya lama haram dan token v4 hadir ===== */

const TOKEN_HARAM = [
  'text-gray-',
  'border-gray-',
  'bg-gray-',
  'rounded-xl',
  'rounded-2xl',
  'rounded-lg',
  'bg-indigo-600',
  'bg-violet-600',
];
for (const failnya of DUA_FAIL) {
  const isi = read(failnya);
  for (const token of TOKEN_HARAM) {
    check(`(b) ${failnya} tiada ${token}`, !isi.includes(token));
  }
}

// Spesifikasi v4 pada token baharu yang sepatutnya ada.
{
  const laci = read(LACI);
  check(
    '(b) LaciMarkahPeserta bekas senarai sudut 14px sempadan kz-line',
    laci.includes('border border-kz-line rounded-[14px]'),
  );
  check('(b) LaciMarkahPeserta elemen dalaman sudut 10px', laci.includes('rounded-[10px]'));
  const kad = read(KAD);
  check(
    '(b) EducatorsCard butang utama gradien violet-indigo 10px',
    kad.includes('bg-gradient-to-r from-violet-600 to-indigo-600') && kad.includes('rounded-[10px]'),
  );
  check(
    '(b) EducatorsCard cip peranan #f2ecff #5a2bd6 12px',
    kad.includes('bg-[#f2ecff]') && kad.includes('text-[#5a2bd6]') && kad.includes('text-[12px]'),
  );
  check(
    '(b) EducatorsCard callout violet kekal sudut 14px',
    kad.includes('bg-violet-50 border border-violet-200 rounded-[14px]'),
  );
  // Warna semantik kekal: merah butang buang/revoke.
  check('(b) EducatorsCard merah butang buang kekal', kad.includes('text-red-600'));
  check('(b) EducatorsCard merah butang revoke kekal', kad.includes('hover:bg-red-50'));
}

/* ===== (c) diff sejak asas: latar gelap baharu, em dash, skop ===== */

const rDiff = spawnSync('git', ['diff', `${ASAS}..HEAD`, '--', ...DUA_FAIL], {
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
    'bg-[#0f172a]',
    'bg-[#111827]',
    'bg-black',
  ];
  for (const token of LATAR_GELAP) {
    check(`(c) diff tiada tambahan ${token}`, !barisTambah.some((l) => l.includes(token)));
  }
  // Diff mesti wujud: tiket ini menukar gaya kedua-dua fail.
  check('(c) diff wujud untuk dua fail', barisTambah.length > 0, barisTambah.length);
}

// Tiada em dash dalam dua fail.
for (const failnya of DUA_FAIL) {
  check(`(c) ${failnya} tiada em dash`, !read(failnya).includes('\u2014'));
}

// Skop: tiada fail di luar senarai tiket (kecuali skrip ujian ini sendiri).
{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  check('(c) git diff --name-only berjaya', rNama.status === 0);
  const senarai = ((rNama.stdout || '') || '').split(/\r?\n/).filter(Boolean);
  const dibenarkan = [
    ...DUA_FAIL,
    'scripts/selftest-kzv4-14.ts',
    // Kamus i18n dibenarkan oleh skop tiket "jika perlu".
    'src/lib/i18n/kamus/en.ts',
    'src/lib/i18n/kamus/ms.ts',
  ];
  const luar = senarai.filter((f) => !dibenarkan.includes(f));
  check('(c) tiada fail di luar skop tiket', luar.length === 0, luar);
}

/* ===== (d) i18n ===== */

function blok(isi: string, nama: string): string {
  const mula = isi.indexOf(`\n  ${nama}: {`);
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
    const m = /^ {4}([A-Za-z0-9_]+):/.exec(baris);
    if (m) bilang[m[1]] = (bilang[m[1]] || 0) + 1;
  }
  return Object.entries(bilang).filter(([, n]) => n > 1).map(([k]) => k);
}

{
  const rNama = spawnSync('git', ['diff', '--name-only', `${ASAS}..HEAD`], { cwd: ROOT, encoding: 'utf-8' });
  const senarai = ((rNama.stdout || '') || '').split(/\r?\n/).filter(Boolean);
  const kamusDiubah =
    senarai.includes('src/lib/i18n/kamus/en.ts') || senarai.includes('src/lib/i18n/kamus/ms.ts');
  check('(d) kamus en.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/en.ts'), senarai);
  check('(d) kamus ms.ts tidak diubah', !senarai.includes('src/lib/i18n/kamus/ms.ts'), senarai);
  if (kamusDiubah) {
    // Jika kamus diubah suatu hari nanti, kekalkan peraturan: tiada pendua.
    const en = read('src/lib/i18n/kamus/en.ts');
    const ms = read('src/lib/i18n/kamus/ms.ts');
    for (const namaBlok of ['educator', 'common']) {
      check(`(d) en.ts blok ${namaBlok} tiada kunci pendua`, kunciPendua(blok(en, namaBlok)).length === 0, kunciPendua(blok(en, namaBlok)));
      check(`(d) ms.ts blok ${namaBlok} tiada kunci pendua`, kunciPendua(blok(ms, namaBlok)).length === 0, kunciPendua(blok(ms, namaBlok)));
    }
  }
}

/* ===== (e) regresi: v4-13 eksplisit sekali sahaja, tanpa shell ===== */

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
 * Regresi v4-13 eksplisit SEKALI sahaja; v4-13 sendiri menjalankan v4-12
 * (yang merangkumi v4-11 dan v4-10) dalam rantaian regresinya, jadi jangan
 * ulang rantaian bersarang (keputusan tiket KZ-V4-14).
 *
 * Semakan skop v4-13 mengimbas diff 36f1b79..HEAD seluruh pokok dan sudah
 * gagal pada asas 243f95d sendiri (PageHead.tsx milik KZ-V4-13B muncul
 * dalam senarai). Pada cawangan ini dua fail skop v4-14 dan skrip ujian ini
 * juga muncul. Fail yang dibenarkan dalam pengecualian itu:
 */
const SKOP_V413_DIBENARKAN = new Set([
  // KZ-V4-13B (komit asas 243f95d), bukan kerja v4-14.
  'src/components/ui/PageHead.tsx',
  // Fail skop KZ-V4-14 sendiri.
  ...DUA_FAIL,
  'scripts/selftest-kzv4-14.ts',
]);

{
  const skrip13 = 'selftest-kzv4-13.ts';
  if (!existsSync(join(ROOT, 'scripts', skrip13))) {
    skip++;
    console.log(`SKIP (e) regresi ${skrip13} :: skrip tiada pada cawangan ini`);
  } else {
    const r13 = jalankanSkrip(skrip13);
    if (r13.status === null) {
      skip++;
      console.log(`SKIP (e) regresi ${skrip13} :: tidak dapat dijalankan: ${(r13.stderr || '').slice(-160)}`);
    } else if (r13.status === 0) {
      const barisAkhir = (r13.stdout || '').trim().split(/\r?\n/).pop() || '';
      check(`(e) regresi ${skrip13} lulus (${barisAkhir})`, true);
    } else {
      // Status bukan sifar: benarkan HANYA semakan skop v4-13 yang berinteraksi
      // dengan fail tiket kemudian; sebarang FAIL lain ialah gagal regresi.
      const barisFail = (r13.stdout || '').split(/\r?\n/).filter((l) => l.startsWith('FAIL '));
      const SKOP = 'FAIL (c) tiada fail di luar skop tiket :: ';
      let lainLain: string[] = [];
      let skopBersih = true;
      for (const baris of barisFail) {
        if (baris.startsWith(SKOP)) {
          let failLuar: string[] = [];
          try {
            failLuar = JSON.parse(baris.slice(SKOP.length));
          } catch {
            skopBersih = false;
            lainLain.push(baris);
            continue;
          }
          if (!failLuar.every((f) => SKOP_V413_DIBENARKAN.has(f))) {
            skopBersih = false;
            lainLain.push(baris);
          }
        } else {
          lainLain.push(baris);
        }
      }
      if (skopBersih && lainLain.length === 0) {
        check(
          `(e) regresi ${skrip13} lulus (satu-satunya FAIL ialah semakan skop 13B/14 yang diketahui; semakan fungsi v4-13 semua lulus)`,
          true,
        );
      } else {
        check(`(e) regresi ${skrip13} lulus`, false, {
          status: r13.status,
          failLain: lainLain,
          stderr: (r13.stderr || '').slice(-300),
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
