// Ujian logik: satu middleware melayan /transkrip/* dan /lti/* tanpa bercampur.
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { config, middleware } from '../src/middleware';

async function main() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.ujian.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'palsu';
  let panggilan = 0;
  globalThis.fetch = (async () => {
    panggilan++;
    return new Response(JSON.stringify([{ issuer: 'https://moodle.ujian.invalid/x' }, { issuer: 'bukan url' }]));
  }) as typeof fetch;
  const minta = (laluan: string) => middleware(new NextRequest('https://kuizen.fun' + laluan));

  assert.deepEqual(config.matcher, ['/transkrip/:path*', '/lti/:path*']);

  const transkrip = await minta('/transkrip/abc');
  assert.equal(transkrip.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(transkrip.headers.get('cache-control'), 'private, no-store');
  assert.equal(transkrip.headers.get('content-security-policy'), null);
  assert.equal(panggilan, 0, 'transkrip tidak patut membaca senarai platform');

  const lti = await minta('/lti/masuk');
  assert.equal(lti.headers.get('content-security-policy'), "frame-ancestors 'self' https://moodle.ujian.invalid");
  assert.equal(lti.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(lti.headers.get('cache-control'), null);
  assert.equal(panggilan, 1);
  console.log('LULUS: middleware transkrip dan LTI.');
}
main().catch((e) => { console.error(e); process.exit(1); });
