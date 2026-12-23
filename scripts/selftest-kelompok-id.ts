/**
 * Ujian sendiri: bacaan id berkelompok (502 "too big header" pada tab Quizzes).
 * Jalankan:  npx tsx scripts/selftest-kelompok-id.ts
 */
import { bacaIkutId, gabungTerbaru, pecahId } from '../src/lib/kelompokId';

let fail = 0;
function check(name: string, cond: boolean) {
  if (!cond) fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name);
}
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function main() {
  const ids = Array.from({ length: 250 }, (_, i) => id(i));
  const kelompok = pecahId([...ids, ids[0]]);
  check('semua id kekal, tiada ulangan', kelompok.flat().join() === ids.join());
  check('setiap URL di bawah 4 KB', kelompok.every((k) => encodeURIComponent(k.join(',')).length < 3000));
  check('senarai kosong tiada kelompok', pecahId([]).length === 0);

  const ok = await bacaIkutId<string>(ids, async (k) => ({ data: k, error: null }));
  check('baris semua kelompok dicantum', ok.data?.length === 250);
  const gagal = await bacaIkutId<string>(ids, async (k) =>
    k.includes(ids[249]) ? { data: null, error: { message: 'x' } } : { data: k, error: null });
  check('ralat satu kelompok tidak disembunyikan', gagal.data === null && gagal.error?.message === 'x');

  const susun = gabungTerbaru([
    { id: 'a', created_at: '2026-01-01T00:00:00Z' },
    { id: 'b', created_at: '2026-02-01T00:00:00Z' },
    { id: 'a', created_at: '2026-01-01T00:00:00Z' },
  ]);
  check('buang ulangan dan terbaru dahulu', susun.map((x) => x.id).join() === 'b,a');
  if (fail) process.exit(1);
}
void main();
