import type { SupabaseClient } from '@supabase/supabase-js';
import { COLUMNS } from '@/lib/mcp/schema';
import { normaliseMedan } from '@/lib/sijil/medan';
import { cadangkan } from './cadangan';
import { cabaranDiluluskan, kiraBukti, kiraKemahiran, kiraSorotan, ukuranAktiviti } from './kira';
import type { Bahasa, Cabaran, DataTranskrip, Hantaran, Katalog, Kerangka, Tahap, Tetapan } from './jenis';

type Hasil<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
export async function hasil<T>(query: Hasil<T>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

export async function semua<T>(baca: (awal: number, akhir: number) => Hasil<T[]>): Promise<T[]> {
  const rekod: T[] = [];
  const saiz = 500;
  for (let mula = 0; ; mula += saiz) {
    const halaman = await hasil(baca(mula, mula + saiz - 1)) ?? [];
    rekod.push(...halaman);
    if (halaman.length < saiz) return rekod;
  }
}

export async function ikutId<T>(ids: string[], baca: (ids: string[], awal: number, akhir: number) => Hasil<T[]>): Promise<T[]> {
  const rekod: T[] = [];
  for (let i = 0; i < ids.length; i += 75) {
    const kelompok = ids.slice(i, i + 75);
    rekod.push(...await semua<T>((a, b) => baca(kelompok, a, b)));
  }
  return rekod;
}

export async function bacaTetapan(svc: SupabaseClient, classId: string) {
  const disimpan = await hasil(svc.from('qm_class_transcript_settings')
    .select('class_id,framework_id,threshold_pct,pre_hunt_id,post_hunt_id,pre_quiz_id,post_quiz_id,course_hours,organizer_name,delivery_mode,default_lang,transcript_after_followup')
    .eq('class_id', classId).maybeSingle<Tetapan>());
  const query = svc.from('qm_skill_frameworks')
    .select('id,code,name_ms,name_en,reference_text,reference_required,is_default,is_active');
  const kerangka = await hasil((disimpan ? query.eq('id', disimpan.framework_id) : query.eq('is_default', true))
    .single<Kerangka>());
  if (!kerangka) throw new Error('Skill framework unavailable');
  const tetapan: Tetapan = disimpan ?? {
    class_id: classId, framework_id: kerangka.id, threshold_pct: 70, pre_hunt_id: null, post_hunt_id: null,
    pre_quiz_id: null, post_quiz_id: null, course_hours: null, organizer_name: null,
    delivery_mode: 'certificate_only', default_lang: 'ms', transcript_after_followup: false,
  };
  return { tetapan, kerangka };
}

type CabaranDb = { id: string; hunt_id: string; title: string; points: number };
type HantaranDb = { challenge_id: string; user_id: string | null; team_id: string | null; status: string };
type AhliPasukan = { user_id: string; team_id: string };
type Profil = { id: string; display_name: string | null; certificate_name: string | null };
type Markah = { user_id: string; total_score: number };
type Larian = { user_id: string; quiz_id: string; measure_point: string; correct: number; wrong: number };
type Kumpulan = { team_id: string; title: string; score: number; feedback: string | null; board_id: string };
type Papan = { id: string; max_score: number | null };
type Sijil = { id: string; code: string; participant_id: string; name_snapshot: string | null; issued_at: string };
type Kelas = { name: string; owner_id: string; ended_at: string | null };

export async function pesertaKelas(svc: SupabaseClient, classId: string) {
  const rows = await semua<{ user_id: string }>((a, b) => svc.from('qm_class_members')
    .select('user_id').eq('class_id', classId).order('user_id').range(a, b));
  return rows.map(r => r.user_id);
}

/** Transkrip kemahiran (versi 1). Pemanggil guna kumpul() dalam kumpulPencapaian.ts. */
export async function kumpulKemahiran(svc: SupabaseClient, classId: string, peserta: string[], tarikh: string, bahasa?: Bahasa) {
  const { tetapan, kerangka } = await bacaTetapan(svc, classId);
  const lang = bahasa ?? tetapan.default_lang;
  const quizzes = [tetapan.pre_quiz_id, tetapan.post_quiz_id].filter((id): id is string => Boolean(id));
  const [kelas, hunts, tahap, ahliPasukan, marks, templat, pendidik, larian, katalog, sijil, namaKelas] = await Promise.all([
    hasil(svc.from('qm_classes').select('name,owner_id,ended_at').eq('id', classId).single<Kelas>()),
    semua<{ id: string }>((a, b) => svc.from('qm_hunts').select('id').eq('class_id', classId).order('id').range(a, b)),
    hasil(svc.from('qm_skill_levels').select('id,framework_id,level_no,name_ms,name_en,description_ms,description_en')
      .eq('framework_id', kerangka.id).returns<Tahap[]>()),
    semua<AhliPasukan>((a, b) => svc.from('qm_team_members').select('team_id,user_id,qm_teams!inner(class_id)')
      .eq('qm_teams.class_id', classId).in('user_id', peserta).order('team_id').order('user_id').range(a, b)),
    semua<Markah>((a, b) => svc.from('qm_class_individual_scores').select('user_id,total_score')
      .eq('class_id', classId).order('user_id').range(a, b)),
    hasil(svc.from('qm_certificate_templates').select('fields,logo_path')
      .eq('class_id', classId).eq('is_active', true).maybeSingle<{ fields: unknown; logo_path: string | null }>()),
    semua<{ educator_id: string }>((a, b) => svc.from('qm_class_educators').select('educator_id').eq('class_id', classId)
      .not('accepted_at', 'is', null).order('educator_id').range(a, b)),
    quizzes.length ? semua<Larian>((a, b) => svc.from('qm_solo_runs').select('user_id,quiz_id,measure_point,correct,wrong,qm_live_quizzes!inner(class_id)')
      .eq('qm_live_quizzes.class_id', classId).in('quiz_id', quizzes).in('user_id', peserta).eq('status', 'finished').eq('test_mode', true)
      .in('measure_point', ['T1', 'T2']).order('id').range(a, b)) : [],
    semua<Katalog>((a, b) => svc.from('qm_course_catalog')
      .select('id,name,framework_id,target_level_no,skill_keywords,description,registration_url,hrdc_claimable,is_active,sort_order')
      .eq('is_active', true).eq('framework_id', kerangka.id).order('id').range(a, b)),
    semua<Sijil>((a, b) => svc.from('qm_certificates').select('id,code,participant_id,name_snapshot,issued_at')
      .eq('class_id', classId).in('participant_id', peserta).is('revoked_at', null)
      .order('issued_at', { ascending: false }).order('id').range(a, b)),
    hasil(svc.from('qm_class_certificate_names').select('user_id,certificate_name')
      .eq('class_id', classId).in('user_id', peserta).returns<{ user_id: string; certificate_name: string }[]>()),
  ]);
  if (!kelas) throw new Error('Class not found');
  const pengajar = Array.from(new Set([kelas.owner_id, ...pendidik.map(p => p.educator_id)]));
  const huntIds = hunts.map(h => h.id);
  const [profil, cabaranDb, papan, ahliLama] = await Promise.all([
    ikutId<Profil>(peserta.concat(pengajar), (ids, a, b) => svc.from('qm_profiles').select('id,display_name,certificate_name')
      .in('id', ids).order('id').range(a, b)),
    ikutId<CabaranDb>(huntIds, (ids, a, b) => svc.from('qm_challenges').select(COLUMNS.challengeSafe)
      .in('hunt_id', ids).order('order_idx').order('id').range(a, b)),
    ikutId<Papan>(huntIds, (ids, a, b) => svc.from('qm_boards').select('id,max_score')
      .in('hunt_id', ids).eq('board_type', 'quest_submission').order('id').range(a, b)),
    ikutId<AhliPasukan>(huntIds, (ids, a, b) => svc.from('qm_team_members')
      .select('team_id,user_id,qm_teams!inner(hunt_id,class_id)').is('qm_teams.class_id', null)
      .in('qm_teams.hunt_id', ids).in('user_id', peserta).order('team_id').order('user_id').range(a, b)),
  ]);
  const idsCabaran = cabaranDb.map(c => c.id);
  const keahlian = ahliPasukan.concat(ahliLama);
  const idsPasukan = Array.from(new Set(keahlian.map(t => t.team_id)));
  const [tags, levels, individu, berpasukan, buktiKumpulan] = await Promise.all([
    ikutId<{ challenge_id: string; skill_label: string }>(idsCabaran,
      (ids, a, b) => svc.from('qm_challenge_skill_tags').select('challenge_id,skill_label')
        .in('challenge_id', ids).order('challenge_id').range(a, b)),
    ikutId<{ challenge_id: string; level_id: string }>(idsCabaran,
      (ids, a, b) => svc.from('qm_challenge_skill_levels').select('challenge_id,level_id')
        .in('challenge_id', ids).order('challenge_id').order('level_id').range(a, b)),
    ikutId<HantaranDb>(idsCabaran, (ids, a, b) => svc.from('qm_submissions').select('challenge_id,user_id,team_id,status')
      .in('challenge_id', ids).in('user_id', peserta).is('team_id', null).in('status', ['approved', 'rejected']).order('id').range(a, b)),
    idsPasukan.length ? ikutId<HantaranDb>(idsCabaran, (ids, a, b) => svc.from('qm_submissions')
      .select('challenge_id,user_id,team_id,status')
      .in('challenge_id', ids).in('team_id', idsPasukan).in('status', ['approved', 'rejected']).order('id').range(a, b)) : [],
    idsPasukan.length ? ikutId<Kumpulan>(papan.map(p => p.id), (ids, a, b) => svc.from('qm_group_submissions')
      .select('team_id,title,score,feedback,board_id').in('board_id', ids).in('team_id', idsPasukan)
      .not('score', 'is', null).order('graded_at', { ascending: false, nullsFirst: false }).order('id').range(a, b)) : [],
  ]);
  const tahapById = new Map((tahap ?? []).map(t => [t.id, t]));
  const tahapCabaran = new Map<string, Cabaran['levels']>();
  for (const link of levels) {
    const r = tahapById.get(link.level_id);
    if (!r) continue;
    const item = { no: r.level_no, name: lang === 'ms' ? r.name_ms : r.name_en };
    tahapCabaran.set(link.challenge_id, (tahapCabaran.get(link.challenge_id) ?? []).concat(item));
  }
  const label = new Map(tags.map(t => [t.challenge_id, t.skill_label]));
  const cabaran = cabaranDb.map(c => ({
    id: c.id, huntId: c.hunt_id, title: c.title, points: c.points,
    label: label.get(c.id), levels: tahapCabaran.get(c.id) ?? [],
  }));
  const hantaran: Hantaran[] = individu.concat(berpasukan).map(h => ({
    challengeId: h.challenge_id, status: h.status, userId: h.user_id, teamId: h.team_id,
  }));
  const nama = new Map(profil.map(p => [p.id, p.certificate_name?.trim() || p.display_name?.trim()]));
  const maxScore = new Map(papan.map(p => [p.id, p.max_score]));
  const medan = normaliseMedan(templat?.fields);
  const namaKhusus = new Map((namaKelas ?? []).map(p => [p.user_id, p.certificate_name]));
  const pengajarNama = pengajar.map(id => nama.get(id)).filter((n): n is string => Boolean(n));
  return peserta.map(participantId => {
    const cert = sijil.find(s => s.participant_id === participantId);
    const pasukan = new Set(keahlian.filter(a => a.user_id === participantId).map(a => a.team_id));
    const lulus = cabaranDiluluskan(hantaran, participantId, pasukan);
    const ukuran = (huntId: string | null, quizId: string | null, titik: 'T1' | 'T2') => {
      if (huntId && huntIds.includes(huntId)) {
        return ukuranAktiviti(cabaran.filter(c => c.huntId === huntId), hantaran, participantId, pasukan, lulus);
      }
      const run = larian.find(r => r.quiz_id === quizId && r.user_id === participantId && r.measure_point === titik);
      return run ? { earned: run.correct, total: run.correct + run.wrong } : null;
    };
    const a = ukuran(tetapan.pre_hunt_id, tetapan.pre_quiz_id, 'T1');
    const b = ukuran(tetapan.post_hunt_id, tetapan.post_quiz_id, 'T2');
    const mark = marks.find(m => m.user_id === participantId)?.total_score ?? 0;
    const rank = mark > 0 ? {
      rank: 1 + marks.filter(m => m.total_score > mark).length, total: marks.length,
      tiedThrough: marks.filter(m => m.total_score >= mark).length,
    } : null;
    const skills = kiraKemahiran(cabaran, lulus, tetapan.threshold_pct);
    const individuIds = new Set(individu.filter(h => h.user_id === participantId && h.status === 'approved').map(h => h.challenge_id));
    const bukti = kiraBukti(buktiKumpulan.filter(g => pasukan.has(g.team_id)).map(g => ({
      title: g.title, score: g.score, maxScore: maxScore.get(g.board_id) ?? undefined, feedback: g.feedback ?? undefined,
    })), cabaran.filter(c => individuIds.has(c.id)).map(c => ({ title: c.title })));
    const data: DataTranskrip = {
      participantName: cert?.name_snapshot?.trim() || namaKhusus.get(participantId)?.trim() || nama.get(participantId) || (lang === 'ms' ? 'Peserta' : 'Participant'),
      courseName: kelas.name, courseDate: medan.date_end ?? medan.date_start ?? kelas.ended_at?.slice(0, 10) ?? cert?.issued_at.slice(0, 10) ?? tarikh,
      organizer: tetapan.organizer_name, instructors: pengajarNama, lang,
      frameworkName: lang === 'ms' ? kerangka.name_ms : kerangka.name_en,
      reference: kerangka.reference_required ? kerangka.reference_text : null,
      skills: skills.filter(k => k.achieved), highlights: kiraSorotan(cabaran, lulus, a, b, tetapan.course_hours, rank), evidence: bukti,
      recommendations: cadangkan(skills, katalog, kerangka.id, lang),
    };
    return {
      participantId, data, certificateId: cert?.id ?? null, logoPath: templat?.logo_path ?? null,
      certificateCode: cert?.code ?? null, diluluskan: cabaran.filter(c => lulus.has(c.id)).map(c => c.title),
    };
  });
}
