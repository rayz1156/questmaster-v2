import { NextRequest, NextResponse } from 'next/server';
import { requireQuizParticipantOwner } from '@/lib/live-quiz';
import { barisCsv } from '@/lib/peserta-kuiz';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export async function GET(req: NextRequest, { params }: { params: { quizId: string } }) {
  const host = await requireQuizParticipantOwner(req, params.quizId);
  if (host.response) return host.response;

  const { svc } = host;
  const senarai = [];
  const saiz = 500;
  for (let mula = 0; ; mula += saiz) {
    const { data, error } = await svc.from('qm_quiz_participants')
      .select('id, full_name, email, phone, mode, created_at, qm_live_sessions(code), qm_live_players(score), qm_solo_runs(score)')
      .eq('quiz_id', params.quizId)
      .order('created_at').order('id')
      .range(mula, mula + saiz - 1);
    if (error || !data) {
      return NextResponse.json({ error: 'Could not load quiz participants.' }, { status: 500 });
    }
    for (const row of data) {
      const r = row as unknown as {
        id: string; full_name: string; email: string; phone: string | null;
        mode: 'live' | 'solo'; created_at: string;
        qm_live_sessions: { code: string } | null;
        qm_live_players: { score: number } | null;
        qm_solo_runs: { score: number } | null;
      };
      senarai.push({
        id: r.id, name: r.full_name, email: r.email, phone: r.phone, mode: r.mode,
        session: r.qm_live_sessions?.code ?? null,
        score: r.qm_live_players?.score ?? r.qm_solo_runs?.score ?? null,
        joinedAt: r.created_at,
      });
    }
    if (data.length < saiz) break;
  }

  if (req.nextUrl.searchParams.get('format') === 'csv') {
    const tetap = ['Name', 'Email', 'Phone', 'Mode', 'Session', 'Score', 'Joined at'];
    const barisCsvPenuh = [tetap.join(',')];
    for (const p of senarai) {
      barisCsvPenuh.push(barisCsv([
        p.name, p.email, p.phone, p.mode, p.session, p.score, p.joinedAt,
      ]));
    }
    const namaFail = `quiz-participants-${params.quizId}.csv`;
    return new NextResponse('\uFEFF' + barisCsvPenuh.join('\r\n'), {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${namaFail}"`,
        'cache-control': 'no-store',
      },
    });
  }

  return NextResponse.json({ participants: senarai }, { headers: { 'cache-control': 'no-store' } });
}
