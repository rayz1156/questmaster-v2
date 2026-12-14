import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as admin } from '../src/app/api/admin/users/account-email/route';
import { POST as akaun } from '../src/app/api/auth/account-email/route';

const id = 'e67ee9a5-67ae-46c8-898e-09993c6d0da8';
const biasa = 'x@example.test';
const sintetik = 'x@SUB.LTI.KUIZEN.INVALID';

function permintaan(body: object, token?: string) {
  return new NextRequest('http://127.0.0.1:3000/api/ujian', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });
}

async function main() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'ujian-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'ujian-admin';
  process.env.NEXT_PUBLIC_SITE_URL = 'https://kuizen.example.test';
  let emelSasaran = sintetik;
  let emelPemanggil = biasa;
  let peranan = 'admin';
  let digantung = false;
  const penghantaran: [string, string][] = [];
  const fetchAsal = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const kaedah = init?.method ?? 'GET';
    assert.equal(url.origin, 'http://127.0.0.1:1');
    if (url.pathname === '/auth/v1/user' && kaedah === 'GET') {
      return Response.json({ id, email: emelPemanggil });
    }
    if (url.pathname === '/rest/v1/qm_profiles') return Response.json([{ role: peranan, suspended: digantung }]);
    if (url.pathname === `/auth/v1/admin/users/${id}`) return Response.json({ id, email: emelSasaran });
    if (['/auth/v1/recover', '/auth/v1/resend', '/auth/v1/user'].includes(url.pathname)) {
      const body = JSON.parse(String(init?.body));
      if (url.pathname === '/auth/v1/recover') {
        assert.equal(url.searchParams.get('redirect_to'), 'https://kuizen.example.test/reset-password');
      }
      if (url.pathname === '/auth/v1/resend') {
        assert.equal(url.searchParams.get('redirect_to'), 'https://kuizen.example.test/auth/callback');
      }
      penghantaran.push([url.pathname, body.email]);
      return Response.json({});
    }
    assert.fail(`Panggilan tidak dijangka: ${kaedah} ${url.pathname}`);
  };

  try {
    for (const action of ['reset', 'resend']) {
      assert.equal((await admin(permintaan({ action, userId: id, email: biasa }, 'ujian'))).status, 400);
      assert.equal((await akaun(permintaan({ action, email: sintetik }))).status, 400);
    }
    assert.equal((await akaun(permintaan({ action: 'change', email: sintetik }, 'ujian'))).status, 400);
    assert.equal((await akaun(permintaan({ action: 'change', email: biasa }))).status, 401);
    emelPemanggil = sintetik;
    assert.equal((await akaun(permintaan({ action: 'change', email: biasa }, 'ujian'))).status, 400);
    emelPemanggil = biasa;
    emelSasaran = biasa;
    peranan = 'participant';
    assert.equal((await admin(permintaan({ action: 'reset', userId: id }, 'ujian'))).status, 403);
    peranan = 'admin';
    digantung = true;
    assert.equal((await admin(permintaan({ action: 'resend', userId: id }, 'ujian'))).status, 403);
    digantung = false;
    assert.deepEqual(penghantaran, []);

    for (const action of ['reset', 'resend']) {
      assert.equal((await admin(permintaan({ action, userId: id, email: sintetik }, 'ujian'))).status, 200);
      assert.equal((await akaun(permintaan({ action, email: biasa }))).status, 200);
    }
    assert.equal((await akaun(permintaan({ action: 'change', email: biasa }, 'ujian'))).status, 200);
    assert.deepEqual(penghantaran, [
      ['/auth/v1/recover', biasa], ['/auth/v1/recover', biasa],
      ['/auth/v1/resend', biasa], ['/auth/v1/resend', biasa],
      ['/auth/v1/user', biasa],
    ]);
  } finally {
    globalThis.fetch = fetchAsal;
  }
  console.log('LULUS: laluan admin, pemulihan, pengesahan dan pertukaran emel.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
