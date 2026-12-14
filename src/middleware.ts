import { NextRequest, NextResponse } from 'next/server';

function originPlatform(issuer: unknown) {
  if (typeof issuer !== 'string') return null;
  try {
    const url = new URL(issuer);
    const httpTempatan = process.env.NODE_ENV !== 'production' && process.env.LTI_ALLOW_LOCAL_HTTP === '1'
      && url.protocol === 'http:' && ['localhost', 'host.docker.internal'].includes(url.hostname);
    if ((!httpTempatan && url.protocol !== 'https:') || url.username || url.password
      || !/^https?:\/\/[A-Za-z0-9.:[\]-]+$/.test(url.origin)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const respons = NextResponse.next();
  // Transkrip: URL membawa token, jadi jangan bocorkan perujuk atau simpan cache.
  if (request.nextUrl.pathname.startsWith('/transkrip/')) {
    respons.headers.set('Referrer-Policy', 'no-referrer');
    respons.headers.set('Cache-Control', 'private, no-store');
    return respons;
  }
  const origins = new Set<string>();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    if (url && key) {
      const alamat = new URL('/rest/v1/lti_platforms?select=issuer&status=eq.aktif', url);
      const data = await fetch(alamat, {
        cache: 'no-store',
        redirect: 'error',
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(3000),
      });
      if (data.ok) {
        const platform: { issuer: unknown }[] = await data.json();
        for (const { issuer } of platform) {
          const origin = originPlatform(issuer);
          if (origin) origins.add(origin);
        }
      }
    }
  } catch {
    origins.clear();
  }
  respons.headers.set('Content-Security-Policy', ["frame-ancestors 'self'", ...Array.from(origins)].join(' '));
  respons.headers.set('Referrer-Policy', 'no-referrer');
  return respons;
}

export const config = { matcher: ['/transkrip/:path*', '/lti/:path*'] };
