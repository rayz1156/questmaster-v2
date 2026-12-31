/**
 * KZ-TRK-T3: pengiraan tulen transkrip pencapaian (versi 2).
 *
 * Sumber: jawapan Live Quiz dan larian T3. `score` tidak pernah digunakan,
 * kerana ia mengandungi bonus kelajuan. Mod lumba mengulang soalan, jadi
 * hanya jawapan pertama bagi setiap soalan unik dikira.
 */
import type { DataPencapaian, Penilaian, Susulan } from './jenis';

export type SesiKuiz = {
  id: string; quiz_id: string; status: string; current_index: number; game_mode: string;
  created_at: string; question_started_at: string | null;
};
export type PemainKuiz = { id: string; session_id: string; user_id: string | null };
export type JawapanKuiz = {
  session_id: string; player_id: string; question_id: string; is_correct: boolean; attempt: number; created_at: string;
};
export type LarianT3 = { quiz_id: string; correct: number; question_ids: string[]; finished_at: string };

const SEHARI = 86_400_000;
const RE_UPSI = /\b(?:UPSI|Universiti Pendidikan Sultan Idris|Sultan Idris Education University)\b/gi;

/**
 * Transkrip tidak boleh memaparkan nama UPSI (keputusan Boss Hariz). Nama itu
 * dibuang daripada medan, atau diganti dalam tajuk supaya ayatnya kekal lengkap.
 * Nama kelas dan kuiz dalam Kuizen tidak diubah.
 */
export function tanpaUpsi(teks: string, ganti = ''): string {
  if (teks.search(RE_UPSI) < 0) return teks;
  return teks.replace(RE_UPSI, ganti).replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/\s+([,:;)])/g, '$1')
    .replace(/([,:;])(?:\s*[,:;])+/g, '$1').replace(/^[\s,:;|·-]+|[\s,:;|·-]+$/g, '');
}

export const MAKS_AKTIVITI = 6;

export function peratusBulat(p: { correct: number; total: number }): number {
  return p.total > 0 ? Math.round(100 * Math.min(1, Math.max(0, p.correct / p.total))) : 0;
}

/** Peringkat daripada peratus yang sudah dibundarkan, supaya sepadan dengan angka yang dicetak. */
export function peringkat(pct: number): 'Cemerlang' | 'Baik' | 'Memuaskan' | 'Disertai' {
  return pct >= 80 ? 'Cemerlang' : pct >= 70 ? 'Baik' : pct >= 50 ? 'Memuaskan' : 'Disertai';
}

export const tarikhKL = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(iso));

/** Sesi tamat, atau sesi yang tidak ditutup hos selepas 24 jam. Lobi tidak dikira. */
export function sesiDikira(s: SesiKuiz, sekarang: number): boolean {
  if (s.status === 'ended') return true;
  return s.status !== 'lobby' && sekarang - Date.parse(s.question_started_at ?? s.created_at) >= SEHARI;
}

/**
 * Penyebut ialah soalan yang DIMAINKAN dalam sesi, bukan yang dijawab
 * peserta. Mod lumba dan bos tiada indeks bersama, jadi soalan unik yang
 * dijawab oleh sesiapa dikira.
 */
export function kiraKuiz(
  userId: string, sesi: SesiKuiz[], pemain: PemainKuiz[], jawapan: JawapanKuiz[],
  tajuk: Map<string, string>, sekarang: number,
): { assessments: Penilaian[]; held: number } {
  const terbaik = new Map<string, Penilaian & { masa: string }>();
  const diadakan = new Set<string>();
  for (const s of sesi) {
    if (!sesiDikira(s, sekarang)) continue;
    const ahli = pemain.filter(p => p.session_id === s.id);
    const semua = jawapan.filter(j => j.session_id === s.id);
    if (!ahli.length || !semua.length) continue;
    diadakan.add(s.quiz_id);
    const saya = new Set(ahli.filter(p => p.user_id === userId).map(p => p.id));
    const pertama = new Map<string, JawapanKuiz>();
    for (const j of semua) {
      if (!saya.has(j.player_id)) continue;
      const lama = pertama.get(j.question_id);
      const awal = !lama || j.created_at < lama.created_at ||
        (j.created_at === lama.created_at && j.attempt < lama.attempt);
      if (awal) pertama.set(j.question_id, j);
    }
    if (!pertama.size) continue;
    const unik = new Set(semua.map(j => j.question_id)).size;
    const item = {
      quizId: s.quiz_id, title: tajuk.get(s.quiz_id) ?? 'Kuiz', date: tarikhKL(s.created_at), masa: s.created_at,
      correct: Array.from(pertama.values()).filter(j => j.is_correct).length,
      total: s.game_mode === 'classic' ? Math.max(s.current_index + 1, unik) : unik,
    };
    const lama = terbaik.get(s.quiz_id);
    if (!lama || item.correct / item.total > lama.correct / lama.total) terbaik.set(s.quiz_id, item);
  }
  const assessments = Array.from(terbaik.values()).sort((a, b) => a.masa.localeCompare(b.masa) || a.title.localeCompare(b.title, 'ms', { numeric: true }))
    .map(({ quizId, title, date, correct, total }): Penilaian => ({ quizId, title, date, correct, total }));
  return { assessments, held: diadakan.size };
}

export function kiraSusulan(
  larian: LarianT3 | undefined, tajuk: Map<string, string>, assessments: Penilaian[], tarikhTamat?: string,
): Susulan | null {
  if (!larian || !larian.question_ids.length) return null;
  const date = tarikhKL(larian.finished_at);
  const hasil = {
    quizId: larian.quiz_id, title: tajuk.get(larian.quiz_id) ?? 'Penilaian susulan', date,
    correct: larian.correct, total: larian.question_ids.length,
  };
  const hari = tarikhTamat ? Math.round((Date.parse(date) - Date.parse(tarikhTamat)) / SEHARI) : -1;
  const semasa = assessments.find(a => a.quizId === larian.quiz_id);
  // Bandingkan hanya jika tidak menurun, dan jangan dedahkan markah kursus bawah 50%.
  const banding = semasa && peratusBulat(semasa) >= 50 &&
    hasil.correct * semasa.total >= semasa.correct * hasil.total;
  return { ...hasil, daysAfter: hari >= 0 ? hari : null, coursePct: banding ? peratusBulat(semasa) : null };
}

/** Kad Ringkasan Pencapaian; kosong jika kurang daripada dua kad layak. */
export function kadRingkasan(d: DataPencapaian): { angka: string; label: string }[] {
  const kad: { angka: string; label: string }[] = [];
  if (d.assessments.length) {
    kad.push({ angka: `${d.assessments.length} / ${Math.max(d.assessmentsHeld, d.assessments.length)}`, label: 'penilaian kursus dijawab' });
    const jumlah = d.assessments.reduce((a, p) => ({ correct: a.correct + p.correct, total: a.total + p.total }), { correct: 0, total: 0 });
    const pct = peratusBulat(jumlah);
    if (pct >= 50) {
      kad.push({ angka: `${jumlah.correct} / ${jumlah.total}`, label: 'jawapan betul dalam kursus' });
      kad.push({ angka: `${pct}%`, label: `keseluruhan kursus: ${peringkat(pct)}` });
    }
  }
  const t3 = d.followup ? peratusBulat(d.followup) : 0;
  if (t3 >= 50) kad.push({ angka: `${t3}%`, label: `penilaian susulan: ${peringkat(t3)}` });
  return kad.length >= 2 ? kad : [];
}

export function bahagianPencapaian(d: DataPencapaian) {
  return {
    assessments: d.assessments.length > 0, activities: d.activities.length > 0, skills: d.skills.length > 0,
    followup: d.followup !== null, comparison: d.followup?.coursePct != null, summary: kadRingkasan(d).length > 0,
  };
}
