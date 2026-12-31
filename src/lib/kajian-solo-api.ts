/**
 * KZ-UTT Fasa 4: akses data pelan pengukuran, persetujuan dan rekod
 * peserta. Pelayan sahaja (service role). Logik tetingkap ada dalam
 * src/lib/kajian-solo.ts; fail ini hanya memuatkan data untuknya.
 */
import { createHash } from 'node:crypto';
import type { SupaService } from '@/lib/lumba-solo-api';
import { SAIZ_KELOMPOK_ID, pecahId } from '@/lib/kelompokId';
import { kunciSusulan, ringkasSusulan, titikTerbuka, type PelanUkur, type RekodPeserta, type RingkasanSusulan } from '@/lib/kajian-solo';
import type { TitikUkur } from '@/lib/lumba-solo';

export type PelanPenuh = PelanUkur & {
  quiz_id: string;
  class_id: string;
  emails_enabled: boolean;
  consent_text: string | null;
  consent_version: number;
  updated_at: string;
};

export type Persetujuan = {
  quiz_id: string;
  user_id: string;
  decision: 'agree' | 'decline';
  consent_version: number;
  decided_at: string;
  withdrawn_at: string | null;
  unsubscribed_at: string | null;
};

export const LAJUR_PELAN =
  'quiz_id, class_id, module1_start_at, course_end_at, emails_enabled, consent_text, consent_version, day_length_sec, updated_at';
export const LAJUR_PERSETUJUAN =
  'quiz_id, user_id, decision, consent_version, decided_at, withdrawn_at, unsubscribed_at';

export async function muatPelan(svc: SupaService, quizId: string): Promise<PelanPenuh | null> {
  const { data } = await svc.from('qm_solo_measure_plans').select(LAJUR_PELAN).eq('quiz_id', quizId).maybeSingle();
  return (data ?? null) as PelanPenuh | null;
}

export async function muatPersetujuan(svc: SupaService, quizId: string, userId: string): Promise<Persetujuan | null> {
  const { data } = await svc
    .from('qm_research_consents')
    .select(LAJUR_PERSETUJUAN)
    .eq('quiz_id', quizId)
    .eq('user_id', userId)
    .maybeSingle();
  return (data ?? null) as Persetujuan | null;
}

/**
 * Peserta perlu menanda kotak persetujuan (keputusan Boss Hariz, 28 Nov 2026):
 * setiap kuiz yang ada pelan memaparkan kotak tanda; jika pendidik tiada teks
 * sendiri, ayat lalai (i18n solo.consentDefault) dipapar oleh klien. Peserta
 * yang sudah ada baris lama tidak ditanya semula kecuali versi teks berubah.
 */
export function perluPersetujuan(pelan: PelanPenuh | null, p: Persetujuan | null): boolean {
  if (!pelan) return false;
  return !p || p.consent_version < pelan.consent_version;
}

/**
 * Kelas ini menghantar transkrip selepas T3 (transcript_after_followup).
 * Menentukan ayat transkrip pada kotak persetujuan dan e-mel T3. Ralat dibaca
 * sebagai mati: jangan janjikan transkrip yang mungkin tidak dihantar.
 */
export async function transkripSelepasT3(svc: SupaService, classId: string | null): Promise<boolean> {
  if (!classId) return false;
  const { data, error } = await svc
    .from('qm_class_transcript_settings')
    .select('transcript_after_followup')
    .eq('class_id', classId)
    .maybeSingle();
  if (error) console.error('[transkrip-t3] setting lookup failed:', error.message);
  return data?.transcript_after_followup === true;
}

/**
 * Data peserta boleh dieksport. Keputusan Boss Hariz (28 Nov 2026): semua
 * peserta dianggap bersetuju secara lalai. Tiada baris persetujuan = setuju.
 * Hanya penolakan eksplisit atau tarik diri mengecualikan peserta.
 */
export function bolehEksport(p: Persetujuan | null): boolean {
  if (!p) return true;
  return p.decision === 'agree' && !p.withdrawn_at;
}

/** Peserta boleh menerima e-mel kajian (lalai ya, kecuali berhenti langganan). */
export function bolehEmel(p: Persetujuan | null): boolean {
  return bolehEksport(p) && !p?.unsubscribed_at;
}

/** Peta persetujuan bagi satu kuiz (hanya peserta yang ada baris). */
export async function petaPersetujuan(svc: SupaService, quizId: string): Promise<Map<string, Persetujuan>> {
  const { data, error } = await svc.from('qm_research_consents').select(LAJUR_PERSETUJUAN).eq('quiz_id', quizId);
  if (error) throw new Error(`Consent lookup failed: ${error.message}`);
  return new Map(((data ?? []) as Persetujuan[]).map((p) => [p.user_id, p]));
}

/** Kod peserta tanpa nama untuk eksport: stabil bagi setiap kuiz, tidak boleh diterbalikkan. */
export function kodPeserta(quizId: string, userId: string): string {
  return 'P' + createHash('sha256').update(`kz-utt:${quizId}:${userId}`, 'utf8').digest('hex').slice(0, 10);
}

/**
 * Rekod T1, T2, T3 (masa selesai larian ujian) dan tarikh sertai kelas bagi
 * senarai pengguna. Pengguna tanpa rekod tetap dipulangkan dengan null.
 */
export async function muatRekodPeserta(
  svc: SupaService,
  quizId: string,
  classId: string | null,
  userIds: string[],
): Promise<Map<string, RekodPeserta>> {
  const peta = new Map<string, RekodPeserta>();
  for (const u of userIds) peta.set(u, { t1Selesai: null, t2Selesai: null, t3Selesai: null, sertai: null });
  if (userIds.length === 0) return peta;

  // Kelompok kecil: penapis .in() dengan 80+ UUID dibalas 502 oleh nginx.
  for (const potong of pecahId(userIds, SAIZ_KELOMPOK_ID)) {
    const { data: larian, error } = await svc
      .from('qm_solo_runs')
      .select('user_id, measure_point, finished_at')
      .eq('quiz_id', quizId)
      .eq('test_mode', true)
      .eq('status', 'finished')
      .in('user_id', potong);
    if (error) throw new Error(`Run lookup failed: ${error.message}`);
    for (const l of (larian ?? []) as { user_id: string; measure_point: TitikUkur; finished_at: string | null }[]) {
      const r = peta.get(l.user_id);
      const t = l.finished_at ? Date.parse(l.finished_at) : NaN;
      if (!r || !Number.isFinite(t)) continue;
      if (l.measure_point === 'T1') r.t1Selesai = t;
      else if (l.measure_point === 'T2') r.t2Selesai = t;
      else if (l.measure_point === 'T3') r.t3Selesai = t;
    }
    if (classId) {
      const { data: ahli, error: ahliErr } = await svc
        .from('qm_class_members')
        .select('user_id, joined_at')
        .eq('class_id', classId)
        .in('user_id', potong);
      if (ahliErr) throw new Error(`Membership lookup failed: ${ahliErr.message}`);
      for (const a of (ahli ?? []) as { user_id: string; joined_at: string | null }[]) {
        const r = peta.get(a.user_id);
        const t = a.joined_at ? Date.parse(a.joined_at) : NaN;
        if (r && Number.isFinite(t)) r.sertai = t;
      }
    }
  }
  return peta;
}

/**
 * Titik larian untuk peserta ini. Jika pautan e-mel meminta T2 atau T3 dan
 * tetingkap peserta itu sedang terbuka mengikut pelan, titik itu dipakai;
 * jika tidak, titik yang dibuka pendidik pada kuiz (Fasa 1).
 */
export async function titikUntukPeserta(
  svc: SupaService,
  kuiz: { id: string; class_id: string | null; measure_point: TitikUkur | null },
  userId: string,
  diminta: unknown,
  pelan: PelanPenuh | null,
): Promise<TitikUkur | null> {
  if ((diminta === 'T2' || diminta === 'T3') && pelan) {
    const rekod = (await muatRekodPeserta(svc, kuiz.id, pelan.class_id, [userId])).get(userId)!;
    if (titikTerbuka(pelan, rekod, diminta, Date.now())) return diminta;
  }
  return kuiz.measure_point;
}

export type UjianBerkesan = { ujian: boolean; titik: TitikUkur | null; pelan: PelanPenuh | null };

/** Titik susulan yang diminta oleh pautan e-mel, jika ada. */
export function titikSusulan(diminta: unknown): 'T2' | 'T3' | null {
  return diminta === 'T2' || diminta === 'T3' ? diminta : null;
}

/**
 * Adakah permintaan ini satu ujian, dan pada titik mana?
 *
 * - Kuiz dalam mod ujian (set_research_mode): sentiasa ujian.
 * - Kuiz biasa yang ada pelan pengukuran: ujian HANYA melalui pautan e-mel
 *   (?titik=T2 atau T3). Tanpa titik, kuiz berfungsi seperti biasa, jadi
 *   susulan boleh dihidupkan tanpa menutup kuiz kursus atau pautan LTI.
 *   Pautan e-mel di luar tetingkap peserta memulangkan titik null (belum
 *   dibuka) dan tidak pernah jatuh balik kepada larian biasa.
 */
export async function ujianBerkesan(
  svc: SupaService,
  kuiz: { id: string; class_id: string | null; test_mode: boolean; measure_point: TitikUkur | null },
  userId: string | null,
  diminta: unknown,
): Promise<UjianBerkesan> {
  const susulan = titikSusulan(diminta);
  if (!kuiz.test_mode && !susulan) return { ujian: false, titik: null, pelan: null };
  const pelan = await muatPelan(svc, kuiz.id);
  if (!kuiz.test_mode && !pelan) return { ujian: false, titik: null, pelan: null };
  const asas = kuiz.test_mode ? kuiz : { ...kuiz, measure_point: null };
  const titik = userId ? await titikUntukPeserta(svc, asas, userId, diminta, pelan) : asas.measure_point;
  return { ujian: true, titik, pelan };
}

/** Pratonton jadual e-mel sesuatu pelan bagi ahli kelas semasa. */
export async function pratontonSusulan(
  svc: SupaService,
  quizId: string,
  classId: string,
  pelan: PelanUkur,
  sekarang = Date.now(),
): Promise<RingkasanSusulan> {
  const { data: ahli, error } = await svc.from('qm_class_members').select('user_id').eq('class_id', classId);
  if (error) throw new Error(`Membership lookup failed: ${error.message}`);
  const pers = await petaPersetujuan(svc, quizId);
  const layak = ((ahli ?? []) as { user_id: string }[]).map((a) => a.user_id).filter((u) => bolehEmel(pers.get(u) ?? null));
  const rekod = await muatRekodPeserta(svc, quizId, classId, layak);
  const { data: log, error: logErr } = await svc.from('qm_research_followups').select('user_id, point, seq').eq('quiz_id', quizId);
  if (logErr) throw new Error(`Follow-up lookup failed: ${logErr.message}`);
  const sudah = new Set(((log ?? []) as { user_id: string; point: string; seq: number }[]).map((l) => kunciSusulan(l.user_id, l.point, l.seq)));
  return ringkasSusulan(pelan, layak.map((userId) => ({ userId, rekod: rekod.get(userId)! })), sudah, sekarang);
}
