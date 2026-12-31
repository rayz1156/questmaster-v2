import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase-route';
import { requireLiveHost } from '@/lib/live-quiz';
import { ralatJson } from '@/lib/i18n/ralatApi';
import { bacaSemua, bacaSemuaIkutId, gabungTerbaru } from '@/lib/kelompokId';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Next.js men-cache panggilan fetch Supabase di dalam route handler secara
// lalai, yang membekukan keadaan sesi langsung (status kekal 'asking' walaupun
// pangkalan data sudah 'revealed'). Paksa setiap bacaan pergi ke pangkalan data.
export const fetchCache = 'force-no-store';

/** POST /api/live/quizzes, cipta kuiz langsung. Badan: {classId?,title,description?}
 *  classId pilihan (Fasa 2): kosong bermakna kuiz peribadi (class_id null). */
export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { classId, title } = body;
  if (classId !== undefined && classId !== null && typeof classId !== 'string') {
    return ralatJson('classId is invalid.', 400);
  }
  if (typeof title !== 'string' || !title.trim()) {
    return ralatJson('A title is required.', 400);
  }

  // Jika classId diberi, sahkan pemanggil pendidik/pemilik kelas itu.
  // Jika tidak diberi, kuiz disimpan sebagai peribadi (class_id null).
  if (classId) {
    const host = await requireLiveHost(req, classId);
    if (host.response) return host.response;
  }

  const description = typeof body.description === 'string' ? body.description : null;

  const { data: quiz, error } = await auth.supa
    .from('qm_live_quizzes')
    .insert({
      class_id: classId || null,
      owner_id: auth.user!.id,
      title: title.trim(),
      description,
    })
    .select('id, class_id, owner_id, title, description, created_at')
    .single();

  if (error || !quiz) {
    return ralatJson(error?.message || 'The quiz could not be created.', 500);
  }
  return NextResponse.json({ data: quiz }, { status: 201 });
}

/** GET /api/live/quizzes, senarai kuiz langsung.
 *  Dengan ?classId= : senarai kuiz bagi kelas itu (kelakuan asal).
 *  Tanpa classId   : semua kuiz yang boleh dihoskan oleh pengguna ,
 *  kuiz peribadi miliknya (class_id null) serta kuiz berkongsi dengan
 *  kelas yang jemputan pendidiknya sudah diterima. Termasuk nama kelas
 *  untuk label "Peribadi"/kelas pada senarai UI. */
export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;

  const classId = req.nextUrl.searchParams.get('classId');
  if (classId) {
    const host = await requireLiveHost(req, classId);
    if (host.response) return host.response;

    const { data: quizzes, error } = await bacaSemua((dari, hingga) => auth.supa
      .from('qm_live_quizzes')
      .select('id, class_id, owner_id, title, description, created_at, class:qm_classes(name)')
      .eq('class_id', classId)
      .order('created_at', { ascending: false })
      .order('id')
      .range(dari, hingga));

    if (error) return ralatJson(error.message, 500);
    return NextResponse.json({ data: quizzes || [] });
  }

  // Tiada classId: kuiz milik sendiri + kuiz kelas yang dijadikan pendidik.
  const { data: eduClasses, error: errKelas } = await auth.supa
    .from('qm_class_educators')
    .select('class_id')
    .eq('educator_id', auth.user!.id)
    .not('accepted_at', 'is', null);
  if (errKelas) {
    console.error('live quizzes class list failed', errKelas.message);
    return ralatJson('Failed to load quizzes.', 500);
  }
  const classIds = (eduClasses || []).map((c: { class_id: string }) => c.class_id);

  // Dibaca berkelompok: satu penapis dengan semua id kelas memberi 502 apabila
  // pendidik mempunyai banyak kelas (lihat src/lib/kelompokId.ts).
  type BarisKuiz = { id: string; created_at: string };
  const lajur = 'id, class_id, owner_id, title, description, created_at, class:qm_classes(name)';
  const [milik, kelas] = await Promise.all([
    bacaSemua<BarisKuiz>((dari, hingga) =>
      auth.supa.from('qm_live_quizzes').select(lajur).eq('owner_id', auth.user!.id).order('id').range(dari, hingga)),
    bacaSemuaIkutId<BarisKuiz>(classIds, (k, dari, hingga) =>
      auth.supa.from('qm_live_quizzes').select(lajur).in('class_id', k).order('id').range(dari, hingga)),
  ]);
  const error = milik.error || kelas.error;
  if (error) {
    // Mesej mentah boleh jadi HTML nginx; jangan hantar kepada pengguna.
    console.error('live quizzes list failed', error.message);
    return ralatJson('Failed to load quizzes.', 500);
  }
  const quizzes = gabungTerbaru([
    ...(milik.data || []),
    ...(kelas.data || []),
  ]);
  return NextResponse.json({ data: quizzes });
}
