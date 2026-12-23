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

/** Buang baris berulang mengikut id dan susun terbaru dahulu. */
export function gabungTerbaru<T extends { id: string; created_at: string }>(baris: readonly T[]): T[] {
  const peta = new Map<string, T>();
  for (const b of baris) peta.set(b.id, b);
  return Array.from(peta.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
}
