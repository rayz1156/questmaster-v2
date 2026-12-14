/** KZ-LTI-G2: gam pelayan untuk laluan /api/lti/urus. Keputusan skop ada dalam skopAkses.ts. */
import { getServiceSupabase } from '@/lib/supabase-route';
import { aksesLti, ralatDbLti, ralatLti } from './admin-route';
import {
  binaSkop, kelasSenarai, semakTindakan, topengEmel, uuidSah, dibenarkan,
  type Jenis, type Sasaran, type Skop, type Tindakan,
} from './skopAkses';

type DB = ReturnType<typeof getServiceSupabase>;

async function aksesUrus(req: Request) {
  const akses = await aksesLti(req);
  if (akses.response) return { response: akses.response };
  const { user, supa } = akses;
  const db = getServiceSupabase();
  const [admin, profil, milik, jemputan] = await Promise.all([
    supa.rpc('qm_admin_aktif'),
    db.from('qm_profiles').select('role,approved,suspended').eq('id', user.id).maybeSingle(),
    db.from('qm_classes').select('id,owner_id').eq('owner_id', user.id),
    db.from('qm_class_educators').select('class_id,educator_id,accepted_at').eq('educator_id', user.id),
  ]);
  if (admin.error || profil.error || milik.error || jemputan.error) return { response: ralatLti('failure', 500) };
  const skop = binaSkop(user.id, admin.data === true, profil.data, milik.data, jemputan.data);
  if (!skop) return { response: ralatLti('forbidden', 403) };
  return { userId: user.id, supa, db, skop };
}

async function sasaranDb(db: DB, jenis: Jenis, id: string): Promise<Sasaran | null> {
  const { data, error } = await db.rpc('qm_lti_urus_sasaran', { p_jenis: jenis, p_id: id });
  if (error) throw error;
  return data as Sasaran | null;
}

type Baris = Record<string, unknown> & { emel: string | null; kelas: (string | null)[] };

/** Buang ID kelas daripada respons, topeng e-mel untuk pendidik dan tanda tindakan yang dibenarkan. */
function paparan(jenis: Jenis, skop: Skop, baris: Baris) {
  const { kelas, emel, calon_terhad, ...lain } = baris;
  const sasaran = {
    kelas,
    calon_terhad: calon_terhad as boolean | undefined,
    akaun_pentadbir: lain.peranan === 'admin' || lain.peranan === 'superadmin',
    status: jenis === 'padanan' ? 'menunggu' : jenis,
  };
  const boleh = (t: Tindakan) => dibenarkan(skop, t, sasaran);
  return {
    ...lain,
    emel: skop.pentadbir ? emel : topengEmel(emel),
    ...(jenis === 'pautan' ? { bolehUrus: boleh('nyahpaut') } : {}),
    ...(jenis === 'padanan' ? { bolehLulus: boleh('lulus'), bolehTolak: boleh('tolak') } : {}),
  };
}

export async function senaraiUrus(req: Request, jenis: Jenis) {
  try {
    const akses = await aksesUrus(req);
    if (akses.response) return akses.response;
    const url = new URL(req.url);
    const diminta = url.searchParams.get('class_id');
    if (diminta && !uuidSah(diminta)) return ralatLti('input', 400);
    const kelas = kelasSenarai(akses.skop, diminta);
    if (kelas === 'larang') return ralatLti('forbidden', 403);
    const { data, error } = await akses.db.rpc('qm_lti_urus_senarai', {
      p_jenis: jenis, p_kelas: kelas, p_cari: (url.searchParams.get('cari') ?? '').slice(0, 100),
      p_cari_emel: akses.skop.pentadbir,
    });
    if (error) return ralatDbLti(error);
    return Response.json(
      { pentadbir: akses.skop.pentadbir, baris: (data as Baris[]).map((b) => paparan(jenis, akses.skop, b)) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return ralatLti('failure', 500);
  }
}

/** Keputusan fungsi SQL kepada respons. */
function keputusanSql(hasil: unknown) {
  if (hasil === 'ok') return Response.json({ ok: true });
  if (hasil === 'tiada') return ralatLti('missing', 404);
  if (hasil === 'dilarang') return ralatLti('forbidden', 403);
  return ralatLti(typeof hasil === 'string' ? hasil : 'failure', 409);
}

type Akses = { userId: string; supa: Awaited<ReturnType<typeof aksesLti>>['supa']; db: DB; skop: Skop };

async function jalankan(req: Request, tindakan: Tindakan, id: string, laksana: (a: Akses) => Promise<Response>) {
  try {
    const akses = await aksesUrus(req);
    if (akses.response) return akses.response;
    const status = await semakTindakan(akses.skop, tindakan, id, (j, i) => sasaranDb(akses.db, j, i));
    if (status !== 200) return ralatLti(status === 403 ? 'forbidden' : status === 404 ? 'missing' : 'input', status);
    return await laksana(akses as Akses);
  } catch {
    return ralatLti('failure', 500);
  }
}

export function nyahpautUrus(req: Request, id: string) {
  return jalankan(req, 'nyahpaut', id, async ({ userId, db }) => {
    const { data, error } = await db.rpc('qm_lti_urus_nyahpaut', { p_actor: userId, p_id: id });
    return error ? ralatDbLti(error) : keputusanSql(data);
  });
}

export async function padananUrus(req: Request, id: string) {
  const badan = await req.json().catch(() => null);
  const keputusan: unknown = badan?.keputusan;
  if (keputusan !== 'lulus' && keputusan !== 'tolak') return ralatLti('input', 400);
  return jalankan(req, keputusan, id, async ({ userId, db }) => {
    const { data, error } = await db.rpc('qm_lti_urus_padanan', { p_actor: userId, p_id: id, p_keputusan: keputusan });
    return error ? ralatDbLti(error) : keputusanSql(data);
  });
}

export function hantarSemulaUrus(req: Request, id: string) {
  return jalankan(req, 'hantar_semula', id, async ({ userId, db }) => {
    const { data, error } = await db.rpc('qm_lti_urus_hantar_semula', { p_actor: userId, p_id: id });
    return error ? ralatDbLti(error) : keputusanSql(data);
  });
}

/** PDPA, pentadbir sahaja. { semak: true } hanya menyemak; { padam_akaun: true } turut memadam akaun kosong. */
export async function padamDataUrus(req: Request, id: string) {
  const badan = await req.json().catch(() => null);
  const semak = badan?.semak === true;
  return jalankan(req, 'padam_data', id, async ({ userId, supa, db }) => {
    const { data, error } = await db.rpc('qm_lti_urus_padam_data', { p_actor: userId, p_id: id, p_laksana: !semak });
    if (error) return ralatDbLti(error);
    if (!data) return ralatLti('missing', 404);
    const akaunKosong = data.akaun_kosong === true;
    if (semak) return Response.json({ akaunKosong });
    let akaunDipadam = false;
    if (badan?.padam_akaun === true && akaunKosong) {
      // Fungsi sedia ada: menyemak pentadbir aktif, melindungi superadmin dan menulis audit.
      const { error: ralatPadam } = await supa!.rpc('qm_admin_delete_user', { target: data.user_id });
      akaunDipadam = !ralatPadam;
    }
    return Response.json({ ok: true, akaunKosong, akaunDipadam });
  });
}
