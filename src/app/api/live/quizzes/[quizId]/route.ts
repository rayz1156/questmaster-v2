import { NextRequest, NextResponse } from 'next/server';
import { canEditQuizTopic, requireQuizHost } from '@/lib/live-quiz';
import { ralatJson } from '@/lib/i18n/ralatApi';
import { kodTopikPendua, normalisasiKodTopik } from '@/lib/kod-topik';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Next.js men-cache panggilan fetch Supabase di dalam route handler secara
// lalai, yang membekukan keadaan sesi langsung (status kekal 'asking' walaupun
// pangkalan data sudah 'revealed'). Paksa setiap bacaan pergi ke pangkalan data.
export const fetchCache = 'force-no-store';

/** GET /api/live/quizzes/[quizId], kuiz + soalan. Hos nampak correct_key. */
export async function GET(req: NextRequest, { params }: { params: { quizId: string } }) {
  const host = await requireQuizHost(req, params.quizId);
  if (host.response) return host.response;

  // Laluan penyuntingan pendidik: SEMUA soalan termasuk qtype, data dan hint
  // (KZ-045: bank tunggal memegang 6 jenis; enjin Live menapis sendiri).
  const { data: questions, error } = await host.supa
    .from('qm_live_questions')
    .select('id, quiz_id, order_idx, prompt, options, correct_key, points, time_limit_sec, use_countdown, double_points, qtype, data, hint')
    .eq('quiz_id', params.quizId)
    .order('order_idx');

  if (error) return ralatJson(error.message, 500);
  return NextResponse.json({ data: { quiz: host.quiz, questions: questions || [] } });
}

/** PATCH /api/live/quizzes/[quizId], termasuk kemas kini kod topik. */
export async function PATCH(req: NextRequest, { params }: { params: { quizId: string } }) {
  const host = await requireQuizHost(req, params.quizId);
  if (host.response) return host.response;

  const body = (await req.json().catch(() => ({}))) ?? {};
  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string') {
    if (!body.title.trim()) return ralatJson('The title cannot be empty.', 400);
    patch.title = body.title.trim();
  }
  if (typeof body.description === 'string') patch.description = body.description;
  if (body.topic_code !== undefined) {
    const kod = normalisasiKodTopik(body.topic_code);
    if (kod === undefined) return ralatJson('Use a topic code such as TEST-T01.', 400);
    const classId = host.quiz?.class_id;
    if (!classId) return ralatJson('A topic code requires a class.', 400);
    if (!(await canEditQuizTopic(host.supa, classId))) return ralatJson('Forbidden', 403);
    patch.topic_code = kod;
  }
  if (body.streak_bonus !== undefined) {
    if (typeof body.streak_bonus !== 'boolean') {
      return ralatJson('streak_bonus must be true or false.', 400);
    }
    patch.streak_bonus = body.streak_bonus;
  }
  // KZ-PQ: togol "Ask for WhatsApp number" (borang masuk tetamu kuiz tanpa kelas).
  if (body.collect_phone !== undefined) {
    if (typeof body.collect_phone !== 'boolean') {
      return ralatJson('collect_phone must be true or false.', 400);
    }
    patch.collect_phone = body.collect_phone;
  }
  if (Object.keys(patch).length === 0) {
    return ralatJson('No fields to update.', 400);
  }

  const { data: quiz, error } = await host.supa
    .from('qm_live_quizzes')
    .update(patch)
    .eq('id', params.quizId)
    .select('id, class_id, owner_id, title, description, created_at, streak_bonus, topic_code, collect_phone')
    .single();

  if (kodTopikPendua(error)) {
    return ralatJson('This class already uses that topic code for a quiz.', 409);
  }
  if (error?.code === '42501') return ralatJson('Forbidden', 403);
  if (error || !quiz) {
    return ralatJson(error?.message || 'Update failed.', 500);
  }
  return NextResponse.json({ data: quiz });
}

/** DELETE /api/live/quizzes/[quizId] */
export async function DELETE(req: NextRequest, { params }: { params: { quizId: string } }) {
  const host = await requireQuizHost(req, params.quizId);
  if (host.response) return host.response;

  const { error } = await host.supa
    .from('qm_live_quizzes')
    .delete()
    .eq('id', params.quizId);

  if (error) return ralatJson(error.message, 500);
  return NextResponse.json({ ok: true });
}
