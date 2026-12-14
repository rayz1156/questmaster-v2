import { NextResponse } from 'next/server';
import { bearerFromReq, requireUser } from '@/lib/supabase-route';

export const medanPlatform = 'id, issuer, client_id, deployment_ids, auth_login_url, auth_token_url, jwks_url, status, dikemas_pada';

export async function aksesLti(req: Request, pentadbir = false) {
  if (!bearerFromReq(req)) return { response: ralatLti('auth', 401) };
  const auth = await requireUser(req);
  if (auth.response || !auth.user) return { response: ralatLti('auth', 401) };
  if (pentadbir) {
    const { data, error } = await auth.supa.rpc('qm_admin_aktif');
    if (error || data !== true) return { response: ralatLti('forbidden', 403) };
  }
  return { user: auth.user, supa: auth.supa };
}

export function ralatLti(code: string, status: number) {
  return NextResponse.json({ code }, { status });
}

export function ralatDbLti(error: { code: string }) {
  switch (error.code) {
    case '42501': return ralatLti('forbidden', 403);
    case '23503':
    case '23514': return ralatLti('input', 400);
    case '23505':
    case '40001': return ralatLti('conflict', 409);
    default: return ralatLti('failure', 500);
  }
}
