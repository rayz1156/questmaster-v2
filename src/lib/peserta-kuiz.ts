/**
 * KZ-PQ: butiran peserta kuiz awam (kuiz tanpa kelas).
 *
 * Pengesahan e-mel/telefon dan pelolosan CSV disimpan di SATU fail supaya
 * laluan join Live, laluan start Solo, laluan eksport CSV dan selftest
 * memanggil fungsi yang sama. Logik ini TIDAK disalin ke tempat lain.
 *
 * Tiada kebergantungan baharu; fail ini tulen (boleh diuji dengan npx tsx).
 */

/** E-mel sah (format longgar yang mencukupi: ada @ dan domain bertitik). */
const RE_EMEL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Telefon format longgar (tiket KZ-PQ): digit, +, ruang, sengkang, 8 hingga
 * 20 aksara. Bermula dengan digit atau + sahaja supaya ruang awal ditolak.
 */
const RE_TELEFON = /^[+]?[0-9][0-9 +\-]{6,19}$/;

/** Sahkan dan bersihkan e-mel; null bila tidak sah. */
export function sahEmel(nilai: unknown): string | null {
  if (typeof nilai !== 'string') return null;
  const v = nilai.trim().toLowerCase();
  if (v.length < 6 || v.length > 254) return null;
  return RE_EMEL.test(v) ? v : null;
}

/** Sahkan dan bersihkan nombor telefon; null bila tidak sah. */
export function sahTelefon(nilai: unknown): string | null {
  if (typeof nilai !== 'string') return null;
  const v = nilai.trim();
  if (v.length < 8 || v.length > 20) return null;
  return RE_TELEFON.test(v) ? v : null;
}

/** Null jika kosong, false jika diisi tetapi formatnya salah. */
export function whatsappPilihan(nilai: unknown): string | null | false {
  if (nilai == null || (typeof nilai === 'string' && !nilai.trim())) return null;
  return sahTelefon(nilai) ?? false;
}

/**
 * Pelolosan sel CSV (RFC 4180) + cegah suntikan formula (tiket KZ-PQ):
 * sel yang bermula dengan = + - @ atau TAB/CR diawali petikan tunggal
 * supaya Excel tidak menilainya sebagai formula. Petikan digandakan dan
 * sel yang mengandungi koma, petikan atau baris baharu dibungkus petikan.
 */
export function escapeCsvSel(nilai: unknown): string {
  let s = nilai === null || nilai === undefined ? '' : String(nilai);
  if (/^(?:[\t\r\n]|\s*[=+\-@])/.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/** Bina satu baris CSV daripada nilai sel, setiap satu diloloskan. */
export function barisCsv(nilai: unknown[]): string {
  return nilai.map(escapeCsvSel).join(',');
}

export const PILIH_MARKAH_PESERTA = 'qm_live_players(score), qm_solo_runs(score), qm_arena_players(score, qm_arena_sessions(code))';

export interface MarkahPeserta {
  qm_live_players: { score: number } | null;
  qm_solo_runs: { score: number } | null;
  qm_arena_players: { score: number; qm_arena_sessions: { code: string } | null } | null;
}

export function markahPeserta(r: MarkahPeserta): number | null {
  return r.qm_live_players?.score ?? r.qm_solo_runs?.score ?? r.qm_arena_players?.score ?? null;
}
