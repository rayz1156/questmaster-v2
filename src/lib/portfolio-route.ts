import { NextRequest, NextResponse } from 'next/server';
import { bearerFromReq, getServiceSupabase, requireUser } from '@/lib/supabase-route';
import type { PortfolioRole } from '@/lib/portfolio';

export function portfolioError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export function portfolioDbError(code: string) {
  switch (code) {
    case '42501': return portfolioError('Forbidden', 403);
    case 'PT409': return portfolioError('Submission version changed', 409);
    case 'PT423': return portfolioError('Submissions are closed', 423);
    case 'P0002': return portfolioError('Submission not found', 404);
    case '22023':
    case '22P02': return portfolioError('Invalid portfolio request', 400);
    default: return portfolioError('Portfolio request failed', 500);
  }
}

export async function portfolioAccess(req: NextRequest, huntId: string, classId: string) {
  if (!bearerFromReq(req)) return { response: portfolioError('Not authenticated', 401) };
  const auth = await requireUser(req);
  if (auth.response || !auth.user) return { response: portfolioError('Not authenticated', 401) };
  const db = getServiceSupabase();
  const scope = { p_actor: auth.user.id, p_hunt: huntId, p_class: classId };
  const { data, error } = await db.rpc('qm_portfolio_role', scope);
  if (error) return { response: portfolioDbError(error.code) };
  if (data !== 'participant' && data !== 'educator') return { response: portfolioError('Forbidden', 403) };
  const role: PortfolioRole = data;
  return { db, role, scope };
}
