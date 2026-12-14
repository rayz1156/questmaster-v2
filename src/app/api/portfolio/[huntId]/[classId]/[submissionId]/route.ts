import { NextRequest, NextResponse } from 'next/server';
import { portfolioTransition, parsePortfolioReview } from '@/lib/portfolio';
import { portfolioAccess, portfolioDbError, portfolioError } from '@/lib/portfolio-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

type Context = { params: { huntId: string; classId: string; submissionId: string } };

export async function GET(req: NextRequest, { params }: Context) {
  const access = await portfolioAccess(req, params.huntId, params.classId);
  if (access.response) return access.response;
  const { db, role } = access;
  if (role !== 'educator') return portfolioError('Forbidden', 403);

  const submission = await db.from('qm_portfolio_submissions').select('id')
    .eq('id', params.submissionId).eq('hunt_id', params.huntId).eq('class_id', params.classId).maybeSingle();
  if (submission.error) return portfolioDbError(submission.error.code);
  if (!submission.data) return portfolioError('Submission not found', 404);

  const sebelum = req.nextUrl.searchParams.get('before');
  if (sebelum !== null && !/^[1-9][0-9]{0,17}$/.test(sebelum)) return portfolioError('Invalid history cursor', 400);
  const query = db.from('qm_portfolio_submission_history')
    .select('id,versi,status,teks,link_url,score,feedback,pada')
    .eq('submission_id', submission.data.id).order('id', { ascending: false }).limit(21);
  if (sebelum !== null) query.lt('id', sebelum);
  const { data, error } = await query;
  if (error) return portfolioDbError(error.code);
  return NextResponse.json({ history: data.slice(0, 20), hasMore: data.length > 20 });
}

export async function POST(req: NextRequest, { params }: Context) {
  const access = await portfolioAccess(req, params.huntId, params.classId);
  if (access.response) return access.response;
  const { db, role, scope } = access;
  if (!portfolioTransition(role, 'grade', false)) return portfolioError('Forbidden', 403);
  const input = parsePortfolioReview(await req.json().catch(() => null));
  if (!input) return portfolioError('Provide an integer score from 0 to 100 or feedback for revision', 400);
  const { data, error } = await db.rpc('qm_portfolio_review', {
    ...scope, p_submission: params.submissionId, p_action: input.action,
    p_score: input.score, p_feedback: input.feedback, p_versi: input.versi,
  });
  return error ? portfolioDbError(error.code) : NextResponse.json({ submission: data });
}
