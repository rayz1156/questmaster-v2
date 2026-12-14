import assert from 'node:assert/strict';
import { Console } from 'node:console';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import { Writable } from 'node:stream';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { GET } from '../src/app/lti/jwks/route';
import { binaBadanSkor, hantarSkor, urlSkor } from '../src/lib/lti/ags';
import { dapatkanTokenLti } from '../src/lib/lti/token';

let lulus = 0;
let gagal = 0;

async function uji(nama: string, semak: () => unknown) {
  try {
    await semak();
    lulus++;
    console.log('LULUS ' + nama);
  } catch {
    gagal++;
    console.error('GAGAL ' + nama);
  }
}

async function main() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    LTI_ALLOW_LOCAL_HTTP: '1',
    LTI_PRIVATE_KEY_PEM: privateKey.export({ format: 'pem', type: 'pkcs8' }),
    LTI_PRIVATE_KEY_KID: 'ags-ujian',
  });
  delete process.env.LTI_RETIRED_PUBLIC_JWKS;

  const jwks = createLocalJWKSet(await (await GET()).json());
  const clientId = 'klien-ujian';
  const jti = new Set<string>();
  const giliranStatus: number[] = [];
  const hantaran: unknown[] = [];
  let tokenDiminta = 0;
  let laluanLain = 0;
  let tempohToken = 3600;
  let statusToken = 200;
  let saizResponsToken: number | undefined;
  let sasaranUbahHala = '';
  const penerima = createServer((_req, res) => {
    laluanLain++;
    res.writeHead(204).end();
  });

  let urlToken = '';
  const pelayan = createServer(async (req, res) => {
    try {
      const bahagian: Buffer[] = [];
      for await (const data of req) bahagian.push(data);
      const body = Buffer.concat(bahagian).toString();
      assert.equal(req.method, 'POST');
      if (req.url === '/token') {
        tokenDiminta++;
        assert.match(req.headers['content-type'] ?? '', /^application\/x-www-form-urlencoded/);
        const form = new URLSearchParams(body);
        assert.equal(form.get('grant_type'), 'client_credentials');
        assert.equal(form.get('client_assertion_type'), 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer');
        const skop = form.get('scope');
        if (skop !== 'https://purl.imsglobal.org/spec/lti-ags/scope/score') {
          assert.equal(skop, 'https://purl.imsglobal.org/spec/lti-ags/scope/score https://purl.imsglobal.org/spec/lti-ags/scope/lineitem https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly');
        }
        const { payload } = await jwtVerify(form.get('client_assertion') ?? '', jwks, {
          issuer: clientId, subject: clientId, audience: urlToken, algorithms: ['RS256'],
          requiredClaims: ['iat', 'exp', 'jti'],
        });
        assert.ok(payload.jti && !jti.has(payload.jti));
        assert.ok(payload.exp! - payload.iat! > 0 && payload.exp! - payload.iat! <= 300);
        jti.add(payload.jti);
        if (statusToken === 307) res.setHeader('Location', sasaranUbahHala);
        const json = JSON.stringify({
          access_token: `token-ujian-${tokenDiminta}`, expires_in: tempohToken, token_type: 'Bearer',
          ...(saizResponsToken === undefined ? {} : { nota: 'Sah untuk ujian saiz: é' }),
        });
        res.writeHead(statusToken, { 'Content-Type': 'application/json' });
        if (saizResponsToken !== undefined) {
          res.write(json);
          res.end(' '.repeat(saizResponsToken - Buffer.byteLength(json)));
        } else {
          res.end(json);
        }
        return;
      }

      if (req.url === '/lineitems/5/lineitem/scores?type_id=2') {
        assert.equal(req.headers['content-type'], 'application/vnd.ims.lis.v1.score+json');
        assert.match(req.headers.authorization ?? '', /^Bearer token-ujian-\d+$/);
        hantaran.push(JSON.parse(body));
        const status = giliranStatus.shift() ?? 204;
        if (status === 307) res.setHeader('Location', sasaranUbahHala);
        if (status === 0) {
          req.socket.destroy();
          return;
        }
        res.writeHead(status).end(req.headers.authorization);
        return;
      }
      res.writeHead(404).end();
    } catch {
      res.writeHead(500).end();
    }
  });

  try {
    await Promise.all([
      new Promise<void>((resolve, reject) => pelayan.once('error', reject).listen(0, 'localhost', resolve)),
      new Promise<void>((resolve, reject) => penerima.once('error', reject).listen(0, '127.0.0.1', resolve)),
    ]);
    const alamat = pelayan.address();
    const alamatUbahHala = penerima.address();
    assert.ok(alamat && typeof alamat === 'object' && alamatUbahHala && typeof alamatUbahHala === 'object');
    const hos = `http://localhost:${alamat.port}`;
    sasaranUbahHala = `http://127.0.0.1:${alamatUbahHala.port}/alih`;
    urlToken = hos + '/token';
    const platform = { id: 'ujian', client_id: clientId, issuer: hos, auth_token_url: urlToken };
    const lineitem = hos + '/lineitems/5/lineitem?type_id=2';
    const masa = new Date('2026-12-14T02:00:00Z');
    const badan = binaBadanSkor({ sub: 'pelajar', scoreGiven: 72, gradingProgress: 'FullyGraded', masa });

    await uji('lima keadaan skor, markah sifar dan perpuluhan dikekalkan', () => {
      for (const [markah, kemajuan, dijangka] of [
        [72, 'FullyGraded', 72],
        [69.99, 'FullyGraded', 69.99],
        [null, 'PendingManual', undefined],
        [0, 'FullyGraded', 0],
        [100, 'FullyGraded', 100],
        [70, 'PendingManual', undefined],
      ] as const) {
        assert.deepEqual(binaBadanSkor({ sub: 'pelajar', scoreGiven: markah, gradingProgress: kemajuan, masa }), {
          userId: 'pelajar', scoreMaximum: 100, activityProgress: 'Completed',
          gradingProgress: kemajuan, timestamp: '2026-12-14T02:00:00.000Z',
          ...(dijangka === undefined ? {} : { scoreGiven: dijangka }),
          ...(kemajuan === 'PendingManual' ? { comment: 'Menunggu penilaian pendidik' } : {}),
        });
      }
    });

    await uji('URL skor dengan dan tanpa query', () => {
      assert.equal(urlSkor(lineitem), hos + '/lineitems/5/lineitem/scores?type_id=2');
      assert.equal(urlSkor(hos + '/lineitems/5/lineitem/'), hos + '/lineitems/5/lineitem/scores');
    });

    await uji('badan skor tidak sah ditolak dengan ralat khusus sebelum permintaan', async () => {
      const mula = tokenDiminta;
      const jumlahHantaran = hantaran.length;
      for (const [ubah, ralat] of [
        [{ scoreGiven: undefined }, /scoreGiven diperlukan.*FullyGraded/],
        [{ scoreGiven: -1 }, /scoreGiven mesti antara 0 hingga scoreMaximum/],
        [{ scoreGiven: 101 }, /scoreGiven mesti antara 0 hingga scoreMaximum/],
        [{ scoreGiven: NaN }, /scoreGiven mesti antara 0 hingga scoreMaximum/],
        [{ scoreGiven: Infinity }, /scoreGiven mesti antara 0 hingga scoreMaximum/],
        [{ userId: '' }, /userId LTI tidak boleh kosong/],
        [{ userId: '  ' }, /userId LTI tidak boleh kosong/],
        [{ gradingProgress: 'Failed' as 'FullyGraded' }, /gradingProgress LTI tidak sah/],
        [{ gradingProgress: 'Pending' as 'PendingManual' }, /gradingProgress LTI tidak sah/],
      ] as const) {
        const tidakSah = { ...badan, ...ubah };
        assert.throws(() => binaBadanSkor({
          sub: tidakSah.userId, scoreGiven: tidakSah.scoreGiven ?? null, gradingProgress: tidakSah.gradingProgress, masa,
        }), ralat);
        const hasil = await hantarSkor(platform, lineitem, tidakSah);
        assert.equal(hasil.statusHttp, null);
        assert.equal(hasil.bolehCubaSemula, false);
        assert.match(hasil.ralat ?? '', ralat);
      }
      assert.equal(tokenDiminta, mula);
      assert.equal(hantaran.length, jumlahHantaran);
    });

    await uji('dua penghantaran berkongsi token sah yang disahkan dengan JWKS', async () => {
      const mula = tokenDiminta;
      assert.ok((await hantarSkor(platform, lineitem, badan)).ok);
      assert.ok((await hantarSkor(platform, lineitem, { ...badan, gradingProgress: 'PendingManual' })).ok);
      assert.equal(tokenDiminta, mula + 1);
      assert.deepEqual(hantaran.at(-2), badan);
      const { scoreGiven, ...tanpaMarkah } = badan;
      assert.deepEqual(hantaran.at(-1), { ...tanpaMarkah, gradingProgress: 'PendingManual', comment: 'Menunggu penilaian pendidik' });
    });

    await uji('cache diasingkan mengikut platform dan skop, serta berkongsi permintaan serentak', async () => {
      const mula = tokenDiminta;
      const lain = { ...platform, id: 'platform-lain' };
      const skop = 'https://purl.imsglobal.org/spec/lti-ags/scope/score';
      const [satu, dua] = await Promise.all([dapatkanTokenLti(lain), dapatkanTokenLti(lain)]);
      assert.ok(satu === dua);
      assert.ok(await dapatkanTokenLti(lain, skop) !== satu);
      assert.equal(tokenDiminta, mula + 2);
    });

    await uji('baki hayat 60 saat memerlukan token baharu', async () => {
      const mula = tokenDiminta;
      const singkat = { ...platform, id: 'tempoh-singkat' };
      tempohToken = 60;
      try {
        await dapatkanTokenLti(singkat);
        await dapatkanTokenLti(singkat);
        assert.equal(tokenDiminta, mula + 2);
      } finally {
        tempohToken = 3600;
      }
    });

    await uji('tempoh cache dihadkan kepada 3600 saat dengan margin 60 saat', async () => {
      const mula = tokenDiminta;
      const panjang = { ...platform, id: 'tempoh-panjang' };
      const jamAsal = Date.now;
      const masaMula = jamAsal();
      tempohToken = 1e12;
      try {
        Date.now = () => masaMula;
        await dapatkanTokenLti(panjang);
        Date.now = () => masaMula + 3_539_999;
        await dapatkanTokenLti(panjang);
        assert.equal(tokenDiminta, mula + 1);
        Date.now = () => masaMula + 3_540_000;
        await dapatkanTokenLti(panjang);
        assert.equal(tokenDiminta, mula + 2);
      } finally {
        Date.now = jamAsal;
        tempohToken = 3600;
      }
    });

    await uji('respons token beralir diterima pada 64 KiB dan ditolak apabila melebihi had', async () => {
      const platformSaiz = { ...platform, id: 'saiz-token' };
      try {
        saizResponsToken = 64 * 1024;
        await dapatkanTokenLti(platformSaiz);
        saizResponsToken++;
        await assert.rejects(dapatkanTokenLti({ ...platformSaiz, id: 'terlalu-besar' }), {
          message: 'Respons token LTI melebihi 64 KiB.', statusHttp: 200, bolehCubaSemula: false,
        });
      } finally {
        saizResponsToken = undefined;
      }
    });

    await uji('503, 429 dan gangguan rangkaian boleh dicuba semula; 400 dan 403 dihentikan', async () => {
      for (const [status, boleh] of [[503, true], [429, true], [400, false], [403, false], [0, true]] as const) {
        giliranStatus.push(status);
        const hasil = await hantarSkor(platform, lineitem, badan);
        assert.equal(hasil.statusHttp, status || null);
        assert.equal(hasil.bolehCubaSemula, boleh);
        assert.ok(hasil.ralat && hasil.ralat.length <= 500 && !hasil.ralat.includes('token-ujian-'));
      }
    });

    await uji('401 meminta token baharu sekali sahaja dan jti kekal unik', async () => {
      const mula = tokenDiminta;
      giliranStatus.push(401, 204);
      assert.ok((await hantarSkor(platform, lineitem, badan)).ok);
      assert.equal(tokenDiminta, mula + 1);
      giliranStatus.push(401, 401);
      const hasil = await hantarSkor(platform, lineitem, badan);
      assert.equal(hasil.statusHttp, 401);
      assert.equal(hasil.bolehCubaSemula, false);
      assert.equal(tokenDiminta, mula + 2);
      assert.equal(jti.size, tokenDiminta);
    });

    await uji('hos asing dan URL token tidak sah ditolak sebelum permintaan', async () => {
      const mula = tokenDiminta;
      const jumlahHantaran = hantaran.length;
      const asing = await hantarSkor(platform, 'https://lms.contoh.invalid/lineitems/1', badan);
      assert.equal(asing.statusHttp, null);
      assert.equal(asing.bolehCubaSemula, false);
      const tokenTidakSah = await hantarSkor({ ...platform, auth_token_url: sasaranUbahHala }, lineitem, badan);
      assert.equal(tokenTidakSah.statusHttp, null);
      assert.equal(laluanLain, 0);
      assert.equal(tokenDiminta, mula);
      assert.equal(hantaran.length, jumlahHantaran);
    });

    await uji('port berlainan ditolak untuk token dan lineitem sebelum permintaan', async () => {
      const mula = tokenDiminta;
      const jumlahHantaran = hantaran.length;
      const portLain = `http://localhost:${alamatUbahHala.port}/alih`;
      const token = await hantarSkor({ ...platform, auth_token_url: portLain }, lineitem, badan);
      assert.match(token.ralat ?? '', /Hos atau port token LTI/);
      const skor = await hantarSkor(platform, portLain, badan);
      assert.match(skor.ralat ?? '', /Hos atau port lineitem LTI/);
      assert.equal(laluanLain, 0);
      assert.equal(tokenDiminta, mula);
      assert.equal(hantaran.length, jumlahHantaran);
    });

    await uji('IP dalaman ditolak untuk kedua-dua URL dalam mod produksi', async () => {
      const fetchAsal = globalThis.fetch;
      const modAsal = process.env.NODE_ENV;
      let jumlahPermintaan = 0;
      try {
        Object.assign(process.env, { NODE_ENV: 'production' });
        globalThis.fetch = async () => {
          jumlahPermintaan++;
          return new Response(null, { status: 403 });
        };
        for (const hosDalaman of ['https://127.0.0.1', 'https://10.1.2.3', 'https://[::ffff:127.0.0.1]']) {
          const dalaman = { ...platform, issuer: hosDalaman, auth_token_url: hosDalaman + '/token' };
          await assert.rejects(dapatkanTokenLti({ ...dalaman, issuer: 'https://lms.contoh.invalid' }), /URL token atau issuer LTI tidak sah/);
          assert.throws(() => urlSkor(hosDalaman + '/lineitem'), /public host/);
          const hasil = await hantarSkor(dalaman, hosDalaman + '/lineitem', badan);
          assert.match(hasil.ralat ?? '', /URL platform atau lineitem LTI tidak sah/);
        }
        assert.equal(jumlahPermintaan, 0);
      } finally {
        globalThis.fetch = fetchAsal;
        Object.assign(process.env, { NODE_ENV: modAsal });
      }
    });

    await uji('token akses tiada dalam log atau ralat walaupun badan respons memulangkannya', async () => {
      const konsolAsal = globalThis.console;
      let output = '';
      const tangkap = new Writable({
        write(bait, _encoding, siap) {
          output += bait.toString();
          siap();
        },
      });
      try {
        globalThis.console = new Console(tangkap, tangkap);
        statusToken = 403;
        const ralatToken = await hantarSkor({ ...platform, id: 'log-token' }, lineitem, badan);
        assert.equal(ralatToken.ralat, 'Pelayan token LTI membalas HTTP 403.');
        statusToken = 200;
        giliranStatus.push(403);
        const ralatSkor = await hantarSkor(platform, lineitem, badan);
        assert.equal(ralatSkor.ralat, 'Pelayan skor LTI membalas HTTP 403.');
      } finally {
        statusToken = 200;
        globalThis.console = konsolAsal;
      }
      assert.equal(output.includes('token-ujian-'), false);
    });

    await uji('token dan skor menolak ubah hala', async () => {
      statusToken = 307;
      try {
        const hasil = await hantarSkor({ ...platform, id: 'ubah-hala' }, lineitem, badan);
        assert.equal(hasil.statusHttp, 307);
        assert.equal(hasil.bolehCubaSemula, false);
      } finally {
        statusToken = 200;
      }
      giliranStatus.push(307);
      const hasil = await hantarSkor(platform, lineitem, badan);
      assert.equal(hasil.statusHttp, 307);
      assert.equal(hasil.bolehCubaSemula, false);
      assert.equal(laluanLain, 0);
    });
  } finally {
    await Promise.all([pelayan, penerima].map(p => new Promise<void>(resolve => p.close(() => resolve()))));
  }
  console.log(`${lulus} lulus, ${gagal} gagal`);
  if (gagal) process.exitCode = 1;
}

main().catch(() => {
  console.error('GAGAL menyediakan ujian AGS tempatan');
  process.exitCode = 1;
});
