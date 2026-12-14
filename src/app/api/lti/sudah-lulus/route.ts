import { normalisasiKodTopik } from '@/lib/kod-topik';
import { aksesLti, ralatLti } from '@/lib/lti/admin-route';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

/** KZ-LTI-G2 (E2 R4): markah sah pengguna yang log masuk, dibaca di pelayan. */
export async function GET(req: Request) {
  const akses = await aksesLti(req);
  if (akses.response) return akses.response;
  // Kod topik daripada URL hanya memilih antara rekod pengguna sendiri.
  const kod = normalisasiKodTopik(new URL(req.url).searchParams.get('topik'));
  if (!kod) return ralatLti('input', 400);
  try {
    const { data, error } = await getServiceSupabase()
      .rpc('qm_lti_pencapaian_sah', { p_user: akses.user.id, p_topic: kod });
    if (error) return ralatLti('failure', 500);
    const markah: unknown = data?.[0]?.markah;
    return Response.json(
      { markah: typeof markah === 'number' ? markah : null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return ralatLti('failure', 500);
  }
}
