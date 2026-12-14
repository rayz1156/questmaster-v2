export const PANJANG_MAKSIMUM_KOD_TOPIK = 64;

export function hurufBesarKodTopik(teks: string): string {
  return teks.replace(/[a-z]/g, (huruf) => huruf.toUpperCase());
}

/** Nilai null mengosongkan kod. Nilai undefined menandakan input tidak sah. */
export function normalisasiKodTopik(input: unknown): string | null | undefined {
  if (input === null) return null;
  if (typeof input !== 'string') return undefined;
  const kod = hurufBesarKodTopik(input.trim());
  if (!kod) return null;
  return kod.length <= PANJANG_MAKSIMUM_KOD_TOPIK && /^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(kod)
    ? kod : undefined;
}

export function kodTopikPendua(ralat: unknown): boolean {
  if (!ralat || typeof ralat !== 'object' || !('code' in ralat) || !('message' in ralat)) {
    return false;
  }
  return ralat.code === '23505' && typeof ralat.message === 'string'
    && /"(qm_live_quizzes_kelas_topik_uidx|qm_hunts_kelas_topik_uidx)"/.test(ralat.message);
}
