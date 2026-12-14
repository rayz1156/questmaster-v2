import assert from 'node:assert/strict';
import {
  portfolioTransition, parsePortfolioReview, parsePortfolioSubmission, portfolioHttpsUrl,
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
for (const score of [101, -1, 7.5, '75', null]) assert.equal(parsePortfolioReview({ action: 'grade', score, versi: 2 }), null);
for (const score of [0, 75, 100]) assert.equal(parsePortfolioReview({ action: 'grade', score, versi: 2 })?.score, score);
assert.equal(parsePortfolioReview({ action: 'revise', versi: 2, feedback: '  ' }), null);
assert.equal(parsePortfolioReview({ action: 'revise', versi: 2, feedback: ' Baiki sumber ' })?.feedback, 'Baiki sumber');
for (const body of [null, {}, { teks: ' ' }, { teks: 'a'.repeat(10001) }, { linkUrl: 'http://example.invalid' },
  { linkUrl: 'https://' }, { linkUrl: 'javascript:alert(1)' }, { fileCode: 's5__' }, { fileCode: 's5__../' }]) {
  assert.equal(parsePortfolioSubmission(body), null);
}
assert.deepEqual(parsePortfolioSubmission({ teks: ' Draf ', linkUrl: 'https://example.invalid', fileCode: 's5__abc' }),
  { teks: 'Draf', linkUrl: 'https://example.invalid', fileCode: 's5__abc' });
for (const versi of [undefined, null, 0, -1, 1.5, 2147483648, '1']) {
  assert.equal(parsePortfolioReview({ action: 'grade', score: 80, versi }), null);
}
assert.deepEqual(parsePortfolioReview({ action: 'grade', score: 80, versi: 3 }),
  { action: 'grade', score: 80, feedback: null, versi: 3 });
const pautan = 'https://example.invalid/' + 'a'.repeat(2024);
const fail = 's5__' + 'a'.repeat(508);
const maklumBalas = '🙂'.repeat(5000);
assert.ok(parsePortfolioSubmission({ linkUrl: pautan, fileCode: fail, teks: '<img src=x>' }));
assert.equal(parsePortfolioSubmission({ linkUrl: pautan + 'a' }), null);
assert.equal(parsePortfolioSubmission({ fileCode: fail + 'a' }), null);
assert.ok(parsePortfolioReview({ action: 'revise', feedback: maklumBalas, versi: 4 }));
assert.equal(parsePortfolioReview({ action: 'revise', feedback: maklumBalas + 'a', versi: 4 }), null);
assert.equal(portfolioHttpsUrl('javascript:alert(1)'), null);
assert.equal(portfolioHttpsUrl('https://example.invalid'), 'https://example.invalid/');
console.log('LULUS: matriks akses, peralihan dan input portfolio.');
