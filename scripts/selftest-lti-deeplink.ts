import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { bacaTetapanDeepLink, binaResponsDeepLink, htmlAutoHantar, urlPulangSah } from '../src/lib/lti/deeplink';
import { laluanSerahanSah } from '../src/lib/lti/destinasi';
import { muatJwksAwam } from '../src/lib/lti/kunci';
import { bolehDeepLink, petakanPeranan } from '../src/lib/lti/peranan';

const lti = 'https://purl.imsglobal.org/spec/lti/claim/';
const dl = 'https://purl.imsglobal.org/spec/lti-dl/claim/';
const issuer = 'https://moodle.example/lms';
const balik = 'https://moodle.example/lms/mod/lti/contentitem_return.php?course=2&id=1';

async function utama() {
  process.env.LTI_PRIVATE_KEY_PEM = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  process.env.LTI_PRIVATE_KEY_KID = 'ujian-dl';
  delete process.env.LTI_ALLOW_LOCAL_HTTP;

  // Peranan: hanya Instructor atau Administrator konteks.
  const vocab = 'http://purl.imsglobal.org/vocab/lis/v2/membership#';
  for (const r of ['Instructor', 'Administrator']) assert.ok(bolehDeepLink([vocab + r]));
  for (const r of [vocab + 'Learner', vocab + 'ContentDeveloper',
    'http://purl.imsglobal.org/vocab/lis/v2/institution/person#Instructor', 'https://asing.test/#Instructor']) {
    assert.equal(bolehDeepLink([r]), false, r);
  }
  assert.equal(petakanPeranan([vocab + 'ContentDeveloper']), 'pengajar');

  // Kriteria 6: URL pulang mesti seasal dengan platform.
  assert.equal(urlPulangSah(balik, issuer).href, balik);
  for (const jahat of ['https://evil.example/x', 'https://moodle.example.evil.example/x', 'http://moodle.example/x',
    'https://moodle.example:8443/x', 'https://moodle.example@evil.example/x', 'javascript:alert(1)',
    'https://127.0.0.1/x', '']) {
    assert.throws(() => urlPulangSah(jahat, issuer), jahat);
    assert.equal(bacaTetapanDeepLink({ deep_link_return_url: jahat, accept_types: ['ltiResourceLink'] }, issuer), null);
  }
  const tetapan = { deep_link_return_url: balik, accept_types: ['ltiResourceLink'], data: '{"a":"<&>"}' };
  assert.deepEqual(bacaTetapanDeepLink(tetapan, issuer), { returnUrl: balik, data: tetapan.data });
  assert.deepEqual(bacaTetapanDeepLink({ ...tetapan, data: undefined }, issuer), { returnUrl: balik, data: null });
  assert.equal(bacaTetapanDeepLink({ ...tetapan, accept_types: ['link'] }, issuer), null);
  assert.equal(bacaTetapanDeepLink({ ...tetapan, data: 5 }, issuer), null);
  assert.equal(bacaTetapanDeepLink(undefined, issuer), null);

  // Kriteria 4: tandatangan sah dengan JWKS Kuizen dan struktur tepat.
  const tajuk = '<script>alert("x")</script> & \'kuiz\'';
  const butiran = {
    clientId: 'klien-1', issuer, deploymentId: '7', data: tetapan.data,
    launchUrl: 'https://kuizen.fun/lti/launch', item: { id: 'item-1', tajuk, kod: 'TEST-Q1' },
  };
  const jwks = createLocalJWKSet(await muatJwksAwam());
  const jwt = await binaResponsDeepLink(butiran);
  const { payload, protectedHeader } = await jwtVerify(jwt, jwks, {
    algorithms: ['RS256'], issuer: 'klien-1', audience: issuer, requiredClaims: ['exp', 'iat', 'nonce'],
  });
  assert.equal(protectedHeader.kid, 'ujian-dl');
  assert.equal(payload.exp! - payload.iat!, 300);
  assert.equal(payload[lti + 'deployment_id'], '7');
  assert.equal(payload[lti + 'message_type'], 'LtiDeepLinkingResponse');
  assert.equal(payload[lti + 'version'], '1.3.0');
  assert.equal(payload[dl + 'data'], tetapan.data);
  assert.deepEqual(payload[dl + 'content_items'], [{
    type: 'ltiResourceLink', title: tajuk, url: 'https://kuizen.fun/lti/launch',
    custom: { topic_code: 'TEST-Q1', kuizen_activity_id: 'item-1' },
    lineItem: { scoreMaximum: 100, label: tajuk, resourceId: 'TEST-Q1', tag: 'kuizen' },
  }]);
  const kedua = await jwtVerify(await binaResponsDeepLink({ ...butiran, data: null }), jwks);
  assert.notEqual(kedua.payload.nonce, payload.nonce);
  assert.equal(dl + 'data' in kedua.payload, false);

  // Kriteria 5: tajuk dan URL di-escape dalam HTML auto-hantar.
  const html = htmlAutoHantar(balik + '"><script>x</script>', jwt, tajuk);
  assert.equal(html.match(/<script>/g)?.length, 1);
  assert.equal(html.match(/<form /g)?.length, 1);
  assert.ok(html.includes('&#60;script&#62;alert(&#34;x&#34;)&#60;/script&#62; &#38; &#39;kuiz&#39;'));
  assert.ok(html.includes(`action="${balik.replace('&', '&#38;')}&#34;&#62;`));
  assert.ok(html.includes(`name="JWT" value="${jwt}"`));

  // Laluan serahan: hanya sesi pemilihan boleh membawa parameter.
  const sesi = '/lti/pilih?sesi=0f9d6c1e-1111-4222-8333-abcdefabcdef';
  assert.ok(laluanSerahanSah(sesi));
  for (const jahat of [sesi + '&x=1', sesi + '\n', '/lti/pilih?sesi=abc', '/solo/A?sesi=0f9d6c1e-1111-4222-8333-abcdefabcdef']) {
    assert.equal(laluanSerahanSah(jahat), false, jahat);
  }
  console.log('LULUS: peranan, URL pulang, JWT Deep Linking, escape HTML dan laluan sesi');
}

utama().catch(ralat => { console.error(ralat); process.exitCode = 1; });
