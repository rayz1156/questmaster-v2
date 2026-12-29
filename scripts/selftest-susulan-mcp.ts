/**
 * Ujian sendiri: ujian susulan melalui MCP, tanpa pangkalan data.
 * Jalankan:  npx tsx scripts/selftest-susulan-mcp.ts
 */
import { readFileSync } from 'node:fs';
import { kunciSusulan, ringkasSusulan, type PelanUkur, type RekodPeserta } from '../src/lib/kajian-solo';
import { muatRekodPeserta, ujianBerkesan } from '../src/lib/kajian-solo-api';
import { TOOLS_KAJIAN, gabungPelan } from '../src/lib/mcp/kajian-tools';
import type { McpSession } from '../src/lib/mcp/session';

let pass = 0;
let fail = 0;
function check(nama: string, ok: boolean, lain?: unknown) {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${nama}${ok ? '' : ' :: ' + JSON.stringify(lain)}`);
}

const HARI = 86_400_000;
const KINI = Date.parse('2027-04-01T00:00:00Z');
const pelan: PelanUkur = { module1_start_at: null, course_end_at: null, day_length_sec: 86400 };
const sertai = (hari: number, lebih: Partial<RekodPeserta> = {}): RekodPeserta =>
  ({ t1Selesai: null, t2Selesai: null, t3Selesai: null, sertai: KINI - hari * HARI, ...lebih });

/** Klien palsu: rantaian penapis, data ikut jadual. */
function klien(jadual: Record<string, unknown[]>, saizIn: number[] = []) {
  const buat = (nama: string) => {
    const tapis: ((r: any) => boolean)[] = [];
    const hasil = () => (jadual[nama] ?? []).filter((r) => tapis.every((f) => f(r)));
    const q: any = {
      select: () => q,
      eq: (k: string, v: unknown) => (tapis.push((r) => r[k] === undefined || r[k] === v), q),
      in: (k: string, v: string[]) => (saizIn.push(v.length), tapis.push((r) => v.includes(r[k])), q),
      maybeSingle: async () => ({ data: hasil()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: hasil(), error: null }).then(ok),
    };
    return q;
  };
  return { from: buat } as any;
}

async function utama() {
  /* 1. Pratonton jadual */
  const orang = [
    { userId: 'baru', rekod: sertai(10) },
    { userId: 'tiba', rekod: sertai(85) },
    { userId: 'lepas', rekod: sertai(200) },
    { userId: 'siap', rekod: sertai(90, { t3Selesai: KINI - HARI }) },
  ];
  const r = ringkasSusulan(pelan, orang, new Set(), KINI);
  check('jadual: hanya peserta hari 80 hingga 110 menerima serta-merta', r.dueNow === 1, r);
  check('jadual: dua peserta ada e-mel akan datang', r.scheduled === 2, r);
  check('jadual: e-mel terawal ialah hari ke-87 peserta kedua', r.nextAt === KINI + 2 * HARI, r);
  check('jadual: peserta melepasi hari 110 dikira terlepas', r.missedT3 === 1, r);
  const r2 = ringkasSusulan(pelan, orang, new Set([kunciSusulan('tiba', 'T3', 0)]), KINI);
  check('jadual: e-mel yang sudah direkodkan tidak dikira lagi', r2.dueNow === 0, r2);

  /* 2. Kuiz biasa dengan pelan */
  const kuiz = { id: 'q', class_id: 'c', test_mode: false, measure_point: null };
  const barisPelan = { quiz_id: 'q', class_id: 'c', ...pelan, emails_enabled: true };
  const lama = new Date(Date.now() - 85 * HARI).toISOString();
  const ada = klien({ qm_solo_measure_plans: [barisPelan], qm_solo_runs: [], qm_class_members: [{ user_id: 'u', joined_at: lama }] });
  const awal = klien({ qm_solo_measure_plans: [barisPelan], qm_solo_runs: [], qm_class_members: [{ user_id: 'u', joined_at: new Date().toISOString() }] });
  const tiada = klien({});
  const biasa = await ujianBerkesan(ada, kuiz, 'u', null);
  check('kuiz biasa tanpa titik kekal larian biasa', !biasa.ujian, biasa);
  const t3 = await ujianBerkesan(ada, kuiz, 'u', 'T3');
  check('pautan e-mel membuka Susulan pada hari ke-85', t3.ujian && t3.titik === 'T3', t3);
  const terlaluAwal = await ujianBerkesan(awal, kuiz, 'u', 'T3');
  check('pautan sebelum hari ke-80 belum dibuka, bukan larian biasa', terlaluAwal.ujian && terlaluAwal.titik === null, terlaluAwal);
  const tanpaPelan = await ujianBerkesan(tiada, kuiz, 'u', 'T3');
  check('tanpa pelan, titik pada URL diabaikan', !tanpaPelan.ujian, tanpaPelan);
  const mod = await ujianBerkesan(ada, { ...kuiz, test_mode: true, measure_point: 'T1' }, 'u', null);
  check('mod penyelidikan masih memakai titik yang dibuka', mod.ujian && mod.titik === 'T1', mod);

  /* 3. Kelas besar: tiada penapis .in() melebihi 40 id */
  const saiz: number[] = [];
  const ramai = Array.from({ length: 205 }, (_, i) => `u${i}`);
  const peta = await muatRekodPeserta(klien({ qm_solo_runs: [], qm_class_members: ramai.map((u) => ({ user_id: u, joined_at: lama })) }, saiz), 'q', 'c', ramai);
  check('kelas 205 peserta: kelompok paling besar 40', Math.max(...saiz) === 40, saiz);
  check('kelas 205 peserta: semua rekod dimuat', Array.from(peta.values()).every((x) => x.sertai !== null));

  /* 4. Alat MCP dengan fetch palsu */
  const panggilan: { url: string; method: string; body: any }[] = [];
  let balas: (url: string, method: string, body: any) => { status: number; json: unknown } = () => ({ status: 200, json: {} });
  globalThis.fetch = (async (url: any, init: any = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    panggilan.push({ url: String(url), method: init.method, body });
    const b = balas(String(url), init.method, body);
    return new Response(JSON.stringify(b.json), { status: b.status });
  }) as typeof fetch;
  const s = { accessToken: 't' } as unknown as McpSession;
  const alat = (n: string) => TOOLS_KAJIAN.find((x) => x.name === n)!;

  balas = (_u, m) => m === 'PUT'
    ? { status: 409, json: { error: 'x', code: 'CONFIRM_REQUIRED', schedule: { dueNow: 12 }, otherActiveQuizzes: [] } }
    : { status: 200, json: { plan: null, classLinked: true } };
  const p1: any = await alat('set_followup_test').handler({ quiz_id: 'q' }, s);
  check('hidupkan: e-mel serta-merta meminta pengesahan', p1.needs_confirmation === true && p1.schedule.dueNow === 12, p1);
  check('hidupkan: confirm tidak dihantar tanpa persetujuan', panggilan.at(-1)!.body.confirm === false);
  const sebelum = panggilan.length;
  const p2: any = await alat('set_research_mode').handler({ quiz_id: 'q', enabled: true }, s);
  check('mod penyelidikan berhenti sebelum mengubah kuiz', p2.needs_confirmation && !panggilan.slice(sebelum).some((c) => c.method === 'POST'), p2);

  balas = (_u, m, b) => m === 'PUT' ? { status: 200, json: { ok: true, plan: b, schedule: null } } : { status: 200, json: { plan: { ...barisPelan, course_end_at: '2027-01-01T00:00:00Z' }, classLinked: true } };
  const p3: any = await alat('set_followup_test').handler({ quiz_id: 'q', enabled: false }, s);
  check('matikan: suis e-mel mati, tarikh kursus kekal', p3.active === false && p3.plan.emails_enabled === false && p3.plan.course_end_at === '2027-01-01T00:00:00Z', p3);
  await alat('set_followup_test').handler({ quiz_id: 'q', confirm: true }, s);
  check('hidupkan semula dengan confirm', panggilan.at(-1)!.body.emails_enabled === true && panggilan.at(-1)!.body.confirm === true);
  balas = () => ({ status: 409, json: { error: 'Share this quiz with a class' } });
  const ralat = await alat('set_followup_test').handler({ quiz_id: 'q' }, s).then(() => '', (e: Error) => e.message);
  check('ralat lain tetap dibawa naik', /class/.test(ralat), ralat);
  check('pelan baharu: e-mel hidup secara lalai', gabungPelan(null, {}).emails_enabled === true);

  /* 5. Antara muka tidak lagi menawarkan pilihan */
  const panel = readFileSync('src/components/solo/PanelCabaranSolo.tsx', 'utf8');
  check('panel: tiada suis mod atau titik', !/measurePoint|simpanUjian|PanelKajianSolo|type="checkbox"/.test(panel));

  console.log(`\nLULUS: ${pass}  GAGAL: ${fail}`);
  if (fail > 0) process.exitCode = 1;
}
void utama();
