import { NextRequest, NextResponse } from 'next/server';
import { portfolioAccess, portfolioDbError, portfolioError } from '@/lib/portfolio-route';
import { s5KeyFromFileCode, s5PresignGet } from '@/lib/s5';
import { pengepalaSajian } from '@/lib/sajianSelamat';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

type Context = { params: { huntId: string; classId: string; submissionId: string } };

export async function GET(req: NextRequest, { params }: Context) {
  const access = await portfolioAccess(req, params.huntId, params.classId);
  if (access.response) return access.response;
  const { db, role, scope } = access;
  const { data, error } = await db.from('qm_portfolio_submissions')
    .select('user_id,file_code')
    .eq('id', params.submissionId)
    .eq('hunt_id', params.huntId)
    .eq('class_id', params.classId)
    .maybeSingle();
  if (error) return portfolioDbError(error.code);
  if (!data) return portfolioError('Submission not found', 404);
  if (role !== 'educator' && data.user_id !== scope.p_actor) return portfolioError('Forbidden', 403);

  const key = data.file_code && s5KeyFromFileCode(data.file_code);
  if (!key) return portfolioError('File not found', 404);

  try {
    const signed = await s5PresignGet(key, 60);
    const upstream = await fetch(signed, { cache: 'no-store', redirect: 'error' });
    if (upstream.status === 404) return portfolioError('File not found', 404);
    if (!upstream.ok || !upstream.body) return portfolioError('Storage read failed', 502);
    const safe = pengepalaSajian(upstream.headers.get('content-type') ?? '', false);
    const filename = (key.split('/').pop() || 'file').replace(/[^A-Za-z0-9._-]/g, '_');
    return new NextResponse(upstream.body, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `${safe.disposition}; filename="${filename}"`,
        'Content-Type': safe.contentType,
        'Content-Security-Policy': safe.csp ?? "sandbox; default-src 'none'",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return portfolioError('Storage read failed', 502);
  }
}
