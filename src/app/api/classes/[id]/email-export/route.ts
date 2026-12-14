import { NextRequest, NextResponse } from "next/server";
import { requireUser, getServiceSupabase } from "@/lib/supabase-route";
import { decrypt } from "@/lib/mcp/crypto";
import { PROVIDERS, classTags, splitName, EmailProviderContact } from "@/lib/email-providers";
import { pelanBerbayar } from "@/lib/pelan";
import { ralatJson } from '@/lib/i18n/ralatApi';
import { emelSudahDihantar } from "@/lib/enchargeSync";
import { adaEmelBolehHantar } from "@/lib/emelSintetik";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Had mengikut spesifikasi KZ-005.
const HAD_PESERTA = 1000;
const HAD_KADAR_MS = 60_000;

type Kelas = { id: string; name: string; owner_id: string };

/**
 * Kumpul e-mel sekumpulan id pengguna dari auth.users melalui admin.
 * auth.users tidak terdedah melalui PostgREST, jadi satu-satunya laluan
 * ialah listUsers dengan penomboran. Had 10 halaman x 1000 = 10,000
 * pengguna; cukup untuk mana-mana kelas di bawah had 1000 peserta.
 */
async function kumpulEmel(
  svc: ReturnType<typeof getServiceSupabase>,
  ids: string[],
): Promise<Map<string, string>> {
  // Ambil hanya pengguna yang diperlukan (getUserById), keserentakan 8,
  // supaya data pengguna lain tidak dimuatkan ke dalam memori.
  const map = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 8) {
    const kump = ids.slice(i, i + 8);
    const hasil = await Promise.all(
      kump.map((id) => svc.auth.admin.getUserById(id).catch(() => null)),
    );
    hasil.forEach((r, j) => {
      const e = r && !r.error ? r.data?.user?.email : null;
      if (adaEmelBolehHantar(e)) map.set(kump[j], e);
    });
  }
  return map;
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;
  // requireUser hanya memulangkan user null bersama response ralat di atas.
  const user = auth.user!;

  const body = await req.json().catch(() => null);
  const consent = body?.consent === true;
  const dryRun = body?.dryRun === true;

  // --- Kelas dan kebenaran: pemilik ATAU pendidik bersama yang diterima ---
  // Baca kelas melalui service role: pendidik bersama yang bukan ahli
  // qm_class_members tidak nampak baris ini melalui RLS. Kebenaran disemak
  // secara eksplisit di bawah.
  const svcKelas = getServiceSupabase();
  const { data: klass } = (await svcKelas
    .from("qm_classes")
    .select("id, name, owner_id")
    .eq("id", params.id)
    .maybeSingle()) as { data: Kelas | null };
  if (!klass) {
    return ralatJson("Not found", 404);
  }
  const dibenarkan = klass.owner_id === user.id;
  if (!dibenarkan) {
    // Pendidik bersama: qm_class_educators dengan accepted_at tidak null.
    // JANGAN semak qm_class_members: itu jadual peserta.
    const { data: ce } = await svcKelas
      .from("qm_class_educators")
      .select("educator_id")
      .eq("class_id", params.id)
      .eq("educator_id", user.id)
      .not("accepted_at", "is", null)
      .maybeSingle();
    if (!ce) {
      return ralatJson("Forbidden", 403);
    }
  }

  // --- Semakan pelan berbayar (V2-008) ---
  // Pentadbir sentiasa dibenarkan. Pengguna lain melalui pelan berkesan
  // qm_effective_plan (0040): admin => pro, tamat tempoh => free, selain itu
  // plan tersimpan. Benar untuk pro, institution dan unlimited.
  const { data: profil } = (await auth.supa
    .from("qm_profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle()) as { data: { role?: string } | null };
  const pentadbir = profil?.role === "admin" || profil?.role === "superadmin";
  let berkesan: string | null = null;
  if (!pentadbir) {
    const { data: rpcPlan, error: rpcErr } = await auth.supa.rpc("qm_effective_plan", { p_user: user.id });
    berkesan = !rpcErr && typeof rpcPlan === "string" ? rpcPlan : null;
  }
  const pro = pentadbir || pelanBerbayar(berkesan);
  if (!pro) {
    return ralatJson("Email integration is available on the Pro plan.", 403, { code: "QM_PRO_ONLY" });
  }

  // --- Integrasi pemanggil (service role; jadual tanpa polisi authenticated) ---
  const svc = getServiceSupabase();
  const { data: integ } = await svc
    .from("qm_email_integrations")
    .select("provider, secret_enc")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!integ) {
    return ralatJson("Connect Encharge in your profile first.", 400, { code: "QM_NO_INTEGRATION" });
  }

  // --- Peserta: ahli kelas yang BUKAN pendidik kelas ---
  const [{ data: ahli }, { data: pendidikRows }] = await Promise.all([
    svc.from("qm_class_members").select("user_id").eq("class_id", params.id),
    svc.from("qm_class_educators").select("educator_id").eq("class_id", params.id),
  ]);
  const setPendidik = new Set((pendidikRows || []).map((e: { educator_id: string }) => e.educator_id));
  const pesertaIds = (ahli || [])
    .map((m: { user_id: string }) => m.user_id)
    .filter((uid: string) => !setPendidik.has(uid));
  const total = pesertaIds.length;

  // --- Nama dari qm_profiles.display_name, e-mel dari auth.users ---
  const [{ data: profils }, emelMap] = await Promise.all([
    pesertaIds.length > 0
      ? svc.from("qm_profiles").select("id, display_name").in("id", pesertaIds)
      : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
    kumpulEmel(svc, pesertaIds),
  ]);
  const namaMap = new Map(
    (profils || []).map((p: { id: string; display_name: string }) => [p.id, p.display_name || ""]),
  );

  const tags = classTags(klass.name);
  const tanpaEmel = pesertaIds.filter((uid) => !emelMap.get(uid));

  // --- Mod dryRun: kiraan sahaja, tiada panggilan penyedia ---
  if (dryRun) {
    return NextResponse.json({
      total,
      withEmail: total - tanpaEmel.length,
      withoutEmail: tanpaEmel.length,
      tags,
      provider: integ.provider,
    });
  }

  // --- Penghantaran sebenar ---
  if (!consent) {
    return ralatJson("Consent is required", 400);
  }
  if (total > HAD_PESERTA) {
    return ralatJson(`Too many students. The limit is ${HAD_PESERTA}.`, 400);
  }

  // Had kadar: satu eksport setiap kelas setiap 60 saat.
  const { data: logTerkini } = await svc
    .from("qm_email_sync_log")
    .select("created_at")
    .eq("class_id", params.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (logTerkini) {
    const terakhir = new Date(logTerkini.created_at).getTime();
    if (Date.now() - terakhir < HAD_KADAR_MS) {
      return ralatJson("This class was sent less than a minute ago. Please wait a moment.", 429);
    }
  }

  // Kenalan untuk penyedia. idKenalan selari dengan contacts (KZ-D log).
  const idKenalan = pesertaIds.filter((uid) => !!emelMap.get(uid));
  const contacts: EmailProviderContact[] = idKenalan
    .map((uid) => {
      const { firstName, lastName } = splitName(namaMap.get(uid) || "");
      return { email: emelMap.get(uid) as string, firstName, lastName, tags };
    });
  const skipped = tanpaEmel.length;

  // Nyahsulit kunci hanya selepas semua semakan lulus.
  let kunci: string;
  try {
    kunci = decrypt(integ.secret_enc);
  } catch {
    return ralatJson("Stored key is invalid. Reconnect Encharge.", 500);
  }

  const penyedia = PROVIDERS[integ.provider];
  if (!penyedia) {
    return ralatJson("Unknown provider", 500);
  }
  const hasil = await penyedia.upsertContacts(kunci, contacts);

  // Log dan setem last_sync_at walaupun sebahagian gagal, supaya had
  // kadar dan paparan "last sync" mencerminkan percubaan sebenar.
  const now = new Date().toISOString();
  await Promise.all([
    svc.from("qm_email_sync_log").insert({
      owner_id: user.id,
      class_id: params.id,
      provider: integ.provider,
      total,
      sent: hasil.sent,
      skipped,
      failed: hasil.failed,
      consent_confirmed: true,
    }),
    svc
      .from("qm_email_integrations")
      .update({ last_sync_at: now, updated_at: now })
      .eq("owner_id", user.id),
  ]);

  // KZ-D: log per peserta supaya connector tidak menghantar semula.
  // Kejayaan sentiasa ditulis; kegagalan tidak menurunkan 'sent' sedia ada.
  if (hasil.results && hasil.results.length === contacts.length) {
    // Bacaan gagal: anggap semua sudah dihantar supaya kegagalan tidak
    // menurunkan baris 'sent' (hanya kejayaan ditulis).
    const setSudah = await emelSudahDihantar(svc, user.id, params.id).catch(
      () => new Set<string>(hasil.results!.map((r) => r.email.trim().toLowerCase())),
    );
    const barisLog = hasil.results
      .map((r, i) => ({
        owner_id: user.id,
        class_id: params.id,
        participant_id: idKenalan[i],
        email: r.email.trim().toLowerCase(),
        tags,
        status: r.ok ? "sent" : "failed",
        encharge_response: { http_status: r.status },
        consent_confirmed_by: user.id,
        source: "ui",
        synced_at: now,
      }))
      .filter((b) => b.status === "sent" || !setSudah.has(b.email));
    for (let i = 0; i < barisLog.length; i += 500) {
      const { error: logErr } = await svc
        .from("qm_encharge_sync_log")
        .upsert(barisLog.slice(i, i + 500), { onConflict: "owner_id,class_id,email" });
      if (logErr) console.error("[encharge] tulis log UI gagal:", logErr.message);
    }
  }

  // Maksimum 5 ralat; mesej penyedia tidak mengandungi e-mel penuh mahupun kunci.
  return NextResponse.json({
    sent: hasil.sent,
    skipped,
    failed: hasil.failed,
    errors: hasil.errors.slice(0, 5),
  });
}
