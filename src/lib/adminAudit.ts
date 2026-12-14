// adminAudit.ts
// Pemformat log audit ruang kerja admin (V2-011a). Fungsi tulen tanpa
// sambungan pangkalan data. Teks paparan Bahasa Inggeris mengikut keputusan
// istilah antara muka (Quiz, bukan Kuiz). Fungsi di sini tidak pernah melontar.

export type AuditTone = 'neutral' | 'good' | 'warn' | 'danger';

export interface AuditLabel {
  label: string;
  tone: AuditTone;
}

// Tindakan sedia ada dalam produksi serta tindakan baharu migrasi 0047.
const LABELS: Record<string, AuditLabel> = {
  'lti.admin.platform.create': { label: 'LTI platform added', tone: 'good' },
  'lti.admin.platform.edit': { label: 'LTI platform edited', tone: 'neutral' },
  'lti.admin.platform.approve': { label: 'LTI platform approved', tone: 'good' },
  'lti.admin.platform.deactivate': { label: 'LTI platform deactivated', tone: 'warn' },
  'lti.admin.context.link': { label: 'LTI course link changed', tone: 'neutral' },
  'lti.admin.topic.validity': { label: 'LTI topic validity changed', tone: 'neutral' },
  'lti.urus.nyahpaut': { label: 'LTI user unlinked', tone: 'warn' },
  'lti.urus.padanan.lulus': { label: 'LTI match approved', tone: 'good' },
  'lti.urus.padanan.tolak': { label: 'LTI match rejected', tone: 'warn' },
  'lti.urus.skor.hantar_semula': { label: 'LTI score resent', tone: 'neutral' },
  'lti.urus.padam_data': { label: 'LTI user data erased', tone: 'warn' },
  user_suspend: { label: 'Suspended account', tone: 'danger' },
  user_unsuspend: { label: 'Restored account', tone: 'good' },
  suspend: { label: 'Suspended account', tone: 'danger' },
  unsuspend: { label: 'Restored account', tone: 'good' },
  role_change: { label: 'Changed role', tone: 'warn' },
  set_plan: { label: 'Changed plan', tone: 'warn' },
  set_class_limits: { label: 'Changed class limits', tone: 'neutral' },
  approve: { label: 'Approved educator', tone: 'good' },
  unapprove: { label: 'Revoked approval', tone: 'warn' },
  delete_user: { label: 'Deleted user', tone: 'danger' },
  verify_email_manual: { label: 'Verified email', tone: 'good' },
  verify_email_manual_and_approve: { label: 'Verified email and approved', tone: 'good' },
  enable_capability: { label: 'Enabled upload', tone: 'neutral' },
  disable_capability: { label: 'Disabled upload', tone: 'neutral' },
  class_edit: { label: 'Edited class', tone: 'neutral' },
  class_delete: { label: 'Deleted class', tone: 'danger' },
  team_edit: { label: 'Edited team', tone: 'neutral' },
  team_delete: { label: 'Deleted team', tone: 'danger' },
  challenge_points: { label: 'Changed points', tone: 'warn' },
  moderation_override: { label: 'Overrode review', tone: 'warn' },
  password_reset_sent: { label: 'Sent password reset', tone: 'neutral' },
  users_export: { label: 'Exported users', tone: 'warn' },
  members_export: { label: 'Exported class members', tone: 'warn' },
  // V2-014a: eksport CSV Insights oleh laluan (pemilik, educator, admin).
  insights_export: { label: 'Exported class insights', tone: 'warn' },
  hunt_status: { label: 'Changed activity status', tone: 'neutral' },
  class_archive: { label: 'Archived class', tone: 'neutral' },
  class_unarchive: { label: 'Restored class', tone: 'good' },
  // V2-016a: galeri templat sijil Kuizen oleh admin (laluan
  // /api/admin/certificate-gallery, audit ditulis pelayan).
  certificate_gallery_create: { label: 'Created gallery template', tone: 'good' },
  certificate_gallery_update: { label: 'Updated gallery template', tone: 'neutral' },
  certificate_gallery_delete: { label: 'Deleted gallery template', tone: 'danger' },
};

// Versi BM bagi label paparan (KZ-043). Kunci sama dengan LABELS.
const LABELS_MS: Record<string, AuditLabel> = {
  'lti.admin.platform.create': { label: 'Platform LTI ditambah', tone: 'good' },
  'lti.admin.platform.edit': { label: 'Platform LTI disunting', tone: 'neutral' },
  'lti.admin.platform.approve': { label: 'Platform LTI diluluskan', tone: 'good' },
  'lti.admin.platform.deactivate': { label: 'Platform LTI dinyahaktifkan', tone: 'warn' },
  'lti.admin.context.link': { label: 'Pautan kursus LTI diubah', tone: 'neutral' },
  'lti.admin.topic.validity': { label: 'Tempoh sah topik LTI diubah', tone: 'neutral' },
  'lti.urus.nyahpaut': { label: 'Pengguna LTI dinyahpaut', tone: 'warn' },
  'lti.urus.padanan.lulus': { label: 'Padanan LTI diluluskan', tone: 'good' },
  'lti.urus.padanan.tolak': { label: 'Padanan LTI ditolak', tone: 'warn' },
  'lti.urus.skor.hantar_semula': { label: 'Skor LTI dihantar semula', tone: 'neutral' },
  'lti.urus.padam_data': { label: 'Data LTI pengguna dipadam', tone: 'warn' },
  user_suspend: { label: 'Akaun digantung', tone: 'danger' },
  user_unsuspend: { label: 'Akaun dipulihkan', tone: 'good' },
  suspend: { label: 'Akaun digantung', tone: 'danger' },
  unsuspend: { label: 'Akaun dipulihkan', tone: 'good' },
  role_change: { label: 'Menukar peranan', tone: 'warn' },
  set_plan: { label: 'Menukar pelan', tone: 'warn' },
  set_class_limits: { label: 'Menukar had kelas', tone: 'neutral' },
  approve: { label: 'Meluluskan pendidik', tone: 'good' },
  unapprove: { label: 'Menarik kelulusan', tone: 'warn' },
  delete_user: { label: 'Memadam pengguna', tone: 'danger' },
  verify_email_manual: { label: 'Menyahkan e-mel', tone: 'good' },
  verify_email_manual_and_approve: { label: 'Menyahkan e-mel dan meluluskan', tone: 'good' },
  enable_capability: { label: 'Membenarkan muat naik', tone: 'neutral' },
  disable_capability: { label: 'Menyahbenarkan muat naik', tone: 'neutral' },
  class_edit: { label: 'Menyunting kelas', tone: 'neutral' },
  class_delete: { label: 'Memadam kelas', tone: 'danger' },
  team_edit: { label: 'Menyunting pasukan', tone: 'neutral' },
  team_delete: { label: 'Memadam pasukan', tone: 'danger' },
  challenge_points: { label: 'Menukar mata', tone: 'warn' },
  moderation_override: { label: 'Membatalkan semakan', tone: 'warn' },
  password_reset_sent: { label: 'Menghantar set semula kata laluan', tone: 'neutral' },
  users_export: { label: 'Mengeksport pengguna', tone: 'warn' },
  members_export: { label: 'Mengeksport ahli kelas', tone: 'warn' },
  insights_export: { label: 'Mengeksport insight kelas', tone: 'warn' },
  hunt_status: { label: 'Menukar status aktiviti', tone: 'neutral' },
  class_archive: { label: 'Mengarkib kelas', tone: 'neutral' },
  class_unarchive: { label: 'Memulihkan kelas', tone: 'good' },
  certificate_gallery_create: { label: 'Mencipta templat galeri', tone: 'good' },
  certificate_gallery_update: { label: 'Mengemas kini templat galeri', tone: 'neutral' },
  certificate_gallery_delete: { label: 'Memadam templat galeri', tone: 'danger' },
};

export function labelTindakan(action: string, bahasa: 'en' | 'ms' = 'en'): AuditLabel {
  const dikenali = (bahasa === 'ms' ? LABELS_MS : LABELS)[action];
  if (dikenali) return dikenali;
  // Tindakan tidak dikenali: snake_case menjadi ayat, tone neutral.
  const ayat = action.replace(/_/g, ' ').trim();
  const label = ayat.length === 0 ? '' : ayat.charAt(0).toUpperCase() + ayat.slice(1);
  return { label, tone: 'neutral' };
}

// Nilai kepada rentetan untuk lajur bezaAudit: null dan undefined menjadi
// "(none)" / "(tiada)", objek dan tatasusunan diJSONkan, selebihnya dipaparkan terus.
function nilaiKepadaTeks(nilai: unknown, bahasa: 'en' | 'ms' = 'en'): string {
  if (nilai === null || nilai === undefined) return bahasa === 'ms' ? '(tiada)' : '(none)';
  if (typeof nilai === 'object') return JSON.stringify(nilai);
  return String(nilai);
}

function objekBiasa(nilai: unknown): Record<string, unknown> | null {
  if (nilai === null || typeof nilai !== 'object' || Array.isArray(nilai)) return null;
  return nilai as Record<string, unknown>;
}

export interface AuditBeza {
  key: string;
  before: string;
  after: string;
}

// Membaca meta.before dan meta.after, kesatuan kunci tersusun. Meta tanpa
// before/after (bukan objek) menghasilkan senarai kosong. Tidak pernah melontar.
export function bezaAudit(meta: unknown, bahasa: 'en' | 'ms' = 'en'): AuditBeza[] {
  try {
    const punca = objekBiasa(meta);
    if (!punca) return [];
    const sebelum = objekBiasa(punca['before']);
    const selepas = objekBiasa(punca['after']);
    if (!sebelum && !selepas) return [];
    const kunci = Array.from(new Set([
      ...Object.keys(sebelum || {}),
      ...Object.keys(selepas || {}),
    ])).sort();
    return kunci.map((key) => ({
      key,
      before: nilaiKepadaTeks(sebelum ? sebelum[key] : undefined, bahasa),
      after: nilaiKepadaTeks(selepas ? selepas[key] : undefined, bahasa),
    }));
  } catch {
    return [];
  }
}

// Alasan tindakan yang disimpan dalam meta.reason oleh RPC 0047.
export function alasanAudit(meta: unknown): string | null {
  try {
    const punca = objekBiasa(meta);
    const alasan = punca ? punca['reason'] : undefined;
    if (typeof alasan === 'string') return alasan;
    return null;
  } catch {
    return null;
  }
}

/* =========================================================
 * Penapis log audit (V2-011c)
 * ========================================================= */

/** Baris qm_audit_log sebagaimana dipulangkan adminListAuditLogPaged. */
export interface BarisAudit {
  id: number;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  meta: unknown;
  created_at: string;
}

/** Tempoh penapis Period pada halaman Audit. */
export type PeriodAudit = '24h' | '7d' | '30d' | 'all';

/** Jam tempoh setiap pilihan Period, 'all' bermakna tanpa had. */
export const JAM_PERIOD: Record<PeriodAudit, number | null> = {
  '24h': 24,
  '7d': 7 * 24,
  '30d': 30 * 24,
  all: null,
};

/**
 * Tarikh mula (ISO) untuk penapis Period; null bermakna semua masa.
 * Masa rujukan boleh disuntik untuk ujian.
 */
export function mulaPeriod(period: PeriodAudit, nowMs?: number): string | null {
  const jam = JAM_PERIOD[period];
  if (jam === null) return null;
  const kini = typeof nowMs === 'number' ? nowMs : Date.now();
  return new Date(kini - jam * 3_600_000).toISOString();
}

/**
 * Padanan satu baris terhadap tempoh Period. Baris rosak tarikh tidak
 * dipapar bila tempoh aktif (paling selamat: jangan tunjuk entri lama
 * yang tidak boleh dibanding).
 */
export function padanPeriod(r: BarisAudit, period: PeriodAudit, nowMs?: number): boolean {
  const mula = mulaPeriod(period, nowMs);
  if (mula === null) return true;
  const t = new Date(r.created_at).getTime();
  if (Number.isNaN(t)) return false;
  return t >= new Date(mula).getTime();
}

/** Ringkasan alasan untuk lajur Reason: satu baris, dipotong. */
export function ringkasAlasan(meta: unknown, max = 80): string {
  const alasan = alasanAudit(meta);
  if (!alasan) return '-';
  if (alasan.length <= max) return alasan;
  const ruang = alasan.lastIndexOf(' ', max);
  return (ruang > max * 0.5 ? alasan.slice(0, ruang) : alasan.slice(0, max)) + '...';
}

/**
 * Peta nama sasaran audit yang dibina halaman daripada profil, kelas,
 * aktiviti, challenge dan pasukan. Semua medan pilihan supaya halaman
 * boleh menghantar peta separa apabila satu sumber gagal dimuat.
 */
export interface PetaSasaranAudit {
  profil?: Record<string, string | null>;
  kelas?: Record<string, string | null>;
  hunt?: Record<string, string | null>;
  /** challenge_id -> tajuk; digunakan juga untuk pautan butiran aktiviti. */
  challenge?: Record<string, string | null>;
  /** challenge_id -> hunt_id untuk membina pautan. */
  challengeHunt?: Record<string, string>;
  team?: Record<string, string | null>;
}

export interface SasaranAudit {
  /** Nama sasaran jika dapat dipetakan, jika tidak null. */
  nama: string | null;
  /** Jenis sasaran untuk paparan: "User", "Class", "Activity", dsb. */
  jenis: string;
  /** Id dipendekkan kepada 8 aksara untuk fon mono kecil. */
  idPendek: string;
  /** Pautan butiran jika jenis sasaran ada halaman butiran admin. */
  href: string | null;
}

// Label jenis sasaran versi BM (KZ-043). Kunci = target_type kecil.
const JENIS_MS: Record<string, string> = {
  profile: 'Pengguna',
  user: 'Pengguna',
  class: 'Kelas',
  hunt: 'Aktiviti',
  activity: 'Aktiviti',
  challenge: 'Cabaran',
  team: 'Pasukan',
  submission: 'Hantaran',
  certificate_library: 'Templat galeri',
};

/** Label jenis sasaran daripada target_type log; BM mengikut glosari KZ-043. */
export function jenisSasaran(targetType: string | null | undefined, bahasa: 'en' | 'ms' = 'en'): string {
  const t = String(targetType || '').toLowerCase();
  if (bahasa === 'ms') {
    const dikenali = JENIS_MS[t];
    if (dikenali) return dikenali;
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Sasaran';
  }
  if (t === 'profile' || t === 'user') return 'User';
  if (t === 'class') return 'Class';
  if (t === 'hunt' || t === 'activity') return 'Activity';
  if (t === 'challenge') return 'Challenge';
  if (t === 'team') return 'Team';
  if (t === 'submission') return 'Submission';
  // V2-016a: item galeri templat sijil (qm_certificate_library).
  if (t === 'certificate_library') return 'Gallery template';
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Target';
}

/**
 * Paparan sasaran satu baris audit: nama dipetakan daripada peta jika
 * boleh; jika tidak, jenis sasaran dengan id 8 aksara. Pautan dibina
 * hanya untuk sasaran yang ada halaman butiran admin. UUID penuh tidak
 * pernah dipaparkan sebagai nama.
 */
export function sasaranAudit(
  r: BarisAudit,
  peta: PetaSasaranAudit,
  bahasa: 'en' | 'ms' = 'en',
): SasaranAudit {
  const id = r.target_id || '';
  const jenis = jenisSasaran(r.target_type, bahasa);
  const idPendek = id ? id.slice(0, 8) : '';
  const t = String(r.target_type || '').toLowerCase();
  let nama: string | null = null;
  let href: string | null = null;
  if (t === 'profile' || t === 'user') {
    nama = (peta.profil?.[id] || '').trim() || null;
    href = id ? `/admin/users/${id}` : null;
  } else if (t === 'class') {
    nama = (peta.kelas?.[id] || '').trim() || null;
    href = id ? `/admin/classes/${id}` : null;
  } else if (t === 'hunt' || t === 'activity') {
    nama = (peta.hunt?.[id] || '').trim() || null;
    href = id ? `/admin/hunts/${id}` : null;
  } else if (t === 'challenge') {
    nama = (peta.challenge?.[id] || '').trim() || null;
    const huntId = peta.challengeHunt?.[id];
    href = huntId ? `/admin/hunts/${huntId}` : null;
  } else if (t === 'team') {
    nama = (peta.team?.[id] || '').trim() || null;
  }
  return { nama, jenis, idPendek, href };
}

/**
 * Carian sasaran di klien terhadap senarai yang sudah dimuat: id penuh,
 * id pendek, nama sasaran, nama pelaku atau nama kelas/pengguna dalam
 * teks paparan. Tidak peka huruf besar.
 */
export function padanCarianSasaran(
  r: BarisAudit,
  q: string,
  peta: PetaSasaranAudit,
  namaPelaku: Record<string, string | null>,
  bahasa: 'en' | 'ms' = 'en',
): boolean {
  const jarum = q.trim().toLowerCase();
  if (!jarum) return true;
  if (r.target_id && r.target_id.toLowerCase().includes(jarum)) return true;
  if (r.target_id && r.target_id.slice(0, 8).toLowerCase().includes(jarum)) return true;
  const sasaran = sasaranAudit(r, peta, bahasa);
  if (sasaran.nama && sasaran.nama.toLowerCase().includes(jarum)) return true;
  if (jenisSasaran(r.target_type, bahasa).toLowerCase().includes(jarum)) return true;
  const pelaku = r.actor_id ? (namaPelaku[r.actor_id] || '').trim() : '';
  if (pelaku && pelaku.toLowerCase().includes(jarum)) return true;
  return false;
}

/**
 * Susunan tindakan untuk pilihan Action: hanya tindakan yang betul-betul
 * wujud dalam baris yang dimuat, menaik mengikut abjad.
 */
export function senaraiTindakan(rows: BarisAudit[]): string[] {
  return Array.from(new Set(rows.map((r) => r.action).filter(Boolean))).sort();
}

/**
 * Id pelaku yang wujud dalam baris, menaik mengikut abjad; halaman peta
 * nama pelaku daripada adminListProfiles untuk pilihan Actor.
 */
export function senaraiPelaku(rows: BarisAudit[]): string[] {
  return Array.from(new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x))).sort();
}