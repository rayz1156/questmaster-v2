import assert from 'node:assert/strict';
import { hurufBesarKodTopik, kodTopikPendua, normalisasiKodTopik } from '../src/lib/kod-topik';

const kes: [unknown, string | null | undefined][] = [
  ['  test-t01  ', 'TEST-T01'],
  ['a2-b3-c4', 'A2-B3-C4'],
  ['123-456', '123-456'],
  ['TEST-T01', 'TEST-T01'],
  ['A-' + 'b'.repeat(62), 'A-' + 'B'.repeat(62)],
  ['A-' + 'b'.repeat(63), undefined],
  ['', null],
  [' \t ', null],
  [null, null],
  [undefined, undefined],
  [123, undefined],
  [false, undefined],
  [{}, undefined],
  ['abc', undefined],
  ['T01', undefined],
  ['TEST--T01', undefined],
  ['TEST-T01-', undefined],
  ['TEST - T01', undefined],
  ['TEST_T01', undefined],
  ['TEST\n-T01', undefined],
  ['TÉST-T01', undefined],
  ['ß-T01', undefined],
];

for (const [input, jangkaan] of kes) {
  assert.equal(normalisasiKodTopik(input), jangkaan, JSON.stringify(input));
}
assert.equal(hurufBesarKodTopik(' test-'), ' TEST-');

for (const indeks of ['qm_live_quizzes_kelas_topik_uidx', 'qm_hunts_kelas_topik_uidx']) {
  assert.equal(kodTopikPendua({
    code: '23505',
    message: `duplicate key value violates unique constraint "${indeks}"`,
  }), true);
}
assert.equal(kodTopikPendua({ code: '23505', message: 'unique constraint "qm_hunts_invite_code_key"' }), false);
assert.equal(kodTopikPendua({ code: '23514', message: 'check constraint "qm_hunts_kelas_topik_uidx"' }), false);
assert.equal(kodTopikPendua(null), false);

console.log(`LULUS: ${kes.length + 6} semakan kod topik.`);
