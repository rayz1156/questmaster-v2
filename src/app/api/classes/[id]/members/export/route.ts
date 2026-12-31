import { NextRequest, NextResponse } from 'next/server';
import { requireUser, getServiceSupabase } from '@/lib/supabase-route';
import { semakPendidikKelas } from '@/lib/peer-server';
import { dalamHad } from '@/lib/hadKadar';
import { binaCsvPeserta, slugFail, type BarisPeserta } from '@/lib/csvPeserta';
import { kiraKedudukan } from '@/lib/markahPeserta';
import { ralatJson } from '@/lib/i18n/ralatApi';
import { bacaSemua, pecahId } from '@/lib/kelompokId';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

/**
 * GET /api/classes/[id]/members/export (V2-010)
 *
 * CSV peserta kelas untuk pendidik: ahli qm_class_members dengan nama dan
 * emel melalui RPC qm_user_directory dipanggil dengan klien Bearer pemanggil
 * (0045 memulangkan emel kepada educator kelas/pentadbir sahaja; jangan
 * guna service role untuk memintas semakan itu), ditambah jemputan tertunda
 * daripada qm_class_invites sebagai baris Invited.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;
  const { supa, user } = auth;

  // Kelas tidak wujud: 404 generik, sama corak dengan requireClassMember.
  const { data: klass } = await supa
    .from('qm_classes')
    .select('id, name, owner_id')
    .eq('id', params.id)
    .maybeSingle();
  if (!klass) {
    return ralatJson('Not found', 404);
  }

  // Pemanggil MESTI pemilik kelas, educator kelas (jemputan diterima) atau
  // pentadbir. semakPendidikKelas sudah merangkumi admin tidak digantung.
  const isOwner = klass.owner_id === user!.id;
  const ok = isOwner || (await semakPendidikKelas(supa, params.id, user!.id));
  if (!ok) {
    return ralatJson('Forbidden', 403);
  }

  // Had kadar 10 permintaan seminit bagi setiap pengguna.
  if (!dalamHad(`members-export:${user!.id}`, 10)) {
    return ralatJson('Too many requests. Please try again in a minute.', 429);
  }

  // Ahli kelas: klien Bearer, jadi RLS menyekat seperti semakan sedia ada.
  const { data: members, error: membersErr } = await bacaSemua<{ user_id: string; joined_at: string | null }>((dari, hingga) => supa
    .from('qm_class_members')
    .select('user_id, joined_at')
    .eq('class_id', params.id)
    .order('joined_at')
    .order('user_id')
    .range(dari, hingga));
  if (membersErr) {
    return ralatJson(membersErr.message, 500);
  }

  // V2-013: markah terkumpul daripada view qm_class_individual_scores,
  // dibaca dengan klien Bearer PEMANGGAL (bukan service role) supaya
  // penapis kebenaran migrasi 0050 terpakai: bukan pemilik, educator
  // diterima atau admin akan mendapat sifar baris dan CSV tanpa markah,
  // bukan markah semua kelas. Susunan baris dikekalkan oleh binaCsvPeserta.
  const { data: markah, error: markahErr } = await bacaSemua((dari, hingga) => supa
    .from('qm_class_individual_scores')
    .select('user_id, task_score, live_score, adjustment_score, total_score')
    .eq('class_id', params.id)
    .order('user_id')
    .range(dari, hingga));
  if (markahErr) {
    return ralatJson(markahErr.message, 500);
  }
  const senaraiMarkah = (markah || []) as {
    user_id: string;
    task_score: number | null;
    live_score: number | null;
    adjustment_score: number | null;
    total_score: number | null;
  }[];
  const kedudukan = kiraKedudukan(senaraiMarkah.map((b) => Number(b.total_score) || 0));
  const petaMarkah = new Map<string, {
    task: number;
    live: number;
    adj: number;
    jumlah: number;
    kedudukan: number;
  }>();
  senaraiMarkah.forEach((b, i) => {
    petaMarkah.set(b.user_id, {
      task: Number(b.task_score) || 0,
      live: Number(b.live_score) || 0,
      adj: Number(b.adjustment_score) || 0,
      jumlah: Number(b.total_score) || 0,
      kedudukan: kedudukan[i] || 0,
    });
  });

  // Nama dan emel melalui RPC direktori, dengan identiti pemanggil.
  const ids = (members || []).map((m: { user_id: string }) => m.user_id);
  const dirMap = new Map<string, { nama: string | null; emel: string | null }>();
  // Berkelompok: hasil RPC juga tertakluk pada had 1000 baris PostgREST.
  for (const kelompok of pecahId(ids, 500)) {
    const { data: dir, error: dirErr } = await supa.rpc('qm_user_directory', { p_ids: kelompok });
    if (dirErr) {
      return ralatJson(dirErr.message, 500);
    }
    for (const d of dir || []) {
      dirMap.set(String(d.user_id), { nama: d.display_name ?? null, emel: d.email ?? null });
    }
  }

  const baris: BarisPeserta[] = (members || []).map((m: { user_id: string; joined_at: string | null }) => {
    const dir = dirMap.get(m.user_id);
    const mk = petaMarkah.get(m.user_id);
    return {
      nama: dir?.nama ?? null,
      emel: dir?.emel ?? null,
      status: 'Active' as const,
      joinedAt: m.joined_at,
      aktiviti: mk?.task ?? 0,
      kuizLangsung: mk?.live ?? 0,
      pelarasan: mk?.adj ?? 0,
      jumlah: mk?.jumlah ?? 0,
      kedudukan: mk?.kedudukan ?? 0,
    };
  });

  // Jemputan tertunda: ada emel, belum diterima, belum tamat. RLS
  // p_ci_owner/p_ci_educator membenarkan pemilik dan ko-pendidik yang
  // sudah terima jemputan membaca; tiada pengecualian diperlukan.
  const { data: invites, error: invitesErr } = await supa
    .from('qm_class_invites')
    .select('email')
    .eq('class_id', params.id)
    .is('accepted_at', null)
    .not('email', 'is', null)
    // PostgREST tidak menilai fungsi SQL dalam penapis; guna cap masa ISO.
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  if (invitesErr) {
    return ralatJson(invitesErr.message, 500);
  }
  for (const iv of invites || []) {
    baris.push({
      nama: null,
      emel: String(iv.email),
      status: 'Invited',
      joinedAt: null,
    });
  }

  const csv = binaCsvPeserta(baris);

  // KZ-A: ?format=json untuk connector MCP. JSON sah dengan participant_id,
  // emel dan nama sijil berkesan (nama kelas, nama sijil profil, nama
  // paparan), serta CSV yang sama dalam medan `csv`. Kebenaran sudah
  // disahkan di atas; service role hanya untuk lajur nama sijil profil.
  if (req.nextUrl.searchParams.get('format') === 'json') {
    const svc = getServiceSupabase();
    const namaProfil = new Map<string, { sijil: string | null; paparan: string | null }>();
    const namaKelas = new Map<string, string>();
    if (ids.length > 0) {
      const { data: prof } = await svc
        .from('qm_profiles')
        .select('id, certificate_name, display_name')
        .in('id', ids);
      for (const p of prof || []) {
        namaProfil.set(String(p.id), { sijil: p.certificate_name ?? null, paparan: p.display_name ?? null });
      }
      const { data: kn } = await svc
        .from('qm_class_certificate_names')
        .select('user_id, certificate_name')
        .eq('class_id', params.id);
      for (const n of kn || []) namaKelas.set(String(n.user_id), String(n.certificate_name));
    }
    const ahli = (members || []).map((m: { user_id: string }) => {
      const dir = dirMap.get(m.user_id);
      const mk = petaMarkah.get(m.user_id);
      const pr = namaProfil.get(m.user_id);
      const kelasNama = namaKelas.get(m.user_id) ?? null;
      const paparan = pr?.paparan && pr.paparan.trim() ? pr.paparan.trim() : null;
      return {
        participant_id: m.user_id,
        name: dir?.nama ?? paparan,
        email: dir?.emel ?? null,
        certificate_name: kelasNama ?? pr?.sijil ?? paparan,
        name_confirmed: !!(kelasNama || pr?.sijil),
        task_score: mk?.task ?? 0,
        live_score: mk?.live ?? 0,
        adjustment_score: mk?.adj ?? 0,
        total_score: mk?.jumlah ?? 0,
      };
    });
    return NextResponse.json(
      { members: ahli, csv },
      { headers: { 'cache-control': 'no-store' } },
    );
  }

  // Nama fail: slug ASCII daripada nama kelas, jadi tiada CR/LF atau
  // aksara berisiko boleh menembusi pengepala content-disposition.
  const tarikhFail = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const namaFail = `kuizen-${slugFail(String(klass.name ?? ''))}-students-${tarikhFail.replace(/-/g, '')}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${namaFail}"`,
      'cache-control': 'no-store',
    },
  });
}
