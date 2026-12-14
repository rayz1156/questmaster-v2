/**
 * KZ-LTI-G2: skop akses halaman urus LTI (T12).
 *
 * Pentadbir melihat semua. Pemilik kelas dan ko-pendidik yang sudah menerima jemputan
 * hanya melihat baris konteks yang dipautkan ke kelas mereka.
 * Modul ini tanpa import supaya boleh diuji terus (scripts/selftest-lti-skop.ts).
 */

export type Skop = { pentadbir: boolean; kelas: string[] };

export type ProfilSkop = { role: string | null; approved: boolean | null; suspended: boolean | null } | null;
export type KelasMilik = { id: string; owner_id: string | null };
export type Jemputan = { class_id: string; educator_id: string; accepted_at: string | null };

/** Kelas yang boleh diurus oleh bukan pentadbir. */
export function kelasDiurus(userId: string, milik: KelasMilik[], jemputan: Jemputan[]): string[] {
  return Array.from(new Set([
    ...milik.filter((k) => k.owner_id === userId).map((k) => k.id),
    ...jemputan.filter((j) => j.educator_id === userId && j.accepted_at !== null).map((j) => j.class_id),
  ]));
}

/** null: tiada akses langsung (participant, akaun digantung, pendidik tanpa kelas). */
export function binaSkop(
  userId: string,
  pentadbirAktif: boolean,
  profil: ProfilSkop,
  milik: KelasMilik[],
  jemputan: Jemputan[],
): Skop | null {
  if (pentadbirAktif) return { pentadbir: true, kelas: [] };
  if (!profil || profil.suspended || !profil.approved || profil.role !== 'educator') return null;
  const kelas = kelasDiurus(userId, milik, jemputan);
  return kelas.length ? { pentadbir: false, kelas } : null;
}

export type Jenis = 'pautan' | 'padanan' | 'skor';
export type Tindakan = 'nyahpaut' | 'padam_data' | 'lulus' | 'tolak' | 'hantar_semula';
export type Sasaran = {
  /** Kelas setiap konteks yang disentuh. null: konteks belum dipautkan. */
  kelas: (string | null)[];
  akaun_pentadbir: boolean;
  /** S2, padanan sahaja: calon bukan peserta dan bukan pendidik kelas itu. */
  calon_terhad?: boolean;
  status: string;
};

export function dalamSkop(skop: Skop, kelas: (string | null)[]): boolean {
  return skop.pentadbir || kelas.some((k) => k !== null && skop.kelas.includes(k));
}

/** Tindakan yang mengubah pautan memerlukan semua konteksnya berada dalam skop. */
export function dibenarkan(skop: Skop, tindakan: Tindakan, sasaran: Sasaran): boolean {
  if (skop.pentadbir) return true;
  if (tindakan === 'padam_data') return false;
  if (tindakan === 'hantar_semula') return dalamSkop(skop, sasaran.kelas);
  const semua = sasaran.kelas.length > 0 && sasaran.kelas.every((k) => k !== null && skop.kelas.includes(k));
  if (!semua) return false;
  // S2: lulus hanya jika SQL mengesahkan calon tidak terhad (tiada nilai dianggap terhad).
  if (tindakan === 'lulus' && sasaran.calon_terhad !== false) return false;
  // Akaun admin dan superadmin: hanya pentadbir boleh meluluskan atau membuang pautan.
  // Menolak padanan yang masih menunggu tidak menyentuh akaun, jadi dibenarkan.
  return !sasaran.akaun_pentadbir || (tindakan === 'tolak' && sasaran.status === 'menunggu');
}

/** Penapis kelas untuk senarai. null: semua (pentadbir sahaja). 'larang': di luar skop. */
export function kelasSenarai(skop: Skop, diminta: string | null): string[] | null | 'larang' {
  if (diminta) return skop.pentadbir || skop.kelas.includes(diminta) ? [diminta] : 'larang';
  return skop.pentadbir ? null : skop.kelas;
}

export function topengEmel(emel: string | null | undefined): string | null {
  if (!emel) return null;
  const at = emel.lastIndexOf('@');
  return at < 1 ? '***' : `${emel[0]}***${emel.slice(at)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidSah = (nilai: string): boolean => UUID.test(nilai);

/** Semakan bersama semua laluan yang mengubah satu baris. Status HTTP selain 200 bermaksud berhenti. */
export async function semakTindakan(
  skop: Skop | null,
  tindakan: Tindakan,
  id: string,
  sasaran: (jenis: Jenis, id: string) => Promise<Sasaran | null>,
): Promise<200 | 400 | 403 | 404> {
  if (!skop) return 403;
  if (!uuidSah(id)) return 400;
  if (tindakan === 'padam_data' && !skop.pentadbir) return 403;
  const jenis: Jenis = tindakan === 'hantar_semula' ? 'skor'
    : tindakan === 'lulus' || tindakan === 'tolak' ? 'padanan' : 'pautan';
  const s = await sasaran(jenis, id);
  if (!s) return 404;
  return dibenarkan(skop, tindakan, s) ? 200 : 403;
}
