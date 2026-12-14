import assert from 'node:assert/strict';
import { inputPlatform, inputTempoh, kelasPilihan, type PlatformLti } from '../src/lib/lti/admin-input';

const id = '11111111-1111-1111-1111-111111111111';
const platform = inputPlatform({
  issuer: 'https://moodle.example.edu', client_id: ' client ', deployment_ids: ['first', 'first', 'second'],
});
assert.equal(platform.status, 'menunggu');
assert.deepEqual(platform.deployment_ids, ['first', 'second']);
assert.equal(platform.client_id, 'client');
assert.equal(platform.jwks_url, null);

const menunggu: PlatformLti = { ...platform, id, dikemas_pada: null };
const urls = {
  auth_login_url: 'https://moodle.example.edu/oidc/login',
  auth_token_url: 'https://moodle.example.edu/oidc/token',
  jwks_url: 'https://moodle.example.edu/jwks',
};
const disah = inputPlatform({ ...urls, status: 'aktif' }, menunggu);
assert.equal(disah.status, 'aktif');
assert.throws(() => inputPlatform({ status: 'aktif' }, menunggu));
assert.throws(() => inputPlatform({ ...platform, ...urls, status: 'aktif' }));
assert.throws(() => inputPlatform({ ...urls, status: 'aktif', jwks_url: 'http://example.edu/jwks' }, menunggu));
assert.throws(() => inputPlatform({ ...urls, status: 'aktif', jwks_url: 'https://127.0.0.1/jwks' }, menunggu));
assert.throws(() => inputPlatform({ ...urls, status: 'aktif', auth_token_url: 'https://user@example.edu/token' }, menunggu));
assert.throws(() => inputPlatform({ ...urls, status: 'aktif', auth_login_url: 'https://moodle.internal/login' }, menunggu));
assert.throws(() => inputPlatform({ status: 'aktif' }, { ...menunggu, ...urls, status: 'nyahaktif' }));
const aktif = { ...menunggu, ...disah };
assert.throws(() => inputPlatform({ jwks_url: null }, aktif));
assert.throws(() => inputPlatform({ status: 'tidak wujud' }, aktif));
assert.equal(inputPlatform({ status: 'nyahaktif' }, aktif).status, 'nyahaktif');

assert.deepEqual(inputTempoh({ topic_code: ' test-q1 ', tempoh_sah_hari: 30 }), {
  p_kelas: null, p_topic: 'TEST-Q1', p_hari: 30, p_ikut_umum: false,
});
assert.equal(inputTempoh({ topic_code: 'TEST-Q1', tempoh_sah_hari: null, class_id: id }).p_hari, null);
assert.equal(inputTempoh({ topic_code: 'TEST-Q1', tempoh_sah_hari: null, class_id: id, ikut_umum: true }).p_ikut_umum, true);
for (const hari of [0, -1, 1.5, '30', undefined, 2147483648]) {
  assert.throws(() => inputTempoh({ topic_code: 'TEST-Q1', tempoh_sah_hari: hari }));
}
assert.throws(() => inputTempoh({ topic_code: 'INVALID', tempoh_sah_hari: 90 }));
assert.throws(() => inputTempoh({ topic_code: 'TEST-Q1', tempoh_sah_hari: null, ikut_umum: true }));
assert.throws(() => inputTempoh({ topic_code: 'TEST-Q1', tempoh_sah_hari: 30, class_id: id, ikut_umum: true }));
assert.equal(kelasPilihan(null), null);
assert.throws(() => kelasPilihan('undefined'));

console.log('LULUS: input platform, URL, peralihan status, kelas dan tempoh sah LTI.');
