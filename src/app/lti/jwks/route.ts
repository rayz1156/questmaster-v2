import { muatJwksAwam } from '@/lib/lti/kunci';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export async function GET() {
  try {
    return Response.json(await muatJwksAwam(), {
      headers: { 'Cache-Control': 'public, max-age=300' },
    });
  } catch {
    return new Response('LTI keys are not configured.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
