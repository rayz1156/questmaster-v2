import assert from 'node:assert/strict';
import {
  portfolioTransition, parsePortfolioReview, parsePortfolioSubmission,
} from '../src/lib/portfolio';

const roles = [
  ['peserta', 'participant'],
  ['pemilik', 'educator'],
  ['ko-pendidik diterima', 'educator'],
  ['ko-pendidik belum diterima', null],
  ['orang luar', null],
] as const;

const statusSelepas = { grade: 'graded', revise: 'needs_revision' } as const;

for (const [label, role] of roles) {
  for (const status of [null, 'in_review', 'needs_revision', 'graded'] as const) {
    assert.equal(portfolioTransition(role, 'submit', true), role === 'participant' ? 'in_review' : null, `${label}: ${status}`);
    for (const action of ['grade', 'revise'] as const) {
      assert.equal(portfolioTransition(role, action, false), role === 'educator' ? statusSelepas[action] : null);
      assert.equal(portfolioTransition(role, action, true), null);
    }
  }
}
for (const score of [101, -1, 7.5, '75', null]) assert.equal(parsePortfolioReview({ action: 'grade', score }), null);
for (const score of [0, 75, 100]) assert.equal(parsePortfolioReview({ action: 'grade', score })?.score, score);
assert.equal(parsePortfolioReview({ action: 'revise', feedback: '  ' }), null);
assert.equal(parsePortfolioReview({ action: 'revise', feedback: ' Baiki sumber ' })?.feedback, 'Baiki sumber');
for (const body of [null, {}, { teks: ' ' }, { teks: 'a'.repeat(10001) }, { linkUrl: 'http://example.invalid' },
  { linkUrl: 'https://' }, { linkUrl: 'javascript:alert(1)' }, { fileCode: 's5__' }, { fileCode: 's5__../' }]) {
  assert.equal(parsePortfolioSubmission(body), null);
}
assert.deepEqual(parsePortfolioSubmission({ teks: ' Draf ', linkUrl: 'https://example.invalid', fileCode: 's5__abc' }),
  { teks: 'Draf', linkUrl: 'https://example.invalid', fileCode: 's5__abc' });
console.log('LULUS: matriks akses, peralihan dan input portfolio.');
