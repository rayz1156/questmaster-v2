import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { GET } from '../src/app/lti/jwks/route';
import { muatKonfigLti } from '../src/lib/lti/konfig';
import { tandatangan } from '../src/lib/lti/kunci';

let lulus = 0;
let gagal = 0;

async function uji(nama: string, run: () => unknown) {
  try {
    await run();
    lulus++;
    console.log('LULUS ' + nama);
  } catch (error) {
    gagal++;
    console.error('GAGAL ' + nama, error);
  }
}

function janaKunci(modulusLength = 2048) {
  return generateKeyPairSync('rsa', { modulusLength });
}

async function main() {
  delete process.env.LTI_PRIVATE_KEY_PEM;
  delete process.env.LTI_PRIVATE_KEY_KID;
  delete process.env.LTI_RETIRED_PUBLIC_JWKS;
  delete process.env.LTI_TOOL_BASE_URL;

  await uji('tanpa env, GET membalas 503 dengan mesej tetap', async () => {
    const respons = await GET();
    assert.equal(respons.status, 503);
    assert.equal(respons.headers.get('Cache-Control'), 'no-store');
    assert.equal(await respons.text(), 'LTI keys are not configured.');
  });

  const semasa = janaKunci();
  const lama = janaKunci();
  const luput = janaKunci();
  const sekarang = Math.floor(Date.now() / 1000);

  process.env.LTI_PRIVATE_KEY_PEM = String(semasa.privateKey.export({
    format: 'pem',
    type: 'pkcs8',
  })).replace(/\n/g, '\\n');
  process.env.LTI_PRIVATE_KEY_KID = 'semasa';
  process.env.LTI_RETIRED_PUBLIC_JWKS = JSON.stringify({
    keys: [
      { ...lama.publicKey.export({ format: 'jwk' }), kid: 'lama', exp: sekarang + 3600, d: 'ujian' },
      { ...luput.publicKey.export({ format: 'jwk' }), kid: 'luput', exp: sekarang - 1 },
    ],
  });

  await uji('GET menerbitkan kunci semasa dan kunci lama yang masih sah', async () => {
    const respons = await GET();
    assert.equal(respons.status, 200);
    assert.equal(respons.headers.get('Cache-Control'), 'public, max-age=300');
    const { keys } = await respons.json();
    assert.deepEqual(keys.map((jwk: { kid: string }) => jwk.kid), ['semasa', 'lama']);
    for (const jwk of keys) {
      assert.deepEqual(Object.keys(jwk).sort(), ['alg', 'e', 'kid', 'kty', 'n', 'use']);
      assert.equal(jwk.kty, 'RSA');
      assert.equal(jwk.alg, 'RS256');
      assert.equal(jwk.use, 'sig');
      assert.match(jwk.n, /^[A-Za-z0-9_-]+$/);
      assert.match(jwk.e, /^[A-Za-z0-9_-]+$/);
    }
    assert.equal(keys[0].n, semasa.publicKey.export({ format: 'jwk' }).n);
    assert.equal(keys[1].n, lama.publicKey.export({ format: 'jwk' }).n);
  });

  await uji('JWT RS256 disahkan dengan JWKS daripada GET', async () => {
    const respons = await GET();
    const jwks = createLocalJWKSet(await respons.json());
    const jwt = await tandatangan({ mesej: 'ujian' }, {
      issuer: 'https://kuizen.fun',
      audience: 'platform-ujian',
      issuedAt: sekarang,
      expirationTime: sekarang + 60,
    });
    const { payload, protectedHeader } = await jwtVerify(jwt, jwks, {
      algorithms: ['RS256'],
      issuer: 'https://kuizen.fun',
      audience: 'platform-ujian',
      requiredClaims: ['iat', 'exp'],
    });
    assert.equal(payload.mesej, 'ujian');
    assert.equal(protectedHeader.kid, 'semasa');
  });

  await uji('tetapan JWKS rosak tidak didedahkan dalam respons', async () => {
    process.env.LTI_RETIRED_PUBLIC_JWKS = '{ rosak';
    const respons = await GET();
    assert.equal(respons.status, 503);
    assert.equal(await respons.text(), 'LTI keys are not configured.');
    delete process.env.LTI_RETIRED_PUBLIC_JWKS;
  });

  await uji('kunci RSA 1024 bit ditolak', async () => {
    process.env.LTI_PRIVATE_KEY_PEM = String(janaKunci(1024).privateKey.export({
      format: 'pem',
      type: 'pkcs8',
    }));
    await assert.rejects(() => tandatangan({}), /at least 2048 bits/);
    assert.equal((await GET()).status, 503);
  });

  await uji('URL alat dibina untuk domain yang diluluskan', () => {
    process.env.LTI_TOOL_BASE_URL = 'https://kuizen.fun/';
    assert.deepEqual(muatKonfigLti(), {
      baseUrl: 'https://kuizen.fun',
      loginUrl: 'https://kuizen.fun/lti/login',
      launchUrl: 'https://kuizen.fun/lti/launch',
      deepLinkUrl: 'https://kuizen.fun/lti/deeplink',
      jwksUrl: 'https://kuizen.fun/lti/jwks',
    });
    process.env.LTI_TOOL_BASE_URL = 'https://kuizen.fun.contoh.invalid';
    assert.throws(muatKonfigLti, /LTI_TOOL_BASE_URL/);
  });

  console.log(lulus + ' lulus, ' + gagal + ' gagal');
  if (gagal) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
