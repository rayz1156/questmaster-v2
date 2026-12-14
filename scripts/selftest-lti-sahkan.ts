import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { NextRequest } from 'next/server';
import { hashOidc, mulaOidc } from '../src/lib/lti/oidc';
import { terimaLaunch } from '../src/lib/lti/sahkan';
import { petakanPeranan } from '../src/lib/lti/peranan';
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
  let statusJwks = 200;
  const masaSebenar = Date.now;
  const server = createServer((_req, res) => {
    muat++;
    res.writeHead(statusJwks, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys }));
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
      async cariPlatform(id: string) {
        return id === platform.id ? platform : null;
      },
      async makan(hash: string) {
        const state = stateDb.get(hash);
        stateDb.delete(hash);
        return state ?? null;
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
    const hantar = (jwt: string | null, nilai: string, jenis: 'launchUrl' | 'deepLinkUrl' = 'launchUrl',
      alamatIp = String(++ip), urus?: Parameters<typeof terimaLaunch>[3]) =>
      terimaLaunch(new NextRequest(jenis === 'launchUrl' ? launch : deep, {
        method: 'POST', headers: { 'x-real-ip': alamatIp },
        body: new URLSearchParams({ state: nilai, roles: 'Instructor', ...(jwt === null ? {} : { id_token: jwt }) }),
      }), jenis, stor, urus);
    const semak = async (nama: string, respons: Promise<Response>, status: number) => {
      assert.equal((await respons).status, status, nama);
      console.log('LULUS: ' + nama);
    };

    const sah = await token();
    for (let i = 0; i < 2; i++) {
      const kid = randomBytes(16).toString('hex');
      assert.equal((await hantar(await token({}, lama.privateKey, kid), state())).status, 400);
    }
    assert.equal(muat, 1);
    console.log('LULUS: dua kid rawak dalam 30 saat, satu ambilan JWKS');
    let panggilan = 0;
    const urus: Parameters<typeof terimaLaunch>[3] = async disahkan => {
      panggilan++;
      assert.equal(disahkan.platform_id, platform.id);
      assert.equal(disahkan.deployment_id, 'daftar');
      assert.equal(petakanPeranan(disahkan.roles), 'pelajar');
      return new Response(null, { status: 204 });
    };
    const tuntutanPeserta = { [tuntutan + 'roles']: ['Learner'], [tuntutan + 'custom']: { role: 'Instructor' } };
    await semak('Callback menerima peranan JWT sahaja', hantar(await token(tuntutanPeserta), state(), 'launchUrl', undefined, urus), 204);
    await semak('Tandatangan gagal tidak memanggil callback',
      hantar(await token(tuntutanPeserta, asing.privateKey), state(), 'launchUrl', undefined, urus), 400);
    assert.equal(panggilan, 1);
    const logRalat = console.error;
    const logCallback: unknown[][] = [];
    try {
      console.error = (...butiran) => { logCallback.push(butiran); };
      await semak('Ralat callback merekod kod sahaja', hantar(sah, state(), 'launchUrl', undefined, async () => {
        throw { code: '23505', message: 'ujian@example.test', details: 'Maklumat ujian' };
      }), 500);
    } finally {
      console.error = logRalat;
    }
    assert.deepEqual(logCallback, [['[LTI] Gagal memproses pelancaran', { kod: '23505' }]]);
    for (const [nama, jwt, jenis] of [
      ['tandatangan salah', await token({}, asing.privateKey), 'launchUrl'],
      ['token tiada', null, 'launchUrl'],
      ['laluan salah', sah, 'deepLinkUrl'],
    ] as const) {
      const nilai = state();
      await semak(nama, hantar(jwt, nilai, jenis), 400);
      assert.equal(stateDb.has(hashOidc(nilai)), false);
      assert.equal((await hantar(sah, nilai)).status, 400);
    }
    assert.equal(muat, 1);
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
    const permulaan = masaSebenar();
    Date.now = () => permulaan + 30_001;
    const sebelum = muat;
    await semak('putaran kid baharu', hantar(await token({}, baharu.privateKey, 'baharu'), state()), 200);
    assert.equal(muat - sebelum, 1);

    const platformAsal = platform.id;
    platform.id = 'platform-jwks-gagal';
    statusJwks = 500;
    const sebelumGagal = muat;
    const stateGagal = state();
    assert.equal((await hantar(sah, stateGagal)).status, 400);
    assert.equal(stateDb.has(hashOidc(stateGagal)), false);
    for (let i = 0; i < 5; i++) assert.equal((await hantar(sah, state())).status, 400);
    assert.equal(muat - sebelumGagal, 1);
    console.log('LULUS: JWKS 500 dan lima permintaan susulan, satu ambilan JWKS');
    statusJwks = 200;
    platform.id = platformAsal;
    await semak('platform lain kekal tersedia', hantar(sah, state()), 200);
    platform.id = 'platform-jwks-gagal';
    Date.now = () => permulaan + 60_000;
    assert.equal((await hantar(await token(), state())).status, 400);
    assert.equal(muat - sebelumGagal, 1);
    Date.now = () => permulaan + 60_001;
    await semak('JWKS dicuba semula selepas 30 saat', hantar(await token(), state()), 200);
    assert.equal(muat - sebelumGagal, 2);
    Date.now = masaSebenar;
    platform.id = platformAsal;

    const calon = new Set<string>();
    let panggilanCalon = 0;
    const disimpan: StateOidc[] = [];
    const storLogin = {
      async cari(iss: string, id: string) { return iss === issuer && id === client ? platform : null; },
      async calon(iss: string, id: string) { panggilanCalon++; calon.add(iss + ' ' + id); return true; },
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
    delete process.env.LTI_AUTO_PENDING_ISSUERS;
    await semak('issuer UPSI tanpa senarai automatik', login({ iss: 'https://mooc.upsi.edu.my' }), 403);
    process.env.LTI_AUTO_PENDING_ISSUERS = '';
    await semak('issuer UPSI dengan senarai automatik kosong', login({ iss: 'https://mooc.upsi.edu.my' }), 403);
    assert.equal(panggilanCalon, 2);
    await semak('hos sasaran asing', login({ target_link_uri: 'https://asing.example/lti/launch' }), 400);
    for (let i = 0; i < 20; i++) assert.equal((await login({}, 'kadar-hint', i % 2 === 0)).status, 302);
    const hadHint = await login({}, 'kadar-hint');
    assert.equal(hadHint.status, 429);
    assert(Number(hadHint.headers.get('retry-after')) > 0);
    assert.equal((await login({ login_hint: 'hint-lain' }, 'kadar-hint')).status, 302);
    assert.equal((await login({}, 'kadar-hint-ip-lain')).status, 302);
    for (let i = 0; i < 300; i++) {
      assert.equal((await login({ login_hint: 'hint-' + i }, 'kadar-login')).status, 302);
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
    Date.now = masaSebenar;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

utama().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
