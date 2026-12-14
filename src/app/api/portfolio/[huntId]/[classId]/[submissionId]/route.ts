import { NextRequest, NextResponse } from 'next/server';
import { portfolioTransition, parsePortfolioReview } from '@/lib/portfolio';
import { portfolioAccess, portfolioDbError, portfolioError } from '@/lib/portfolio-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

type Context = { params: { huntId: string; classId: string; submissionId: string } };

export async function POST(req: NextRequest, { params }: Context) {
  const access = await portfolioAccess(req, params.huntId, params.classId);
  if (access.response) return access.response;
  const { db, role, scope } = access;
  if (!portfolioTransition(role, 'grade', false)) return portfolioError('Forbidden', 403);
  const input = parsePortfolioReview(await req.json().catch(() => null));
  if (!input) return portfolioError('Provide an integer score from 0 to 100 or feedback for revision', 400);
  const { data, error } = await db.rpc('qm_portfolio_review', {
    ...scope, p_submission: params.submissionId, p_action: input.action,
    p_score: input.score, p_feedback: input.feedback,
  });
  return error ? portfolioDbError(error.code) : NextResponse.json({ submission: data });
}
