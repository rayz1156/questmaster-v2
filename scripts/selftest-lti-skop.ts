/**
 * KZ-LTI-G2: matriks skop halaman urus LTI (T12) dan ujian IDOR setiap tindakan.
 *
 * Jalankan: npx tsx scripts/selftest-lti-skop.ts
 */
import assert from 'node:assert/strict';
import {
  binaSkop, dalamSkop, kelasSenarai, semakTindakan, topengEmel,
  type Sasaran, type Skop, type Tindakan,
} from '../src/lib/lti/skopAkses';

const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const B = 'bbbbbbbb-0000-0000-0000-000000000002';
const ID = 'cccccccc-0000-0000-0000-000000000003';

const milik = [{ id: A, owner_id: 'pemilikA' }, { id: B, owner_id: 'pendidikB' }];
const jemputan = [
  { class_id: A, educator_id: 'koTerima', accepted_at: '2026-01-01' },
  { class_id: A, educator_id: 'koBelum', accepted_at: null },
];
const profil = (role: string, ubah: { approved?: boolean; suspended?: boolean } = {}) =>
  ({ role, approved: true, suspended: false, ...ubah });
const skop = (id: string, admin = false, p = profil('educator')) => binaSkop(id, admin, p, milik, jemputan);

const pelaku: Record<string, Skop | null> = {
  admin: skop('admin', true, profil('admin')),
  pemilikA: skop('pemilikA'),
  koTerima: skop('koTerima'),
  koBelum: skop('koBelum'),
  pendidikB: skop('pendidikB'),
  peserta: skop('peserta', false, profil('participant')),
};

const sasaran = (kelas: (string | null)[], ubah: Partial<Sasaran> = {}): Sasaran =>
  ({ kelas, akaun_pentadbir: false, calon_terhad: false, status: 'menunggu', ...ubah });
const semak = (nama: string, tindakan: Tindakan, s: Sasaran | null, id = ID) =>
  semakTindakan(pelaku[nama], tindakan, id, async () => s);

const SEMUA: Tindakan[] = ['nyahpaut', 'padam_data', 'lulus', 'tolak', 'hantar_semula'];

async function main() {
  assert.equal(pelaku.koBelum, null);
  assert.equal(pelaku.peserta, null);
  assert.equal(binaSkop('pemilikA', false, profil('educator', { suspended: true }), milik, jemputan), null);
  assert.equal(binaSkop('pemilikA', false, profil('educator', { approved: false }), milik, jemputan), null);
  assert.equal(binaSkop('pemilikA', false, profil('participant'), milik, jemputan), null);
  assert.equal(binaSkop('pemilikA', false, null, milik, jemputan), null);
  assert.deepEqual(pelaku.pemilikA, { pentadbir: false, kelas: [A] });
  assert.deepEqual(pelaku.koTerima, { pentadbir: false, kelas: [A] });

  // Matriks pelaku x tindakan pada baris kelas A.
  for (const tindakan of SEMUA) {
    for (const nama of Object.keys(pelaku)) {
      const dijangka = nama === 'admin' ? 200
        : (nama === 'pemilikA' || nama === 'koTerima') && tindakan !== 'padam_data' ? 200 : 403;
      assert.equal(await semak(nama, tindakan, sasaran([A])), dijangka, `${nama} ${tindakan}`);
    }
    // IDOR: pendidik A dengan ID kelas B.
    assert.equal(await semak('pemilikA', tindakan, sasaran([B])), 403, `IDOR ${tindakan}`);
    assert.equal(await semak('koTerima', tindakan, sasaran([B])), 403, `IDOR ko ${tindakan}`);
    // Konteks belum dipautkan: pentadbir sahaja.
    assert.equal(await semak('pemilikA', tindakan, sasaran([null])), 403, `tanpa kelas ${tindakan}`);
    assert.equal(await semak('admin', tindakan, sasaran([null])), 200);
    assert.equal(await semak('admin', tindakan, null), 404);
    assert.equal(await semak('admin', tindakan, sasaran([A]), 'bukan-uuid'), 400);
    assert.equal(await semak('peserta', tindakan, null), 403);
  }

  // Pautan yang merentas kelas A dan B hanya boleh diubah pentadbir.
  for (const tindakan of ['nyahpaut', 'lulus', 'tolak'] as Tindakan[]) {
    assert.equal(await semak('pemilikA', tindakan, sasaran([A, B], { status: 'diluluskan' })), 403, tindakan);
    assert.equal(await semak('pemilikA', tindakan, sasaran([A, null])), 403, tindakan);
  }
  assert.equal(await semak('pemilikA', 'hantar_semula', sasaran([A, B])), 200);

  // Akaun admin atau superadmin: pendidik hanya boleh menolak yang masih menunggu.
  const pentadbir = sasaran([A], { akaun_pentadbir: true });
  assert.equal(await semak('pemilikA', 'lulus', pentadbir), 403);
  assert.equal(await semak('pemilikA', 'nyahpaut', pentadbir), 403);
  assert.equal(await semak('pemilikA', 'tolak', pentadbir), 200);
  assert.equal(await semak('pemilikA', 'tolak', { ...pentadbir, status: 'diluluskan' }), 403);
  assert.equal(await semak('admin', 'lulus', pentadbir), 200);

  // S2: calon di luar kelas yang bukan peserta: pendidik kelas tidak boleh meluluskan.
  const terhad = sasaran([A], { calon_terhad: true });
  for (const nama of ['pemilikA', 'koTerima']) {
    assert.equal(await semak(nama, 'lulus', terhad), 403, `S2 ${nama}`);
    assert.equal(await semak(nama, 'tolak', terhad), 200, `S2 tolak ${nama}`);
  }
  assert.equal(await semak('admin', 'lulus', terhad), 200);
  // Tiada nilai dianggap terhad.
  assert.equal(await semak('pemilikA', 'lulus', sasaran([A], { calon_terhad: undefined })), 403);

  assert.equal(kelasSenarai(pelaku.pemilikA!, B), 'larang');
  assert.deepEqual(kelasSenarai(pelaku.pemilikA!, A), [A]);
  assert.deepEqual(kelasSenarai(pelaku.pemilikA!, null), [A]);
  assert.equal(kelasSenarai(pelaku.admin!, null), null);
  assert.deepEqual(kelasSenarai(pelaku.admin!, B), [B]);
  assert.equal(dalamSkop(pelaku.pemilikA!, [null, B]), false);

  assert.equal(topengEmel('ali@contoh.test'), 'a***@contoh.test');
  assert.equal(topengEmel('rosak'), '***');
  assert.equal(topengEmel(null), null);
  console.log('LULUS: matriks skop LTI, IDOR setiap tindakan dan topeng e-mel');
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
