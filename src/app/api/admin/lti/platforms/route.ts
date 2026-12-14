import { NextResponse } from 'next/server';
import { aksesLti, medanPlatform, ralatDbLti, ralatLti } from '@/lib/lti/admin-route';
import { inputPlatform } from '@/lib/lti/admin-input';
import { muatKonfigLti } from '@/lib/lti/konfig';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await aksesLti(req, true);
  if (auth.response) return auth.response;

  const { data, error } = await getServiceSupabase().from('lti_platforms').select(medanPlatform).order('issuer');
  if (error) return ralatDbLti(error);

  let moodle = null;
  try {
    const { loginUrl, launchUrl, deepLinkUrl, jwksUrl } = muatKonfigLti();
    moodle = { loginUrl, launchUrl, deepLinkUrl, jwksUrl };
  } catch {
    // Platform masih boleh diurus ketika URL alat belum dikonfigurasi.
  }
  return NextResponse.json({ platforms: data, moodle });
}

export async function POST(req: Request) {
  const auth = await aksesLti(req, true);
  if (auth.response) return auth.response;

  let platform;
  try {
    platform = inputPlatform(await req.json());
  } catch {
    return ralatLti('input', 400);
  }
  const { data, error } = await getServiceSupabase().rpc('qm_lti_admin_platform', {
    p_actor: auth.user.id, p_id: null, p_data: platform, p_versi: null, p_deployments_semasa: null,
  });
  return error ? ralatDbLti(error) : NextResponse.json({ id: data }, { status: 201 });
}
