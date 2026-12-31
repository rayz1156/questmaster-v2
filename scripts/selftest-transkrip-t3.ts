/** KZ-TRK-T3: peraturan kiraan, e-mel dan PDF transkrip pencapaian. Data rekaan sahaja. */
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { emelPencapaian } from '../src/lib/i18n/emel';
import { buangKodKelas, namaKursusPaparan } from '../src/lib/kajian-solo-emel';
import { janaPdfPencapaian } from '../src/lib/transkrip/janaPdfPencapaian';
import type { DataPencapaian, Penilaian } from '../src/lib/transkrip/jenis';
import {
  kadRingkasan, kiraKuiz, kiraSusulan, peratusBulat, peringkat, sesiDikira, tanpaUpsi, type JawapanKuiz, type PemainKuiz, type SesiKuiz,
} from '../src/lib/transkrip/pencapaian';

const KINI = Date.parse('2026-12-01T00:00:00Z');
const sesi = (id: string, quiz: string, ubah: Partial<SesiKuiz> = {}): SesiKuiz => ({
  id, quiz_id: quiz, status: 'ended', current_index: 9, game_mode: 'classic',
  created_at: '2026-09-01T03:00:00Z', question_started_at: null, ...ubah,
});
const jawab = (s: string, p: string, betul: number, n: number, attempt = 1): JawapanKuiz[] =>
  Array.from({ length: n }, (_, i) => ({
    session_id: s, player_id: p, question_id: 'q' + i, is_correct: i < betul, attempt,
    created_at: `2026-09-01T03:${String(attempt).padStart(2, '0')}:${String(i).padStart(2, '0')}Z`,
  }));
const tajuk = new Map([['a', 'Kuiz A'], ['b', 'Kuiz B']]);
const saya = (id: string) => ({ id: 'p' + id, session_id: id, user_id: 'u' });
const kira = (s: SesiKuiz[], j: JawapanKuiz[], p: PemainKuiz[] = s.map(x => saya(x.id))) => kiraKuiz('u', s, p, j, tajuk, KINI);

assert.deepEqual([49, 50, 69, 70, 79, 80].map(peringkat), ['Disertai', 'Memuaskan', 'Memuaskan', 'Baik', 'Baik', 'Cemerlang']);
assert.equal(peratusBulat({ correct: 97, total: 15 }), 100);
console.log('PASS peringkat');

assert.equal(tanpaUpsi('Pusat Contoh UPSI, Google Meet'), 'Pusat Contoh, Google Meet');
assert.equal(tanpaUpsi('UPSI, Google Meet'), 'Google Meet');
assert.equal(tanpaUpsi('Dewan A (UPSI)'), 'Dewan A');
assert.equal(tanpaUpsi('Universiti Pendidikan Sultan Idris (UPSI)'), '');
assert.equal(tanpaUpsi('Tentang UPSI', 'Universiti'), 'Tentang Universiti');
assert.equal(tanpaUpsi('Kuiz  Modul 1: Asas (AI)'), 'Kuiz  Modul 1: Asas (AI)');
console.log('PASS tanpa UPSI');

// Penyebut klasik ialah soalan yang dimainkan, walaupun peserta menjawab 4 sahaja.
assert.deepEqual(kira([sesi('1', 'a')], jawab('1', 'p1', 4, 4)).assessments.map(a => [a.correct, a.total]), [[4, 10]]);
// Lumba: cubaan berulang diabaikan, soalan unik yang dijawab sesiapa menjadi penyebut.
const lumba = [...jawab('1', 'p1', 6, 8), ...jawab('1', 'p1', 8, 8, 2), ...jawab('1', 'lain', 0, 15)];
assert.deepEqual(kira([sesi('1', 'a', { game_mode: 'race', current_index: 0 })], lumba,
  [saya('1'), { id: 'lain', session_id: '1', user_id: null }]).assessments.map(a => [a.correct, a.total]), [[6, 15]]);
const dua = kira([sesi('1', 'a'), sesi('2', 'a'), sesi('3', 'b')],
  [...jawab('1', 'p1', 3, 10), ...jawab('2', 'p2', 9, 10), ...jawab('3', 'lain', 9, 10)]);
assert.deepEqual([dua.assessments.map(a => a.correct), dua.held], [[9], 2]);
assert.equal(kira([sesi('1', 'a')], []).held, 0);
assert(!sesiDikira(sesi('1', 'a', { status: 'lobby' }), KINI));
assert(sesiDikira(sesi('1', 'a', { status: 'revealed' }), KINI));
assert(!sesiDikira(sesi('1', 'a', { status: 'revealed', question_started_at: '2026-11-30T12:00:00Z' }), KINI));
console.log('PASS kiraan Live Quiz');

const p = (quizId: string, correct: number, total = 10): Penilaian => ({ quizId, title: quizId, date: '2026-09-01', correct, total });
const t3 = (correct: number) => ({ quiz_id: 'a', correct, question_ids: Array(10).fill('q'), finished_at: '2026-11-24T17:00:00Z' });
assert.deepEqual(kiraSusulan(t3(9), tajuk, [p('a', 8)], '2026-09-02'),
  { quizId: 'a', title: 'Kuiz A', date: '2026-11-25', correct: 9, total: 10, daysAfter: 84, coursePct: 80 });
assert.equal(kiraSusulan(t3(7), tajuk, [p('a', 8)])?.coursePct, null);
assert.equal(kiraSusulan(t3(9), tajuk, [p('a', 4)])?.coursePct, null);
assert.equal(kiraSusulan(t3(9), tajuk, [p('b', 8)])?.coursePct, null);
assert.equal(kiraSusulan(t3(9), tajuk, [])?.daysAfter, null);
assert.equal(kiraSusulan(undefined, tajuk, []), null);
console.log('PASS penilaian susulan dan perbandingan');

const data: DataPencapaian = {
  version: 2, lang: 'ms', participantName: 'NAMA PESERTA CONTOH', courseName: 'Kursus Contoh', courseDate: '1 hingga 2 September 2026',
  location: 'Kuala Lumpur', organizer: 'Organisasi Contoh', instructors: ['Dr. Pengajar Contoh'], certificateNo: null,
  refNo: 'TP-2026-CONTOH', issuedDate: '2026-11-25', issuedText: '25 November 2026', assessments: [p('a', 8), p('b', 4)],
  assessmentsHeld: 3, activities: ['Aktiviti'], followup: kiraSusulan(t3(9), tajuk, [p('a', 8)], '2026-09-02'),
  skills: [], frameworkName: 'Contoh', reference: null,
};
assert.deepEqual(kadRingkasan(data).map(k => k.angka), ['2 / 3', '12 / 20', '60%', '90%']);
assert.deepEqual(kadRingkasan({ ...data, assessments: [p('a', 2)], followup: kiraSusulan(t3(2), tajuk, []) }), []);
assert.equal(namaKursusPaparan('Group A A261 DEI3033 Kursus Contoh'), 'Contoh');
assert.equal(buangKodKelas('Group A A261 DEI3033 Kursus Contoh'), 'Kursus Contoh');
const emel = (ubah = {}) => emelPencapaian({ nama: '<Nama>', kursus: 'Contoh', pdfUrl: null, adaQr: true, urusUrl: 'https://contoh.invalid/u', bolehBalas: true, ...ubah });
assert.match(emel().html, /&lt;Nama&gt;/);
assert(emel().text.includes('balas e-mel ini') && !emel({ bolehBalas: false }).text.includes('balas e-mel ini'));
console.log('PASS ringkasan, nama kursus dan e-mel');

(async () => {
  const halaman = async (d: DataPencapaian) =>
    (await PDFDocument.load(await janaPdfPencapaian(d, 'https://contoh.invalid/' + 'a'.repeat(32)))).getPageCount();
  const banyak = (n: number) => Array.from({ length: n }, (_, i) => p('Kuiz ' + i, 5 + i % 6));
  assert.equal(await halaman({ ...data, assessments: banyak(8) }), 1);
  assert.equal(await halaman({ ...data, assessments: banyak(12), participantName: 'NAMA CONTOH PANJANG '.repeat(8) }), 2);
  assert.equal(await halaman({ ...data, assessments: [], activities: [], followup: null, courseDate: '', location: null, organizer: null }), 1);
  console.log('PASS PDF satu dan dua halaman');
})().catch(e => { console.error(e); process.exitCode = 1; });
