export type Bahasa = 'ms' | 'en';
export type ModHantar = 'with_certificate' | 'separate' | 'certificate_only';

export type Kerangka = {
  id: string; code: string; name_ms: string; name_en: string; reference_text: string | null;
  reference_required: boolean; is_default: boolean; is_active: boolean;
};
export type Tahap = {
  id: string; framework_id: string; level_no: number; name_ms: string; name_en: string;
  description_ms: string | null; description_en: string | null;
};
export type Tetapan = {
  class_id: string; framework_id: string; threshold_pct: number;
  pre_hunt_id: string | null; post_hunt_id: string | null;
  pre_quiz_id: string | null; post_quiz_id: string | null;
  course_hours: number | null; organizer_name: string | null;
  delivery_mode: ModHantar; default_lang: Bahasa;
};
export type Cabaran = {
  id: string; huntId: string; title: string; points: number;
  label?: string; levels: { no: number; name: string }[];
};
export type Hantaran = {
  challengeId: string; userId: string | null; teamId: string | null; status: string;
};
export type Kemahiran = {
  level: number; levelName: string; label: string; pct: number; achieved: boolean;
};
export type Bukti = { title: string; score?: number; maxScore?: number; feedback?: string };
export type Ukuran = { earned: number; total: number };
export type Katalog = {
  id: string; name: string; framework_id: string; target_level_no: number;
  skill_keywords: string[]; description: string | null; registration_url: string;
  hrdc_claimable: boolean; is_active: boolean; sort_order: number;
};
export type Cadangan = { course: Katalog; reason: string };
export type Sorotan =
  | { kind: 'growth'; points: number }
  | { kind: 'challenges'; completed: number; total: number }
  | { kind: 'hours'; hours: number }
  | { kind: 'rank'; rank: number; total: number };
export type DataTranskrip = {
  participantName: string; courseName: string; courseDate: string; organizer: string | null;
  instructors: string[]; frameworkName: string; reference: string | null;
  lang: Bahasa; skills: Kemahiran[]; highlights: Sorotan[]; evidence: Bukti[];
  recommendations: Cadangan[];
};
export type RekodTranskrip = {
  id: string; class_id: string; participant_id: string; certificate_id: string | null;
  data: DataTranskrip; lang: Bahasa; pdf_path: string; public_token: string;
  public_revoked_at: string | null; manage_token: string; generated_at: string;
};
export const MOD_HANTAR = ['with_certificate', 'separate', 'certificate_only'] as const;

