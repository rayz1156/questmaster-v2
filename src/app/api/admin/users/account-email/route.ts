import { NextRequest, NextResponse } from 'next/server';
import { adalahEmelSintetik } from '@/lib/domainEmelLti';
import { getServiceSupabase, requireUser } from '@/lib/supabase-route';

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;

  const svc = getServiceSupabase();
  const { data: actor } = await svc.from('qm_profiles').select('role, suspended').eq('id', auth.user!.id).maybeSingle();
  if (!actor || actor.suspended || !['admin', 'superadmin'].includes(actor.role)) {
    return NextResponse.json({ error: 'Admin only' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const { userId, action } = body ?? {};
  if (typeof userId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)
    || (action !== 'reset' && action !== 'resend')) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { data, error: lookupError } = await svc.auth.admin.getUserById(userId);
  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: lookupError.status ?? 400 });
  const email = data.user?.email;
  if (!email || adalahEmelSintetik(email)) {
    return NextResponse.json({ error: 'reserved_email' }, { status: 400 });
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
  const { error } = action === 'reset'
    ? await auth.supa.auth.resetPasswordForEmail(email, { redirectTo: new URL('/reset-password', origin).href })
    : await auth.supa.auth.resend({ type: 'signup', email, options: { emailRedirectTo: new URL('/auth/callback', origin).href } });
  return error
    ? NextResponse.json({ error: error.message }, { status: error.status ?? 400 })
    : NextResponse.json({ email });
}
