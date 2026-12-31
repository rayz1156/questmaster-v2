/** KZ-TRK-T3: siapa yang TIDAK boleh menerima e-mel transkrip pencapaian. null bermakna layak. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { bolehEmel, LAJUR_PERSETUJUAN, type Persetujuan } from '@/lib/kajian-solo-api';
import { adaEmelBolehHantar } from '@/lib/emelSintetik';
import { hasil } from './kumpul';

const RE_EMEL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
export const SEBAB: Record<string, string> = {
  not_member: 'Not a class participant.',
  deleted_account: 'Account is deleted or suspended.',
  unsubscribed: 'Unsubscribed, declined or withdrew from follow-up emails.',
  no_email: 'No valid email address.',
};

export async function sebabTidakLayak(svc: SupabaseClient, classId: string, userId: string): Promise<keyof typeof SEBAB | null> {
  const [ahli, profil, persetujuan, akaun] = await Promise.all([
    hasil(svc.from('qm_class_members').select('user_id').eq('class_id', classId).eq('user_id', userId).maybeSingle()),
    hasil(svc.from('qm_profiles').select('suspended,display_name').eq('id', userId)
      .maybeSingle<{ suspended: boolean | null; display_name: string | null }>()),
    hasil(svc.from('qm_research_consents').select(LAJUR_PERSETUJUAN + ',qm_live_quizzes!inner(class_id)')
      .eq('qm_live_quizzes.class_id', classId).eq('user_id', userId).returns<Persetujuan[]>()),
    svc.auth.admin.getUserById(userId),
  ]);
  if (akaun.error && akaun.error.status !== 404) throw new Error(akaun.error.message);
  if (!ahli) return 'not_member';
  const pengguna = akaun.data?.user as { email?: string; deleted_at?: string } | null | undefined;
  if (!profil || profil.suspended || profil.display_name?.startsWith('[Deleted]') || pengguna?.deleted_at) return 'deleted_account';
  // Berhenti atau tarik diri pada mana-mana kuiz kelas ini dihormati.
  if ((persetujuan ?? []).some(p => !bolehEmel(p))) return 'unsubscribed';
  const emel = pengguna?.email;
  return emel && adaEmelBolehHantar(emel) && RE_EMEL.test(emel) ? null : 'no_email';
}
