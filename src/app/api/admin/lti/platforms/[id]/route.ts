import { NextResponse } from 'next/server';
import { aksesLti, medanPlatform, ralatDbLti, ralatLti } from '@/lib/lti/admin-route';
import { inputPlatform, objek, uuid } from '@/lib/lti/admin-input';
import { getServiceSupabase } from '@/lib/supabase-route';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await aksesLti(req, true);
  if (auth.response) return auth.response;

  let id: string;
  let input: Record<string, unknown>;
  try {
    id = uuid(params.id);
    input = objek(await req.json());
  } catch {
    return ralatLti('input', 400);
  }

  const db = getServiceSupabase();
  const { data: sedia, error: baca } = await db.from('lti_platforms').select(medanPlatform).eq('id', id).maybeSingle();
  if (baca) return ralatDbLti(baca);
  if (!sedia) return ralatLti('missing', 404);
  if (input.dikemas_pada !== undefined && input.dikemas_pada !== sedia.dikemas_pada) return ralatLti('conflict', 409);

  let platform;
  try {
    platform = inputPlatform(input, sedia);
  } catch {
    return ralatLti('input', 400);
  }
  const { error } = await db.rpc('qm_lti_admin_platform', {
    p_actor: auth.user.id, p_id: id, p_data: platform, p_versi: sedia.dikemas_pada, p_deployments_semasa: sedia.deployment_ids,
  });
  return error ? ralatDbLti(error) : NextResponse.json({ id });
}
