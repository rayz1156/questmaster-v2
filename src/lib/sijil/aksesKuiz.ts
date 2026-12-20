import type { SupabaseClient } from '@supabase/supabase-js';
import { profilAktifKuiz } from '@/lib/live-quiz';
import { getServiceSupabase } from '@/lib/supabase-route';

/** Baca sijil kuiz hanya dalam skop pemilik kuiz atau admin aktif. */
export async function bacaSijilKuiz(
  supa: SupabaseClient,
  userId: string,
  ids: string[],
  classId?: string,
) {
  if (!ids.length) return [];
  const profil = await profilAktifKuiz(supa, userId);
  if (!profil) return [];

  let query = getServiceSupabase().from('qm_certificates')
    .select('id, class_id, pdf_path, emailed_at, qm_quiz_participants!inner(qm_live_quizzes!inner(owner_id))')
    .in('id', ids);
  if (!profil.admin) query = query.eq('qm_quiz_participants.qm_live_quizzes.owner_id', userId);
  if (classId) query = query.eq('class_id', classId);

  const { data } = await query;
  return data ?? [];
}
