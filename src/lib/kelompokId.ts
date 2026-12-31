/**
 * Bacaan Supabase bagi senarai id yang panjang.
 *
 * PostgREST memulangkan semula URL permintaan dalam pengepala balasan
 * Content-Location. Penapis `in.(...)` dengan kira-kira 80 UUID ke atas
 * menjadikan pengepala itu melebihi proxy_buffer_size nginx (4 KB), lalu
 * nginx membalas 502 "upstream sent too big header". Pecahkan id kepada
 * kelompok supaya setiap URL kekal jauh di bawah had itu.
 */
export const SAIZ_KELOMPOK_ID = 40;

export function pecahId(ids: readonly string[], saiz = SAIZ_KELOMPOK_ID): string[][] {
  const unik = Array.from(new Set(ids));
  const hasil: string[][] = [];
  for (let i = 0; i < unik.length; i += saiz) hasil.push(unik.slice(i, i + saiz));
  return hasil;
}

/**
 * Jalankan satu pertanyaan bagi setiap kelompok dan cantumkan barisnya.
 * Ralat pertama dipulangkan dengan `data: null`, sama seperti Supabase.
 * Susunan merentas kelompok TIDAK terjamin; pemanggil perlu menyusun semula.
 */
export async function bacaIkutId<T>(
  ids: readonly string[],
  baca: (kelompok: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const balasan = await Promise.all(pecahId(ids).map((k) => baca(k)));
  const gagal = balasan.find((b) => b.error);
  if (gagal) return { data: null, error: gagal.error };
  return { data: balasan.flatMap((b) => (b.data ?? []) as T[]), error: null };
}

/**
 * Bilangan baris bagi setiap halaman. PostgREST produksi memotong setiap
 * balasan pada 1000 baris tanpa ralat, jadi senarai penuh mesti berhalaman.
 */
export const SAIZ_HALAMAN = 1000;

/**
 * Baca semua halaman satu pertanyaan. `baca` mesti membina pertanyaan baharu
 * setiap kali dan menyusunnya dengan lajur UNIK di hujung (biasanya `id`),
 * jika tidak baris seri boleh berulang atau hilang antara halaman.
 * `had` null bermakna semua baris; `mula` ialah bilangan baris dilangkau.
 */
export async function bacaSemua<T>(
  baca: (dari: number, hingga: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  had: number | null = null,
  mula = 0,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const hasil: T[] = [];
  while (had === null || hasil.length < had) {
    const saiz = had === null ? SAIZ_HALAMAN : Math.min(SAIZ_HALAMAN, had - hasil.length);
    const dari = mula + hasil.length;
    const { data, error } = await baca(dari, dari + saiz - 1);
    if (error) return { data: null, error };
    const baris = (data ?? []) as T[];
    hasil.push(...baris);
    if (baris.length < saiz) break;
  }
  return { data: hasil, error: null };
}

/** Gabungan bacaIkutId dan bacaSemua: id berkelompok, setiap kelompok berhalaman. */
export function bacaSemuaIkutId<T>(
  ids: readonly string[],
  baca: (
    kelompok: string[],
    dari: number,
    hingga: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  return bacaIkutId<T>(ids, (k) => bacaSemua<T>((dari, hingga) => baca(k, dari, hingga)));
}

/** Argumen limit: nombor 1 ke atas dihormati; selain itu null (tiada had). */
export function hadPilihan(n: unknown): number | null {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : 0;
  return v >= 1 ? v : null;
}

/** Argumen offset: bilangan rekod dilangkau, lalai 0. */
export function mulaPilihan(n: unknown): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : 0;
  return Math.max(v, 0);
}

/** Potong senarai penuh kepada satu halaman bersama maklumat sambungan. */
export function halaman<T>(semua: readonly T[], had: number | null, mula: number) {
  const baris = semua.slice(mula, had === null ? undefined : mula + had);
  const hujung = mula + baris.length;
  const next_offset = baris.length > 0 && hujung < semua.length ? hujung : null;
  return { baris, total: semua.length, truncated: next_offset !== null, next_offset };
}

/** Buang baris berulang mengikut id dan susun terbaru dahulu. */
export function gabungTerbaru<T extends { id: string; created_at: string }>(baris: readonly T[]): T[] {
  const peta = new Map<string, T>();
  for (const b of baris) peta.set(b.id, b);
  return Array.from(peta.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
}
