/** KZ-TRK-T3: baca data transkrip pencapaian (versi 2) dan pilih versi mengikut tetapan kelas. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { buangKodKelas } from '@/lib/kajian-solo-emel';
import { formatJulatTarikhBm, normaliseMedan } from '@/lib/sijil/medan';
import type { Bahasa, DataPencapaian, SebarangData } from './jenis';
import { bacaTetapan, hasil, ikutId, kumpulKemahiran, semua } from './kumpul';
import {
  kiraKuiz, kiraSusulan, MAKS_AKTIVITI, tanpaUpsi, type JawapanKuiz, type LarianT3, type PemainKuiz, type SesiKuiz,
} from './pencapaian';

export type Bahan = { participantId: string; data: SebarangData; certificateId: string | null; logoPath: string | null };

export async function kumpul(
  svc: SupabaseClient, classId: string, peserta: string[], tarikh: string, bahasa?: Bahasa,
): Promise<Bahan[]> {
  const { tetapan } = await bacaTetapan(svc, classId);
  return tetapan.transcript_after_followup
    ? kumpulPencapaian(svc, classId, peserta, tarikh)
    : kumpulKemahiran(svc, classId, peserta, tarikh, bahasa);
}

async function kumpulPencapaian(svc: SupabaseClient, classId: string, peserta: string[], tarikh: string) {
  const [asas, templat, kuiz, larian, disahkan] = await Promise.all([
    kumpulKemahiran(svc, classId, peserta, tarikh, 'ms'),
    hasil(svc.from('qm_certificate_templates').select('fields').eq('class_id', classId)
      .order('created_at', { ascending: false }).limit(1).maybeSingle<{ fields: unknown }>()),
    semua<{ id: string; title: string }>((a, b) => svc.from('qm_live_quizzes').select('id,title')
      .eq('class_id', classId).order('id').range(a, b)),
    semua<LarianT3 & { user_id: string }>((a, b) => svc.from('qm_solo_runs')
      .select('user_id,quiz_id,correct,question_ids,finished_at,qm_live_quizzes!inner(class_id)')
      .eq('qm_live_quizzes.class_id', classId).in('user_id', peserta).eq('status', 'finished').eq('test_mode', true)
      .eq('measure_point', 'T3').not('finished_at', 'is', null)
      .order('finished_at', { ascending: false }).order('id').range(a, b)),
    // Nama yang disahkan sendiri oleh peserta mengatasi nama pada sijil lama.
    hasil(svc.from('qm_profiles').select('id,certificate_name').in('id', peserta)
      .not('certificate_name_confirmed_at', 'is', null).returns<{ id: string; certificate_name: string | null }[]>()),
  ]);
  const sesi = await ikutId<SesiKuiz>(kuiz.map(k => k.id), (ids, a, b) => svc.from('qm_live_sessions')
    .select('id,quiz_id,status,current_index,game_mode,created_at,question_started_at')
    .in('quiz_id', ids).neq('status', 'lobby').order('created_at').order('id').range(a, b));
  const idSesi = sesi.map(s => s.id);
  const [pemain, jawapan] = await Promise.all([
    ikutId<PemainKuiz>(idSesi, (ids, a, b) => svc.from('qm_live_players').select('id,session_id,user_id')
      .in('session_id', ids).order('id').range(a, b)),
    ikutId<JawapanKuiz>(idSesi, (ids, a, b) => svc.from('qm_live_answers')
      .select('session_id,player_id,question_id,is_correct,attempt,created_at')
      .in('session_id', ids).eq('attempt', 1).order('id').range(a, b)),
  ]);
  const tajuk = new Map(kuiz.map(k => [k.id, tanpaUpsi(k.title, 'Universiti')]));
  const medan = normaliseMedan(templat?.fields);
  const nama = new Map((disahkan ?? []).map(p => [p.id, p.certificate_name?.trim()]));
  const sekarang = Date.now();
  return asas.map(r => {
    const { assessments, held } = kiraKuiz(r.participantId, sesi, pemain, jawapan, tajuk, sekarang);
    const data: DataPencapaian = {
      version: 2, lang: 'ms',
      participantName: nama.get(r.participantId) || r.data.participantName,
      courseName: tanpaUpsi(medan.course ?? buangKodKelas(r.data.courseName)),
      courseDate: medan.date_start ? formatJulatTarikhBm(medan.date_start, medan.date_end) : '',
      location: tanpaUpsi(medan.location ?? '') || null, organizer: tanpaUpsi(r.data.organizer ?? '') || null,
      instructors: (medan.signer_name ? [medan.signer_name] : r.data.instructors).map(n => tanpaUpsi(n)),
      certificateNo: r.certificateCode, refNo: '', issuedDate: tarikh, issuedText: formatJulatTarikhBm(tarikh),
      assessments, assessmentsHeld: held, activities: r.diluluskan.slice(0, MAKS_AKTIVITI).map(a => tanpaUpsi(a, 'Universiti')),
      followup: kiraSusulan(larian.find(l => l.user_id === r.participantId), tajuk, assessments, medan.date_end),
      skills: r.data.skills, frameworkName: r.data.frameworkName, reference: r.data.reference,
    };
    return { participantId: r.participantId, data, certificateId: r.certificateId, logoPath: r.logoPath };
  });
}
