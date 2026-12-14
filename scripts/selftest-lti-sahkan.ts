import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as tunggu } from 'node:timers/promises';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { NextRequest } from 'next/server';
import { hashOidc, mulaOidc } from '../src/lib/lti/oidc';
import { terimaLaunch } from '../src/lib/lti/sahkan';
import type { PlatformOidc, StateOidc } from '../src/lib/lti/jenis';

const asas = 'https://kuizen.fun';
const launch = asas + '/lti/launch';
const deep = asas + '/lti/deeplink';
const tuntutan = 'https://purl.imsglobal.org/spec/lti/claim/';
const issuer = 'https://platform.example';
const client = 'kuizen-test';
const nonce = randomBytes(32).toString('base64url');

async function utama() {
  process.env.LTI_TOOL_BASE_URL = asas;
  process.env.LTI_ALLOW_LOCAL_HTTP = '1';
  process.env.LTI_AUTO_PENDING_ISSUERS = 'https://mooc.upsi.edu.my';
  const [lama, baharu, asing] = await Promise.all(Array.from({ length: 3 }, () => generateKeyPair('RS256')));
  const kunciLama = { ...await exportJWK(lama.publicKey), kid: 'lama', alg: 'RS256' };
  const kunciBaharu = { ...await exportJWK(baharu.publicKey), kid: 'baharu', alg: 'RS256' };
  let keys = [kunciLama];
  let muat = 0;
  const server = createServer((_req, res) => {
    muat++;
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys }));
  });
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  try {
    const alamat = server.address();
    assert(alamat && typeof alamat !== 'string');
    const platform: PlatformOidc = {
      id: 'platform-ujian', issuer, client_id: client, deployment_ids: ['daftar', 'kedua'], status: 'aktif',
      auth_login_url: 'https://platform.example/auth?asal=1', jwks_url: `http://localhost:${alamat.port}/jwks`,
    };
    const stateDb = new Map<string, StateOidc>();
    const stor = {
      async cari(hash: string) {
        const state = stateDb.get(hash);
        return state ? { state, platform } : null;
      },
      async makan(hash: string, hashNonce: string) {
        if (stateDb.get(hash)?.nonce_hash !== hashNonce) return false;
        return stateDb.delete(hash);
      },
    };
    const kini = () => Math.floor(Date.now() / 1000);
    const tuntutanToken = (extra: JWTPayload = {}): JWTPayload => ({
      iss: issuer, aud: client, sub: 'pengguna-ujian', iat: kini(), exp: kini() + 120, nonce,
      [tuntutan + 'deployment_id']: 'daftar', [tuntutan + 'version']: '1.3.0',
      [tuntutan + 'message_type']: 'LtiResourceLinkRequest', [tuntutan + 'target_link_uri']: launch, ...extra,
    });
    const token = (extra: JWTPayload = {}, key = lama.privateKey, kid = 'lama') => new SignJWT(tuntutanToken(extra))
      .setProtectedHeader({ alg: 'RS256', kid }).sign(key);
    const state = (sasaran = launch, hashNonce = hashOidc(nonce), deployment = 'daftar') => {
      const nilai = randomBytes(32).toString('base64url');
      const hash = hashOidc(nilai);
      stateDb.set(hash, {
        state_hash: hash, nonce_hash: hashNonce, platform_id: platform.id, target_link_uri: sasaran,
        deployment_id: deployment,
      });
      return nilai;
    };
    let ip = 0;
    const hantar = (jwt: string, nilai: string, jenis: 'launchUrl' | 'deepLinkUrl' = 'launchUrl', alamatIp = String(++ip)) =>
      terimaLaunch(new NextRequest(jenis === 'launchUrl' ? launch : deep, {
        method: 'POST', headers: { 'x-real-ip': alamatIp }, body: new URLSearchParams({ state: nilai, id_token: jwt }),
      }), jenis, stor);
    const semak = async (nama: string, respons: Promise<Response>, status: number) => {
      assert.equal((await respons).status, status, nama);
      console.log('LULUS: ' + nama);
    };

    const sah = await token();
    await semak('tandatangan salah', hantar(await token({}, asing.privateKey), state()), 400);
    await tunggu(1_100);
    await semak('kid tidak wujud', hantar(await token({}, lama.privateKey, 'tiada'), state()), 400);
    const hs = await new SignJWT(tuntutanToken()).setProtectedHeader({ alg: 'HS256', kid: 'lama' }).sign(randomBytes(32));
    await semak('alg HS256', hantar(hs, state()), 400);
    const tiadaAlg = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    await semak('alg none', hantar(tiadaAlg + '.' + sah.split('.')[1] + '.', state()), 400);
    for (const [nama, extra] of Object.entries({
      'issuer salah': { iss: 'https://asing.example' }, 'aud salah': { aud: 'asing' },
      'azp salah': { azp: 'asing' }, 'aud berbilang tanpa azp': { aud: [client, 'asing'] },
      'exp lalu': { exp: kini() - 1 }, 'iat masa depan': { iat: kini() + 90 },
      'deployment tidak berdaftar': { [tuntutan + 'deployment_id']: 'asing' },
      'deployment berlainan daripada login': { [tuntutan + 'deployment_id']: 'kedua' },
      'version 1.1': { [tuntutan + 'version']: '1.1' },
      'message_type lain': { [tuntutan + 'message_type']: 'LtiOtherRequest' },
      'deep linking ke launch': { [tuntutan + 'message_type']: 'LtiDeepLinkingRequest' },
      'sasaran JWT salah': { [tuntutan + 'target_link_uri']: deep },
    })) await semak(nama, hantar(await token(extra), state()), 400);
    await semak('nonce salah', hantar(sah, state(launch, hashOidc('asing'))), 400);
    await semak('state tidak sepadan', hantar(sah, randomBytes(32).toString('base64url')), 400);
    const luput = state();
    stateDb.delete(hashOidc(luput));
    await semak('state luput tidak tersedia daripada stor', hantar(sah, luput), 400);
    const sekali = state();
    const serentak = await Promise.all([hantar(sah, sekali), hantar(sah, sekali)]);
    assert.deepEqual(serentak.map(res => res.status).sort(), [200, 400]);
    await semak('nonce dan state diguna semula', hantar(sah, sekali), 400);
    await semak('nonce lama dengan state lain', hantar(sah, state(launch, hashOidc('baharu'))), 400);
    await semak('aud berbilang dengan azp sah', hantar(await token({ aud: [client, 'lain'], azp: client }), state()), 200);
    await semak('deep linking di laluan betul', hantar(await token({
      [tuntutan + 'message_type']: 'LtiDeepLinkingRequest', [tuntutan + 'target_link_uri']: deep,
    }), state(deep), 'deepLinkUrl'), 200);
    keys = [kunciLama, kunciBaharu];
    await tunggu(1_100);
    const sebelum = muat;
    await semak('putaran kid baharu', hantar(await token({}, baharu.privateKey, 'baharu'), state()), 200);
    assert.equal(muat - sebelum, 1);

    const calon = new Set<string>();
    const disimpan: StateOidc[] = [];
    const storLogin = {
      async cari(iss: string, id: string) { return iss === issuer && id === client ? platform : null; },
      async calon(iss: string, id: string) { calon.add(iss + ' ' + id); return true; },
      async simpan(row: StateOidc) { disimpan.push(row); },
    };
    const login = (extra: Record<string, string> = {}, alamatIp = 'login-' + ++ip, post = false) => {
      const params = new URLSearchParams({
        iss: issuer, client_id: client, login_hint: 'login', target_link_uri: launch,
        lti_deployment_id: 'daftar', lti_message_hint: 'mesej', ...extra,
      });
      const headers = { 'x-real-ip': alamatIp };
      return mulaOidc(new NextRequest(asas + '/lti/login' + (post ? '' : '?' + params), {
        headers, ...(post ? { method: 'POST', body: params } : {}),
      }), storLogin);
    };
    const redirect = await login({}, undefined, true);
    assert.equal(redirect.status, 302);
    const url = new URL(redirect.headers.get('location')!);
    const stateRedirect = url.searchParams.get('state')!;
    const nonceRedirect = url.searchParams.get('nonce')!;
    assert.equal(url.origin + url.pathname, 'https://platform.example/auth');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      asal: '1', scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none',
      client_id: client, redirect_uri: launch, login_hint: 'login', lti_message_hint: 'mesej',
      state: stateRedirect, nonce: nonceRedirect,
    });
    assert.match(stateRedirect, /^[A-Za-z0-9_-]{43}$/);
    assert.match(nonceRedirect, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(disimpan.length, 1);
    assert.equal(disimpan[0].state_hash, hashOidc(stateRedirect));
    assert.equal(disimpan[0].nonce_hash, hashOidc(nonceRedirect));
    for (let i = 0; i < 2; i++) {
      const respons = await login({ iss: 'https://mooc.upsi.edu.my' });
      assert.equal(respons.status, 403);
      assert.match(await respons.text(), /awaiting approval/);
    }
    await semak('issuer asing', login({ iss: 'https://asing.example' }), 403);
    assert.equal(calon.size, 1);
    await semak('hos sasaran asing', login({ target_link_uri: 'https://asing.example/lti/launch' }), 400);
    for (let i = 0; i < 30; i++) {
      assert.equal((await login({ target_link_uri: 'invalid' }, 'kadar-login')).status, 400);
      assert.equal((await hantar(sah, 'invalid', 'launchUrl', 'kadar-launch')).status, 400);
    }
    for (const respons of [
      await login({}, 'kadar-login'), await hantar(sah, state(), 'launchUrl', 'kadar-launch'),
    ]) {
      assert.equal(respons.status, 429);
      assert(Number(respons.headers.get('retry-after')) > 0);
    }
    console.log('LULUS: login, pelancaran, calon, kadar, dan putaran JWKS palsu');
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

utama().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
