/**
 * Pengumuman kelas (KZ-056): lapisan data pelayar.
 *
 * Semua akses melalui klien Supabase pelayar biasa (auth localStorage
 * `qm-auth`); keselamatan dijaga oleh RLS jadual `qm_class_announcements`
 * (migrasi 0088). Lajur dipilih secara eksplisit; jangan `select("*")`.
 *
 * Nama penulis datang daripada RPC `qm_list_class_educators` (pelajar yang
 * memanggilnya mendapat sifar baris dalam sesetengah keadaan), maka UI
 * sentiasa bersedia dengan fallback "Pendidik" (tiket bahagian B).
 */
import { supabase } from './supabase';

/** Lajur selamat: senarai eksplisit, tiada select("*"). */
const LAJUR = 'id, class_id, author_id, title, body, pinned, created_at, updated_at';

export interface Pengumuman {
  id: string;
  class_id: string;
  author_id: string | null;
  title: string | null;
  body: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface SenaraiPengumuman {
  senarai: Pengumuman[];
  /** Jumlah keseluruhan pengumuman kelas (untuk cip kiraan dan Muat lagi). */
  jumlah: number;
}

/** Awasan body baru disimpan pada pengumuman; hanya isi betul yang sah. */
const HAD_ISI = 2000;
/** Had tajuk mengikut semakan migrasi 0088. */
const HAD_TAJUK = 120;

/**
 * Senarai pengumuman kelas: dipin di atas, kemudian terbaru. `selepas`
 * ialah cap waktu `created_at` item terakhir yang sudah dimuatkan
 * (kurusor "Muat lagi").
 */
export async function senaraiPengumuman(
  classId: string,
  pilihan: { had?: number; selepas?: string } = {},
): Promise<SenaraiPengumuman> {
  const had = pilihan.had ?? 20;
  let q = supabase
    .from('qm_class_announcements')
    .select(LAJUR, { count: 'exact' })
    .eq('class_id', classId)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(had);
  if (pilihan.selepas) {
    q = q.lt('created_at', pilihan.selepas);
  }
  const { data, error, count } = await q;
  if (error) throw error;
  return {
    senarai: (data ?? []) as Pengumuman[],
    jumlah: count ?? (data ?? []).length,
  };
}

/** Cipta pengumuman baharu. Pemanggil mestilah pendidik kelas (RLS). */
export async function ciptaPengumuman(
  classId: string,
  isi: { title?: string; body: string; pinned?: boolean },
): Promise<Pengumuman> {
  const tajuk = (isi.title ?? '').trim();
  const badan = isi.body.trim();
  if (!badan) throw new Error('badan kosong');
  if (badan.length > HAD_ISI) throw new Error('badan terlalu panjang');
  if (tajuk.length > HAD_TAJUK) throw new Error('tajuk terlalu panjang');

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;
  if (!user) throw new Error('tidak log masuk');

  const { data, error } = await supabase
    .from('qm_class_announcements')
    .insert({
      class_id: classId,
      author_id: user.id,
      title: tajuk || null,
      body: badan,
      pinned: isi.pinned ?? false,
    })
    .select(LAJUR)
    .single();
  if (error) throw error;
  return data as Pengumuman;
}

/** Kemaskini pengumuman: hanya medan yang dihantar diubah. */
export async function kemaskiniPengumuman(
  id: string,
  isi: { title?: string; body?: string; pinned?: boolean },
): Promise<Pengumuman> {
  const medan: Record<string, unknown> = {};
  if (isi.title !== undefined) {
    const tajuk = isi.title.trim();
    if (tajuk.length > HAD_TAJUK) throw new Error('tajuk terlalu panjang');
    medan.title = tajuk || null;
  }
  if (isi.body !== undefined) {
    const badan = isi.body.trim();
    if (!badan) throw new Error('badan kosong');
    if (badan.length > HAD_ISI) throw new Error('badan terlalu panjang');
    medan.body = badan;
  }
  if (isi.pinned !== undefined) medan.pinned = isi.pinned;
  if (Object.keys(medan).length === 0) throw new Error('tiada medan');

  const { data, error } = await supabase
    .from('qm_class_announcements')
    .update(medan)
    .eq('id', id)
    .select(LAJUR)
    .single();
  if (error) throw error;
  return data as Pengumuman;
}

/** Padam pengumuman. Pemanggil mestilah pendidik, pemilik atau pentadbir. */
export async function padamPengumuman(id: string): Promise<void> {
  const { error } = await supabase
    .from('qm_class_announcements')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export interface PendidikRingkas {
  educator_id: string;
  display_name: string | null;
}

/**
 * Peta nama penulis kelas: educator_id -> display_name. Guna RPC sedia ada
 * `qm_list_class_educators` (panggilan dengan argumen bernama). Jika RPC
 * memulangkan kosong atau gagal, pulangkan peta kosong dan UI memaparkan
 * "Pendidik" (fallback tiket bahagian B).
 */
export async function petaNamaPenulis(classId: string): Promise<Map<string, string>> {
  try {
    const { data, error } = await supabase.rpc('qm_list_class_educators', {
      p_class: classId,
    });
    if (error || !data) return new Map();
    const peta = new Map<string, string>();
    for (const baris of (data ?? []) as PendidikRingkas[]) {
      if (baris?.educator_id && baris.display_name) {
        peta.set(baris.educator_id, baris.display_name);
      }
    }
    return peta;
  } catch {
    return new Map();
  }
}

export type SegmenTeks = { jenis: 'teks' | 'pautan'; nilai: string };

// URL http(s) sahaja. `javascript:` dan skema lain tidak padan dan kekal
// sebagai teks biasa. Regex ditulis secara literal supaya aksara aksen dan
// simbol dalam URL (tetapi bukan ruang putih) diterima.
const POLA_PAUTAN = /https?:\/\/[^\s]+/g;
// Tanda baca hujung ayat yang biasa melekat pada URL di hujung ayat
// tidak dianggap sebahagian pautan.
const TANDA_HUJUNG = /[.,;:!?)\]}'"]+$/;

/**
 * Pecahkan teks kepada segmen teks dan pautan supaya isi pengumuman boleh
 * dirender tanpa `dangerouslySetInnerHTML`. Pautan dirender dengan
 * `<a target="_blank" rel="noopener noreferrer">` oleh KadPengumuman.
 * Fungsi ini tulen dan diuji oleh scripts/selftest-kz056.ts.
 */
export function pecahPautan(teks: string): SegmenTeks[] {
  const hasil: SegmenTeks[] = [];
  if (!teks) return hasil;
  let cursor = 0;
  // Gelung exec klasik, bukan matchAll: matchAll memerlukan bendera
  // downlevelIteration di bawah target tsconfig semasa.
  const pola = new RegExp(POLA_PAUTAN.source, POLA_PAUTAN.flags);
  let padanan = pola.exec(teks);
  while (padanan !== null) {
    const indeks = padanan.index;
    if (indeks > cursor) {
      hasil.push({ jenis: 'teks', nilai: teks.slice(cursor, indeks) });
    }
    // Tanggalkan tanda baca hujung ayat daripada pautan; ia kembali sebagai
    // segmen teks supaya "Lihat https://kuizen.fun." tidak menelan noktah.
    const penuh = padanan[0];
    const hujung = TANDA_HUJUNG.exec(penuh);
    const nilai = hujung ? penuh.slice(0, penuh.length - hujung[0].length) : penuh;
    hasil.push({ jenis: 'pautan', nilai });
    if (hujung) hasil.push({ jenis: 'teks', nilai: hujung[0] });
    cursor = indeks + penuh.length;
    padanan = pola.exec(teks);
  }
  if (cursor < teks.length) {
    hasil.push({ jenis: 'teks', nilai: teks.slice(cursor) });
  }
  return hasil;
}
