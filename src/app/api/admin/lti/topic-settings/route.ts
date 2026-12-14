import { NextResponse } from 'next/server';
import { aksesLti, ralatDbLti, ralatLti } from '@/lib/lti/admin-route';
import { inputTempoh } from '@/lib/lti/admin-input';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await aksesLti(req, true);
  if (auth.response) return auth.response;
  const { data, error } = await auth.supa.rpc('qm_lti_admin_topics');
  return error ? ralatDbLti(error) : NextResponse.json({ topics: data });
}

export async function PUT(req: Request) {
  const auth = await aksesLti(req, true);
  if (auth.response) return auth.response;

  let args;
  try {
    args = inputTempoh(await req.json());
  } catch {
    return ralatLti('input', 400);
  }
  const { error } = await auth.supa.rpc('qm_lti_admin_tempoh', args);
  return error ? ralatDbLti(error) : NextResponse.json({ ok: true });
}
