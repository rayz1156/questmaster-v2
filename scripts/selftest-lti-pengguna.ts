import assert from 'node:assert/strict';
import { binaEmelSintetik } from '../src/lib/emelSintetik';
import { uruskanKonteks } from '../src/lib/lti/konteks';
import { padankanPengguna } from '../src/lib/lti/pengguna';
import { petakanPeranan } from '../src/lib/lti/peranan';

async function utama() {
  const vocab = 'http://purl.imsglobal.org/vocab/lis/v2/membership#';
  for (const peranan of ['Instructor', 'ContentDeveloper', 'Administrator']) {
    assert.equal(petakanPeranan([vocab + 'Learner', vocab + peranan]), 'pengajar');
  }
  assert.equal(petakanPeranan([vocab + 'Learner', 'https://asing.test/#Instructor']), 'pelajar');
  assert.equal(petakanPeranan(['administrator', 'http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator']), 'tidak_disokong');

  const platform = 'moodle';
  const tuntutan = { sub: 'sub', email: '\n Ujian@Example.test\t', roles: ['Learner'], target_link_uri: 'launch' };
  const ciptaan: unknown[] = [];
  const pautan = new Map<string, string>();
  const hasil = (keputusan: 'cipta' | 'sintetik' | 'menunggu') => ({ keputusan });
  type Stor = NonNullable<Parameters<typeof padankanPengguna>[4]>;
  const stor: Stor = {
    async padan(b) {
      const userId = pautan.get(b.sub);
      if (userId) return { keputusan: 'pautan', userId };
      if (b.emel === 'peserta@example.test') return { keputusan: 'emel', userId: 'peserta' };
      if (b.sub === 'sekatan') return { keputusan: 'akaun_disekat' };
      if (b.sub === 'ditolak') return hasil('sintetik');
      if (b.emel === 'pentadbir@example.test') return hasil('menunggu');
      return hasil('cipta');
    },
    async cipta(b, emel, peranan) {
      ciptaan.push([emel, peranan, b.nama]);
      pautan.set(b.sub, b.sub);
      return b.sub;
    },
  };
  const padan = (extra: Partial<typeof tuntutan> & { name?: string } = {}, lapisan = stor) => {
    const t = { ...tuntutan, ...extra };
    return padankanPengguna(platform, t, 'konteks', petakanPeranan(t.roles), lapisan);
  };
  assert.deepEqual(await padan(), { keputusan: 'cipta', userId: 'sub' });
  assert.deepEqual(await padan(), { keputusan: 'pautan', userId: 'sub' });
  assert.deepEqual(await padan({ sub: 'padan', email: ' PESERTA@Example.test\n' }), { keputusan: 'emel', userId: 'peserta' });
  assert.equal((await padan({ sub: 'semak', email: 'PENTADBIR@Example.test' })).keputusan, 'menunggu');
  assert.equal((await padan({ sub: 'semak', email: 'PENTADBIR@Example.test' })).keputusan, 'menunggu');
  assert.deepEqual(await padan({ sub: 'sekatan' }), { keputusan: 'akaun_disekat' });
  await padan({ sub: 'kosong', email: '\t\n' });
  await padan({ sub: 'ditolak', email: 'pentadbir@example.test' });
  await padan({ sub: 'pengajar', email: 'pengajar@example.test', name: 'Éli 李', roles: ['Instructor'] });
  await padan({ sub: 'domain', email: ' \t LTI-LAMA@Lti.Kuizen.INVALID\n' });
  assert.deepEqual(ciptaan, [
    ['ujian@example.test', 'pelajar', null],
    [binaEmelSintetik(platform, 'kosong'), 'pelajar', null],
    [binaEmelSintetik(platform, 'ditolak'), 'pelajar', null],
    ['pengajar@example.test', 'pengajar', 'Éli 李'],
    [binaEmelSintetik(platform, 'domain'), 'pelajar', null],
  ]);
  assert.equal((await padan({ sub: 'serentak' }, {
    ...stor, async cipta(...args) { await stor.cipta(...args); throw new Error('Respons terputus'); },
  })).keputusan, 'pautan');

  // KZ-LTI-G2: selepas nyahpaut, alamat sintetik lama masih dipegang akaun itu.
  const dipegang = new Set([binaEmelSintetik(platform, 'nyahpaut')]);
  const dicuba: string[] = [];
  const storDipegang: Stor = {
    ...stor,
    async cipta(b, emel) {
      dicuba.push(emel);
      if (dipegang.has(emel)) throw Object.assign(new Error('email_exists'), { code: 'email_exists' });
      return 'akaun-baharu';
    },
  };
  assert.deepEqual(await padan({ sub: 'nyahpaut', email: '' }, storDipegang), { keputusan: 'sintetik', userId: 'akaun-baharu' });
  assert.deepEqual(dicuba, [binaEmelSintetik(platform, 'nyahpaut'), binaEmelSintetik(platform, 'nyahpaut', 1)]);
  assert.match(dicuba[1], /^lti-[0-9a-f]{32}@lti\.kuizen\.invalid$/);
  dicuba.length = 0;
  // Ralat lain tidak diulang, dan e-mel sebenar tidak diberi generasi.
  await assert.rejects(padan({ sub: 'rosak', email: '' }, {
    ...stor, async cipta(_b, emel) { dicuba.push(emel); throw new Error('Auth rosak'); },
  }), /Auth rosak/);
  assert.equal(dicuba.length, 1);

  const ahli = new Set<string>();
  const sumber = new Set<string>();
  const launch = new Map<string, string | null>();
  const storKelas: Parameters<typeof uruskanKonteks>[4] = {
    async simpanSumber(r) {
      const id = r.context_id + '/' + r.resource_link_id;
      sumber.add(id);
      assert.equal(r.topic_code, 'TOPIK-1');
      return id;
    },
    async simpanLaunch(r) { launch.set(r.resource_link_id + '/' + r.user_id, r.lineitem_url); },
    async daftar(id, user, platformId, sub) {
      assert.equal(platformId, platform);
      assert.equal(sub, tuntutan.sub);
      ahli.add(id + '/' + user);
      return 'daftar';
    },
    async pendidik(_id, user) { return user === 'pemilik' || user === 'diterima'; },
  };
  const t = { ...tuntutan, custom: { topic_code: ' topik-1 ' }, endpoint: { lineitem: 'https://example.test/item' } };
  const kursus = { id: 'kursus1', class_id: 'kelas1', resourceId: 'sumber', platform };
  for (let i = 0; i < 2; i++) await uruskanKonteks(kursus, t, 'peserta', 'pelajar', storKelas);
  assert.deepEqual(Array.from(ahli), ['kelas1/peserta']);
  assert.deepEqual(await uruskanKonteks({ ...kursus, id: 'kursus2', class_id: null }, t, 'peserta', 'pelajar', storKelas),
    { keputusan: 'konteks_belum_dipautkan', sumber: 'kursus2/sumber' });
  for (const user of ['pemilik', 'diterima', 'dijemput', 'baharu']) {
    assert.deepEqual(await uruskanKonteks(kursus, t, user, 'pengajar', storKelas),
      { keputusan: 'kelas_dipautkan', pendidikKelas: ['pemilik', 'diterima'].includes(user), sumber: 'kursus1/sumber' });
  }
  for (const keputusan of ['kelas_diarkib', 'kelas_tamat', 'peserta_dibuang', 'akaun_disekat'] as const) {
    assert.deepEqual(await uruskanKonteks(kursus, t, 'peserta', 'pelajar', {
      ...storKelas,
      async daftar() { return keputusan; },
      async simpanLaunch() { assert.fail('Pelancaran yang disekat direkod'); },
    }), { keputusan });
  }
  assert.equal(sumber.size, 2);
  assert.equal(launch.get('kursus2/sumber/peserta'), t.endpoint.lineitem);
  assert.deepEqual(Array.from(ahli), ['kelas1/peserta']);
  console.log('LULUS: peranan, padanan, ulangan, pemisahan kursus dan daftar kelas LTI');
}

utama().catch(ralat => { console.error(ralat); process.exitCode = 1; });
