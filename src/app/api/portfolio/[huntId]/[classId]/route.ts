import { NextRequest, NextResponse } from 'next/server';
import { portfolioTransition, parsePortfolioSubmission } from '@/lib/portfolio';
import { portfolioAccess, portfolioDbError, portfolioError } from '@/lib/portfolio-route';
import { s5FileCode, s5HeadObject } from '@/lib/s5';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

type Context = { params: { huntId: string; classId: string } };

export async function GET(req: NextRequest, { params }: Context) {
  const access = await portfolioAccess(req, params.huntId, params.classId);
  if (access.response) return access.response;
  const { db, scope } = access;
  const { data, error } = await db.rpc('qm_portfolio_list', scope);
  return error ? portfolioDbError(error.code) : NextResponse.json(data);
}


export async function POST(req: NextRequest, { params }: Context) {
  const access = await portfolioAccess(req, params.huntId, params.classId);
  if (access.response) return access.response;
  const { db, role, scope } = access;
  if (!portfolioTransition(role, 'submit', true)) return portfolioError('Forbidden', 403);
  const input = parsePortfolioSubmission(await req.json().catch(() => null));
  if (!input) return portfolioError('Provide valid text, an HTTPS link, or an uploaded file', 400);

  if (input.fileCode) {
    const key = Buffer.from(input.fileCode.slice(4), 'base64url').toString('utf8');
    if (!key.startsWith('qm/') || s5FileCode(key) !== input.fileCode) {
      return portfolioError('Invalid file code', 400);
    }
    const ticket = await db.from('upload_tickets').select('id')
      .eq('object_key', key).eq('user_id', scope.p_actor).eq('class_id', scope.p_class)
      .not('consumed_at', 'is', null).maybeSingle();
    if (ticket.error) return portfolioDbError(ticket.error.code);
    if (!ticket.data) return portfolioError('File does not belong to this submission', 403);
    try {
      const object = await s5HeadObject(key);
      if (!object.exists || !object.size) return portfolioError('Uploaded file not found', 409);
    } catch {
      return portfolioError('Storage read failed', 502);
    }
  }

  const { data, error } = await db.rpc('qm_portfolio_submit', {
    ...scope, p_teks: input.teks, p_link: input.linkUrl, p_file: input.fileCode,
  });
  return error ? portfolioDbError(error.code) : NextResponse.json({ submission: data });
}
