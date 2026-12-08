import { NextResponse, type NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  // Laluan pada halaman transkrip membawa token pengesahan atau pengurusan.
  const request = new Headers(req.headers);
  request.set('x-kuizen-private-transcript', '1');
  const response = NextResponse.next({ request: { headers: request } });
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = { matcher: '/transkrip/:path*' };
