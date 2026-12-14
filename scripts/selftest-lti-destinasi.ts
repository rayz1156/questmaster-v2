import assert from 'node:assert/strict';
import { laluanSerahanSah, tentukanDestinasi } from '../src/lib/lti/destinasi';

const asas = { kelasDipaut: true, pendidikKelas: true };
const peserta = { ...asas, peranan: 'pelajar' as const, profil: { role: 'participant', approved: true, suspended: false } };
const pendidik = { ...asas, peranan: 'pengajar' as const, profil: { role: 'educator', approved: true, suspended: false } };
const kuiz = { jenis: 'kuiz' as const, id: 'kuiz-1', kodSolo: 'SOLO12' };
const portfolio = { jenis: 'portfolio' as const, id: 'aktiviti-2' };
const aktiviti = { jenis: 'aktiviti' as const, id: 'aktiviti-3' };

for (const [topik, laluanPeserta, laluanPendidik] of [
  [kuiz, '/solo/SOLO12', '/educator/live/kuiz-1'],
  [portfolio, '/participant/activities/aktiviti-2/submissions', '/educator/activities/aktiviti-2'],
  [aktiviti, '/participant/activities/aktiviti-3/board', '/educator/activities/aktiviti-3'],
] as const) {
  assert.deepEqual(tentukanDestinasi({ ...peserta, topik }), { keputusan: 'sesi', laluan: laluanPeserta });
  assert.deepEqual(tentukanDestinasi({ ...pendidik, topik }), { keputusan: 'sesi', laluan: laluanPendidik });
  assert.deepEqual(tentukanDestinasi({ ...peserta, topik, padananMenunggu: true }), { keputusan: 'menunggu' });
  assert.deepEqual(tentukanDestinasi({ ...pendidik, topik, profil: { ...pendidik.profil, approved: false } }),
    { keputusan: 'sesi', laluan: '/pending-approval' });
  assert.deepEqual(tentukanDestinasi({ ...pendidik, topik, pendidikKelas: false }), { keputusan: 'tiada_akses' });
}
for (const role of ['educator', 'admin', 'superadmin']) {
  for (const kelasDipaut of [true, false]) {
    assert.deepEqual(tentukanDestinasi({ ...peserta, kelasDipaut, profil: { ...peserta.profil, role } }),
      { keputusan: 'tiada_akses' });
  }
}
assert.deepEqual(tentukanDestinasi({ ...peserta, profil: { ...peserta.profil, suspended: true } }), { keputusan: 'tiada_akses' });
assert.deepEqual(tentukanDestinasi({ ...pendidik, profil: peserta.profil }), { keputusan: 'tiada_akses' });
assert.deepEqual(tentukanDestinasi({ ...peserta, kelasDipaut: false }), { keputusan: 'konteks' });
assert.deepEqual(tentukanDestinasi({ ...pendidik, kelasDipaut: false }), { keputusan: 'sesi', laluan: '/lti/pilih' });
assert.deepEqual(tentukanDestinasi({ ...pendidik, kelasDipaut: false, pendidikKelas: false }), { keputusan: 'konteks' });
assert.deepEqual(tentukanDestinasi({ ...peserta, topik: { ...kuiz, kodSolo: null } }), { keputusan: 'tiada_topik' });
for (const laluan of ['//evil.example', 'https://evil.example', '/\\evil.example', '/%2f%2fevil.example',
  '/lti/../masuk', '/solo/a\n', '/solo/a?kod=secret', '/solo/a#fragment']) {
  assert.equal(laluanSerahanSah(laluan), false, laluan);
}
assert.ok(laluanSerahanSah('/solo/ABC_123'));
console.log('LULUS: destinasi, peranan, keadaan akaun dan laluan relatif LTI');
