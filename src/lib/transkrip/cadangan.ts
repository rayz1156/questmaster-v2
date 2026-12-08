import { terjemah } from '@/lib/i18n';
import type { Bahasa, Cadangan, Katalog, Kemahiran } from './jenis';

export function cadangkan(kemahiran: Kemahiran[], katalog: Katalog[], frameworkId: string, lang: Bahasa): Cadangan[] {
  if (!kemahiran.length) return [];
  const peluang = kemahiran.filter(k => !k.achieved);
  const tahapSeterusnya = Math.max(...kemahiran.map(k => k.level)) + 1;
  const calon = katalog.filter(k => k.is_active && k.framework_id === frameworkId);
  const padanan = calon.flatMap(course => {
    if (!peluang.length) {
      if (course.target_level_no !== tahapSeterusnya) return [];
      const n = kemahiran.length;
      const reason = terjemah(lang, 'transkrip.nextLevel', { n, level: tahapSeterusnya });
      return [{ course, reason, priority: 0 }];
    }
    const kata = course.skill_keywords.map(k => k.trim().toLowerCase()).filter(Boolean);
    const utama = peluang.find(k => kata.some(v => k.label.toLowerCase().includes(v)));
    const padan = utama ?? peluang.find(k => k.level === course.target_level_no);
    if (!padan) return [];
    const reason = terjemah(lang, 'transkrip.practice', { level: padan.level, name: padan.label });
    return [{ course, reason, priority: utama ? 0 : 1 }];
  });
  return padanan.sort((a, b) => a.priority - b.priority || a.course.sort_order - b.course.sort_order ||
    a.course.name.localeCompare(b.course.name)).slice(0, 3).map(({ course, reason }) => ({ course, reason }));
}

