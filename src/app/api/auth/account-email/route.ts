import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { adalahEmelSintetik } from '@/lib/domainEmelLti';
import { bearerFromReq, requireUser } from '@/lib/supabase-route';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const action = body?.action;
  if (!email || !['reset', 'resend', 'change'].includes(action)) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (adalahEmelSintetik(email)) {
    return NextResponse.json({ error: 'reserved_email' }, { status: 400 });
  }

  if (action === 'change') {
    const token = bearerFromReq(req);
    if (!token) {
      return NextResponse.json({ error: 'Not authed' }, { status: 401 });
    }
    const auth = await requireUser(req);
    if (auth.response) return auth.response;
    if (adalahEmelSintetik(auth.user?.email)) {
      return NextResponse.json({ error: 'reserved_email' }, { status: 400 });
    }
    // Kekalkan pengesahan pertukaran emel GoTrue dengan token pengguna.
    // Klien pelayan tiada sesi tempatan untuk auth.updateUser().
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '')}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email }),
    });
    if (response.ok) return NextResponse.json({ ok: true });
    const error = await response.json().catch(() => null);
    return NextResponse.json({ error: error?.message || error?.msg || 'Email change failed' }, { status: response.status });
  }

  const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const origin = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
  const { error } = action === 'reset'
    ? await supa.auth.resetPasswordForEmail(email, { redirectTo: new URL('/reset-password', origin).href })
    : await supa.auth.resend({ type: 'signup', email, options: { emailRedirectTo: new URL('/auth/callback', origin).href } });
  return error
    ? NextResponse.json({ error: error.message }, { status: error.status ?? 400 })
    : NextResponse.json({ ok: true });
}
