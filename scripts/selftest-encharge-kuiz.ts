// Peserta kuiz terbuka ke Encharge. Jalankan: npx tsx scripts/selftest-encharge-kuiz.ts
import { rancangKelas, hantarKelas } from "../src/lib/enchargeSync";
import type { SupabaseClient } from "@supabase/supabase-js";

let gagal = 0;
const semak = (n: string, ok: boolean, info: unknown = "") => { if (!ok) gagal++; console.log(`${ok ? "PASS" : "FAIL"} ${n}`, ok ? "" : info); };

const data: Record<string, unknown[]> = {
  qm_class_members: [{ user_id: "u1" }],
  qm_class_educators: [],
  qm_profiles: [{ id: "u1", display_name: "Ahli Satu" }],
  qm_encharge_sync_log: [{ email: "lama@x.my" }],
  qm_certificates: [
    { name_snapshot: "Ali bin Abu", qp: { email: "ALI@x.my" } },
    { name_snapshot: "Ali", qp: { email: "ali@x.my" } },
    { name_snapshot: "Ahli", qp: { email: "ahli@x.my" } },
    { name_snapshot: "Saya", qp: { email: "saya@x.my" } },
    { name_snapshot: "Lama", qp: { email: "lama@x.my" } },
  ],
};
let ditulis: Record<string, unknown>[] = [];
const penapis: string[] = [];
const svc = {
  from: (j: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "in", "gte", "order", "range"]) q[m] = () => q;
    for (const m of ["eq", "is", "not"]) q[m] = (...a: unknown[]) => { if (j === "qm_certificates") penapis.push([m, ...a].join(":")); return q; };
    q.upsert = async (b: Record<string, unknown>[]) => { ditulis = b; return { error: null }; };
    q.then = (r: (v: unknown) => void) => r({ data: data[j] ?? [], error: null });
    return q;
  },
  auth: { admin: { getUserById: async () => ({ data: { user: { email: "ahli@x.my" } }, error: null }) } },
} as unknown as SupabaseClient;
const k = { id: "k", name: "Kelas", ended_at: null, is_archived: false };

async function utama() {
  const biasa = await rancangKelas(svc, "o", k, false);
  semak("lalai: ahli kelas sahaja", biasa.to_send === 1 && biasa.quiz_participants === undefined && penapis.length === 0, biasa);
  const r = await rancangKelas(svc, "o", k, false, undefined, { emelSendiri: "Saya@x.my" });
  semak("pendua, ahli dan pemilik tidak diulang", r.quiz_participants === 2 && r.total_participants === 3, r);
  semak("yang sudah dihantar dilangkau", r.skipped_already_sent === 1 && r.to_send === 2, r);
  semak("nama terkini digunakan", r.hantar.some((p) => p.email === "ali@x.my" && p.nama === "Ali bin Abu" && p.participant_id === null), r.hantar);
  semak("tapisan pemilik kuiz dan sijil aktif", penapis.includes("eq:qp.quiz.owner_id:o") && penapis.includes("is:revoked_at:"), penapis);
  const h = await hantarKelas(svc, { upsertContacts: async (_: string, c: { email: string }[]) => ({ sent: c.length, failed: 0, errors: [], results: c.map((x) => ({ email: x.email, ok: true, status: 200 })) }) } as never, "x", "o", r, "o", "mcp");
  semak("log ditulis, participant_id null bagi tetamu", h.sent === 2 && ditulis.find((b) => b.email === "ali@x.my")?.participant_id === null, ditulis);
  if (gagal) process.exit(1);
}
void utama();
