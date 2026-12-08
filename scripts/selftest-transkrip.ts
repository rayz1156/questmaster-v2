import assert from 'node:assert/strict';
import { TOOLS_TRANSKRIP } from '../src/lib/mcp/transkrip-tools';
import type { McpSession } from '../src/lib/mcp/session';
import { emelSijil, emelTranskrip } from '../src/lib/i18n/emel';
import { bentukEmelSijil } from '../src/lib/transkrip/emel';
import { cadangkan } from '../src/lib/transkrip/cadangan';
import { bahagianDipapar, cabaranDiluluskan, kiraBukti, kiraKemahiran, kiraSorotan, ukuranAktiviti } from '../src/lib/transkrip/kira';
import { disahkan, jenisBaris, tambahanBarisSijil, topengEmel } from '../src/lib/transkrip/penghantaran';
import type { Cabaran, DataTranskrip, Katalog } from '../src/lib/transkrip/jenis';

const cabaran: Cabaran[] = [
  { id: 'a', huntId: 'pra', title: 'A', points: 70, label: 'Semak sumber', levels: [{ no: 1, name: 'Pengguna' }] },
  { id: 'b', huntId: 'pasca', title: 'B', points: 30, label: 'Semak sumber', levels: [{ no: 1, name: 'Pengguna' }] },
  { id: 'c', huntId: 'pasca', title: 'C', points: 20, label: 'Bina prototaip', levels: [{ no: 2, name: 'Penyesuai' }] },
];
const lulus = cabaranDiluluskan([
  { challengeId: 'a', teamId: 'own', userId: 'rakan', status: 'approved' },
  { challengeId: 'b', teamId: 'lain', userId: 'saya', status: 'approved' },
  { challengeId: 'c', teamId: null, userId: 'saya', status: 'pending' },
], 'saya', new Set(['own']));
assert.deepEqual(Array.from(lulus), ['a']);
const skills = kiraKemahiran(cabaran, lulus, 70);
assert.deepEqual(skills.map(k => [k.pct, k.achieved]), [[70, true], [0, false]]);
console.log('PASS mata bertag, pasukan dan ambang');

const pra = { earned: 2, total: 10 };
const ditolak = [{ challengeId: 'a', userId: 'saya', teamId: null, status: 'rejected' }];
assert.equal(ukuranAktiviti(cabaran.slice(0, 1), [], 'saya', new Set(), new Set()), null);
const praSifar = ukuranAktiviti(cabaran.slice(0, 1), ditolak, 'saya', new Set(), new Set());
assert.deepEqual(praSifar, { earned: 0, total: 70 });
assert.deepEqual(kiraSorotan([], new Set(), praSifar, { earned: 5, total: 10 }, null, null),
  [{ kind: 'growth', points: 50 }]);
const pasca = { earned: 8, total: 10 };
const sorotan = kiraSorotan(cabaran, lulus, pra, pasca, 8, { rank: 2, total: 8, tiedThrough: 2 });
assert.deepEqual(sorotan.map(s => s.kind), ['growth', 'challenges', 'hours', 'rank']);
assert.deepEqual(sorotan[0], { kind: 'growth', points: 60 });
assert.deepEqual(kiraSorotan([], new Set(), null, pasca, null, { rank: 2, total: 8, tiedThrough: 3 }), []);
assert.deepEqual(kiraSorotan([], new Set(), pasca, pra, null, { rank: 1, total: 7, tiedThrough: 1 }), []);
const kosong: DataTranskrip = {
  skills: [], highlights: [], evidence: [], recommendations: [], participantName: 'Peserta Ujian',
  courseName: 'Kursus Ujian', courseDate: '2026-12-08', organizer: null, instructors: [],
  frameworkName: 'Ujian', reference: null, lang: 'ms',
};
assert(Object.values(bahagianDipapar(kosong)).every(v => !v));
const bukti = kiraBukti([{ title: 'Bukti', feedback: 'a'.repeat(170) }], Array(7).fill({ title: 'Individu', feedback: 'Rahsia' }));
assert.equal(bukti.length, 5);
assert.equal(bukti[0].feedback?.length, 160);
assert.deepEqual(bukti[1], { title: 'Individu' });
console.log('PASS sorotan, data kosong dan had bukti');

const kursus = (id: string, target: number, kata: string[]): Katalog => ({
  id, name: id, framework_id: 'f', target_level_no: target, skill_keywords: kata, description: null,
  registration_url: 'https://contoh.invalid', hrdc_claimable: false, is_active: true, sort_order: 0,
});
const katalog = [kursus('tahap', 2, []), kursus('kata', 3, ['prototaip']), kursus('lain', 7, [])];
assert.deepEqual(cadangkan(skills, katalog, 'f', 'ms').map(c => c.course.id), ['kata', 'tahap']);
assert.deepEqual(cadangkan(skills.map(k => ({ ...k, achieved: true })), katalog, 'f', 'en').map(c => c.course.id), ['kata']);
assert.deepEqual(cadangkan(skills, [], 'f', 'ms'), []);
console.log('PASS cadangan semua dicapai, sebahagian dan katalog kosong');

for (const v of [undefined, null, false, 'true', 1]) assert.equal(disahkan(v), false);
assert.equal(disahkan(true), true);
assert.deepEqual(jenisBaris('certificate_only'), { kind: 'certificate', include_transcript: false });
assert.deepEqual(jenisBaris('with_certificate'), { kind: 'certificate', include_transcript: true });
assert.deepEqual(jenisBaris('separate'), { kind: 'transcript', include_transcript: false });
const sijilAsal = { certificate_id: 's', class_id: 'k', idempotency_key: 'j' };
assert.deepEqual({ ...sijilAsal, ...tambahanBarisSijil('certificate_only', 't') }, sijilAsal);
assert.equal(topengEmel('aisyah@gmail.com'), 'a***@g***.com');
assert.equal(topengEmel('nama+kelas@sub.kelas.edu.my'), 'n***@s***.my');
for (const alamat of ['', 'peserta', 'p@localhost', 'p@.com', 'p@u.com b@c.com']) assert.equal(topengEmel(alamat), null);
console.log('PASS pengesahan ketat, tiga mod, alamat bertopeng dan baris sijil asal');
for (const adaLampiran of [true, false]) {
  const asal = emelSijil('ms', {
    adaLampiran, program: 'Kursus Contoh', kod: 'ABC', senaraiUrl: 'https://contoh.invalid/sijil',
    sahUrl: 'https://contoh.invalid/sijil/ABC',
  });
  const cert = { filename: 'Sijil.pdf', content: Buffer.from('sijil'), contentType: 'application/pdf' };
  assert.deepEqual(bentukEmelSijil(asal, adaLampiran ? cert : null), {
    ...asal, attachments: adaLampiran ? [cert] : undefined,
  });
  const teks = emelTranskrip('ms', {
    program: '<Kursus>', pdfUrl: 'https://contoh.invalid/pdf', publicUrl: null,
    manageUrl: 'https://contoh.invalid/urus',
  });
  const gabung = bentukEmelSijil(asal, cert, { teks, pdf: null, gantiSijil: true });
  assert.equal(gabung.attachments, undefined);
  assert.match(gabung.text, /https:\/\/contoh\.invalid\/urus/);
  assert.match(gabung.html, /&lt;Kursus&gt;/);
}
console.log('PASS kandungan dan lampiran sijil asal, pautan gantian dan escaping');
async function ujiMcp() {
  const fetchAsal = globalThis.fetch;
  const panggilan: { path: string; method?: string; confirm: unknown }[] = [];
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const { confirm } = JSON.parse(String(init?.body));
    panggilan.push({ path, method: init?.method, confirm });
    return new Response(JSON.stringify({ dry_run: confirm !== true, queued: confirm === true ? 1 : 0 }));
  };
  try {
    const sesi = { accessToken: 'ujian-sahaja' } as McpSession;
    const alat = (name: string) => TOOLS_TRANSKRIP.find(t => t.name === name)!.handler;
    const arg = { class_id: 'kelas-ujian', participant_ids: 'all' };
    assert.deepEqual(await alat('send_transcripts')(arg, sesi), { dry_run: true, queued: 0 });
    assert.deepEqual(await alat('send_transcripts')({ ...arg, confirm: 'true' }, sesi), { dry_run: true, queued: 0 });
    assert.equal((await alat('delete_course_catalog_item')({ id: 'item-ujian' }, sesi)).dry_run, true);
    assert.equal((await alat('revoke_transcript_link')({ transcript_id: 'transkrip-ujian' }, sesi)).dry_run, true);
    assert.equal((await alat('reissue_transcript_link')({ transcript_id: 'transkrip-ujian' }, sesi)).dry_run, true);
    assert.deepEqual(panggilan, Array(2).fill({
      path: '/api/classes/kelas-ujian/transcripts/send', method: 'POST', confirm: false,
    }));
    assert.equal((await alat('send_transcripts')({ ...arg, confirm: true }, sesi)).queued, 1);
    await alat('delete_course_catalog_item')({ id: 'item-ujian', confirm: true }, sesi);
    await alat('revoke_transcript_link')({ transcript_id: 'transkrip-ujian', confirm: true }, sesi);
    assert.deepEqual(panggilan.slice(2), [
      { path: '/api/classes/kelas-ujian/transcripts/send', method: 'POST', confirm: true },
      { path: '/api/admin/course-catalog', method: 'DELETE', confirm: true },
      { path: '/api/transcripts/transkrip-ujian/public-link', method: 'POST', confirm: true },
    ]);
  } finally {
    globalThis.fetch = fetchAsal;
  }
  console.log('PASS alat MCP send, delete, revoke dan reissue tanpa pengesahan');
  console.log('6 kumpulan ujian transkrip lulus');
}
ujiMcp().catch(e => { console.error(e); process.exitCode = 1; });
