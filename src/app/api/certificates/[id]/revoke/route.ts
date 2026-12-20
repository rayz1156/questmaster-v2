/**
 * POST /api/certificates/[id]/revoke
 *
 * Pembatalan sijil (tiada DELETE). Pendidik kelas, atau pemilik kuiz dan admin untuk sijil kuiz. Badan: {reason}.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase-route';
import { semakPendidikKelas } from '@/lib/peer-server';
import { bacaSijilKuiz } from '@/lib/sijil/aksesKuiz';
import { ralatJson } from '@/lib/i18n/ralatApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;
  const body = await req.json().catch(() => ({}));
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason) {
    return ralatJson('A revocation reason is required.', 400);
  }

  // Baris sijil dibaca melalui klien Bearer supaya RLS peserta tidak bocor.
  const { data: sijilKelas } = await auth.supa
    .from('qm_certificates')
    .select('id, class_id')
    .eq('id', params.id)
    .maybeSingle();
  const cert = sijilKelas ?? (await bacaSijilKuiz(auth.supa, auth.user!.id, [params.id]))[0];
  if (!cert) {
    return ralatJson('Certificate not found.', 404);
  }

  if (sijilKelas && !(await semakPendidikKelas(auth.supa, sijilKelas.class_id, auth.user!.id))) {
    return ralatJson('Forbidden', 403);
  }

  const { error } = await auth.supa.rpc('qm_revoke_certificate', {
    p_id: cert.id,
    p_reason: reason,
  });
  if (error) {
    return ralatJson(error.message, 400);
  }
  return NextResponse.json({ revoked: true });
}
