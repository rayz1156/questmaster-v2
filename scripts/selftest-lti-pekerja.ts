/**
 * KZ-LTI-E2: jadual cubaan semula dan peralihan status pekerja skor.
 * Stor, jam dan hantarSkor disuntik; kriteria 1 turut melalui pelayan AGS palsu.
 *
 * Jalankan: npx tsx scripts/selftest-lti-pekerja.ts
 */
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { BadanSkor, HasilSkor } from '../src/lib/lti/ags';
import {
  bulanSimpan, jalankanPekerjaSkor, mulaPekerjaSkor, selenggaraSkor, SELANG_BERSIH_MS, tentukanPeralihan,
  type KeputusanKerja, type KerjaSkor, type StorSkor,
} from '../src/lib/lti/pekerjaSkor';

let lulus = 0;
let gagal = 0;

async function uji(nama: string, semak: () => unknown) {
  try {
    await semak();
    lulus++;
    console.log('LULUS ' + nama);
  } catch (e) {
    gagal++;
    console.error('GAGAL ' + nama, e instanceof Error ? e.message : e);
  }
}

const platform = { id: 'ujian', client_id: 'klien', issuer: 'https://moodle.contoh', auth_token_url: 'https://moodle.contoh/token' };
const kerja = (ubah: Partial<KerjaSkor> = {}): KerjaSkor => ({
  versi: 1, cubaan: 0, lineitem: 'https://moodle.contoh/lineitem', sub: 'pelajar',
  markah: 80, kemajuan: 'FullyGraded', platform, ...ubah,
});
const ok: HasilSkor = { ok: true, statusHttp: 200, ralat: null, bolehCubaSemula: false };
const http503: HasilSkor = { ok: false, statusHttp: 503, ralat: 'Pelayan skor LTI membalas HTTP 503.', bolehCubaSemula: true };
const http400: HasilSkor = { ok: false, statusHttp: 400, ralat: 'Pelayan skor LTI membalas HTTP 400.', bolehCubaSemula: false };

/** Stor dalam ingatan: satu kerja bagi setiap id, peralihan direkodkan. */
function storPalsu(senarai: Record<string, KerjaSkor | null>) {
  const log: { id: string; versi: number; keputusan: KeputusanKerja }[] = [];
  const stor: StorSkor = {
    ambil: async (had) => Object.keys(senarai).slice(0, had).map((id) => ({ id, tuntutan: 't' })),
    mula: async ({ id }) => senarai[id],
    siap: async ({ id }, versi, keputusan) => void log.push({ id, versi, keputusan }),
  };
  return { stor, log };
}

async function main() {
  const masa = new Date('2026-12-14T02:00:00Z');

  await uji('503 lima kali: selang 1, 2, 4, 8 minit, gagal selepas cubaan ke-5, 5 log', async () => {
    const semasa = kerja();
    const { stor, log } = storPalsu({ a: semasa });
    let jam = masa;
    const selang: number[] = [];
    for (let i = 0; i < 5; i++) {
      await jalankanPekerjaSkor(stor, async () => http503, () => jam);
      const k = log[i].keputusan;
      semasa.cubaan = k.cubaan;
      if (k.cubaSelepas) {
        selang.push((k.cubaSelepas.getTime() - jam.getTime()) / 60_000);
        jam = k.cubaSelepas;
      }
    }
    assert.deepEqual(selang, [1, 2, 4, 8]);
    assert.deepEqual(log.map((l) => l.keputusan.status), ['menunggu', 'menunggu', 'menunggu', 'menunggu', 'gagal']);
    assert.equal(log[4].keputusan.cubaan, 5);
    assert.equal(log[4].keputusan.statusHttp, 503);
    assert.equal(log.length, 5);
  });

  await uji('berjaya tidak menambah cubaan; ralat kekal terus gagal', () => {
    assert.deepEqual(tentukanPeralihan(3, ok, masa), { status: 'berjaya', cubaan: 3, cubaSelepas: null });
    assert.deepEqual(tentukanPeralihan(0, http400, masa), { status: 'gagal', cubaan: 1, cubaSelepas: null });
  });

  await uji('markah sebenar dihantar; PendingManual tanpa scoreGiven; cap masa ialah masa hantar', async () => {
    const { stor, log } = storPalsu({
      a: kerja({ markah: 41 }), b: kerja({ markah: null, kemajuan: 'PendingManual', versi: 3 }),
    });
    const dihantar: BadanSkor[] = [];
    assert.equal(await jalankanPekerjaSkor(stor, async (_p, _l, badan) => (dihantar.push(badan), ok), () => masa), 2);
    assert.equal(dihantar[0].scoreGiven, 41);
    assert.ok(!('scoreGiven' in dihantar[1]));
    assert.equal(dihantar[1].gradingProgress, 'PendingManual');
    assert.equal(dihantar[1].comment, 'Menunggu penilaian pendidik');
    assert.ok(!('comment' in dihantar[0]));
    assert.equal(dihantar[0].timestamp, masa.toISOString());
    assert.equal(log[1].versi, 3);
    assert.deepEqual(log[0].keputusan.badan, dihantar[0]);
  });

  await uji('pegangan hilang dilangkau; data rosak gagal tanpa dihantar', async () => {
    const { stor, log } = storPalsu({ hilang: null, rosak: kerja({ sub: '' }), jenis: kerja({ kemajuan: 'Failed' as 'FullyGraded' }) });
    let hantaran = 0;
    await jalankanPekerjaSkor(stor, async () => (hantaran++, ok), () => masa);
    assert.equal(hantaran, 0);
    assert.deepEqual(log.map((l) => [l.id, l.keputusan.status]), [['rosak', 'gagal'], ['jenis', 'gagal']]);
  });

  await uji('ralat tidak dijangka boleh dicuba semula; satu kerja rosak tidak menghentikan kumpulan', async () => {
    const { stor, log } = storPalsu({ a: kerja(), b: kerja(), c: kerja() });
    const asal = stor.mula;
    stor.mula = async (t) => {
      if (t.id === 'b') throw new Error('DB terputus');
      return asal(t);
    };
    const cetak = console.error;
    console.error = () => {};
    try {
      await jalankanPekerjaSkor(stor, async () => { throw new Error('tidak dijangka'); }, () => masa);
    } finally {
      console.error = cetak;
    }
    assert.deepEqual(log.map((l) => [l.id, l.keputusan.status]), [['a', 'menunggu'], ['c', 'menunggu']]);
  });

  await uji('pelayan AGS palsu menerima 80', async () => {
    const diterima: { url?: string; jenis?: string; badan: Record<string, unknown> }[] = [];
    const pelayan = createServer((req, res) => {
      let isi = '';
      req.on('data', (d) => (isi += d));
      req.on('end', () => {
        if (req.url === '/token') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ access_token: 'token-ujian', token_type: 'Bearer', expires_in: 3600 }));
          return;
        }
        diterima.push({ url: req.url, jenis: req.headers['content-type'], badan: JSON.parse(isi) });
        res.statusCode = 200;
        res.end();
      });
    });
    await new Promise<void>((r) => pelayan.listen(0, 'localhost', r));
    const alamat = pelayan.address();
    assert.ok(alamat && typeof alamat === 'object');
    const hos = `http://localhost:${alamat.port}`;
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    Object.assign(process.env, {
      NODE_ENV: 'test',
      LTI_ALLOW_LOCAL_HTTP: '1',
      LTI_PRIVATE_KEY_PEM: privateKey.export({ format: 'pem', type: 'pkcs8' }),
      LTI_PRIVATE_KEY_KID: 'ujian',
    });
    try {
      const { stor, log } = storPalsu({
        a: kerja({ lineitem: hos + '/lineitem', platform: { ...platform, issuer: hos, auth_token_url: hos + '/token' } }),
      });
      await jalankanPekerjaSkor(stor);
      assert.equal(diterima.length, 1);
      assert.equal(diterima[0].url, '/lineitem/scores');
      assert.equal(diterima[0].jenis, 'application/vnd.ims.lis.v1.score+json');
      assert.equal(diterima[0].badan.scoreGiven, 80);
      assert.equal(diterima[0].badan.gradingProgress, 'FullyGraded');
      assert.equal(log[0].keputusan.status, 'berjaya');
      assert.ok(!JSON.stringify(log).includes('token-ujian'));
    } finally {
      pelayan.close();
    }
  });

  await uji('selenggara: tertunda setiap pusingan, pembersihan sekali sehari, gagal dicuba semula', async () => {
    const dipanggil: string[] = [];
    let ralatBersih = true;
    const rpc = async (nama: string, argumen: Record<string, unknown>) => {
      dipanggil.push(nama + ':' + Object.values(argumen).join());
      return { error: nama === 'qm_lti_bersih_data' && ralatBersih ? { message: 'DB terputus' } : null };
    };
    const keadaan = { bersihPada: 0 };
    const cetak = console.error;
    console.error = () => {};
    try {
      await selenggaraSkor(rpc, keadaan, () => masa, 12);
    } finally {
      console.error = cetak;
    }
    assert.equal(keadaan.bersihPada, 0);
    ralatBersih = false;
    await selenggaraSkor(rpc, keadaan, () => masa, 12);
    await selenggaraSkor(rpc, keadaan, () => new Date(masa.getTime() + SELANG_BERSIH_MS - 1), 12);
    await selenggaraSkor(rpc, keadaan, () => new Date(masa.getTime() + SELANG_BERSIH_MS), 6);
    assert.deepEqual(dipanggil.filter((d) => d.startsWith('qm_lti_bersih')), [
      'qm_lti_bersih_data:12', 'qm_lti_bersih_data:12', 'qm_lti_bersih_data:6',
    ]);
    assert.equal(dipanggil.filter((d) => d === 'qm_lti_cuba_tertunda:20').length, 4);
    assert.deepEqual([undefined, '', '0', '121', '1.5', 'abc', '24'].map(bulanSimpan), [12, 12, 12, 12, 12, 12, 24]);
  });

  await uji('tanpa LTI_PRIVATE_KEY_PEM pekerja tidak dimulakan', () => {
    delete process.env.LTI_PRIVATE_KEY_PEM;
    mulaPekerjaSkor();
    assert.equal((globalThis as { __kzPekerjaSkor?: unknown }).__kzPekerjaSkor, undefined);
  });

  console.log(`${lulus} lulus, ${gagal} gagal`);
  if (gagal) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
