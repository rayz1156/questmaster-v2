import type { Bukti, Cabaran, DataTranskrip, Hantaran, Kemahiran, Sorotan, Ukuran } from './jenis';

export function cabaranDiluluskan(hantaran: Hantaran[], userId: string, pasukan: Set<string>) {
  return new Set(hantaran.filter(h => h.status === 'approved' && (
    h.teamId ? pasukan.has(h.teamId) : h.userId === userId
  )).map(h => h.challengeId));
}

export function peratus(ukuran: Ukuran | null): number | null {
  if (!ukuran || ukuran.total <= 0) return null;
  return 100 * Math.min(1, Math.max(0, ukuran.earned / ukuran.total));
}

export function kiraMata(cabaran: Cabaran[], lulus: Set<string>): Ukuran {
  return cabaran.reduce((a, c) => ({
    earned: a.earned + (lulus.has(c.id) ? Math.max(0, c.points) : 0),
    total: a.total + Math.max(0, c.points),
  }), { earned: 0, total: 0 });
}

export function ukuranAktiviti(
  cabaran: Cabaran[], hantaran: Hantaran[], userId: string, pasukan: Set<string>, lulus: Set<string>,
): Ukuran | null {
  const ids = new Set(cabaran.map(c => c.id));
  const sudahDinilai = hantaran.some(h => ids.has(h.challengeId) && ['approved', 'rejected'].includes(h.status) &&
    (h.teamId ? pasukan.has(h.teamId) : h.userId === userId));
  return sudahDinilai ? kiraMata(cabaran, lulus) : null;
}

export function kiraKemahiran(cabaran: Cabaran[], lulus: Set<string>, ambang: number): Kemahiran[] {
  const kumpulan = new Map<string, { kemahiran: Pick<Kemahiran, 'level' | 'levelName' | 'label'>; cabaran: Cabaran[] }>();
  for (const c of cabaran) {
    if (!c.label) continue;
    for (const tahap of c.levels) {
      const kunci = JSON.stringify([tahap.no, c.label.trim().toLowerCase()]);
      let kumpul = kumpulan.get(kunci);
      if (!kumpul) {
        kumpul = { kemahiran: { level: tahap.no, levelName: tahap.name, label: c.label }, cabaran: [] };
        kumpulan.set(kunci, kumpul);
      }
      kumpul.cabaran.push(c);
    }
  }
  return Array.from(kumpulan.values()).flatMap(k => {
    const pct = peratus(kiraMata(k.cabaran, lulus));
    if (pct === null) return [];
    return [{ ...k.kemahiran, pct: Math.round(pct * 10) / 10, achieved: pct >= ambang }];
  }).sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));
}

export function kiraSorotan(
  cabaran: Cabaran[], lulus: Set<string>, pra: Ukuran | null, pasca: Ukuran | null, jam: number | null,
  kedudukan: { rank: number; total: number; tiedThrough: number } | null,
): Sorotan[] {
  const hasil: Sorotan[] = [];
  const awal = peratus(pra);
  const akhir = peratus(pasca);
  const beza = awal === null || akhir === null ? 0 : Math.round((akhir - awal) * 10) / 10;
  if (beza > 0) hasil.push({ kind: 'growth', points: beza });
  const lengkap = cabaran.filter(c => lulus.has(c.id)).length;
  if (lengkap > 0) hasil.push({ kind: 'challenges', completed: lengkap, total: cabaran.length });
  if (jam !== null && jam > 0) hasil.push({ kind: 'hours', hours: jam });
  if (kedudukan && kedudukan.total >= 8 && kedudukan.tiedThrough <= Math.floor(kedudukan.total / 4)) {
    hasil.push({ kind: 'rank', rank: kedudukan.rank, total: kedudukan.total });
  }
  return hasil;
}

export function kiraBukti(bergred: Bukti[], individu: Bukti[]): Bukti[] {
  return [...bergred.map(b => ({
    ...b, feedback: b.feedback?.trim().slice(0, 160) || undefined,
  })), ...individu.map(b => ({ title: b.title }))].slice(0, 5);
}

export function bahagianDipapar(data: DataTranskrip) {
  return {
    skills: data.skills.some(k => k.achieved),
    highlights: data.highlights.length > 0,
    growth: data.highlights.some(s => s.kind === 'growth'),
    evidence: data.evidence.length > 0,
    recommendations: data.recommendations.length > 0,
  };
}
