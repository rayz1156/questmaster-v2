import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { mulaPekerja } from '../src/lib/sijil/pekerjaEmel';
import {
  adaEmelBolehHantar, adalahEmelSintetik, binaEmelSintetik, tapisPenerimaSmtp,
} from '../src/lib/emelSintetik';

const sintetik = 'LTI-abc@LTI.Kuizen.Invalid ';
const biasa = 'ali@kuizen.fun';
const domainLain = 'x@lti.kuizen.invalid.evil.com';
assert.equal(adalahEmelSintetik(sintetik), true);
assert.equal(adalahEmelSintetik(biasa), false);
assert.equal(adalahEmelSintetik(domainLain), false);
assert.equal(adalahEmelSintetik('lti.kuizen.invalid'), false);
assert.equal(adalahEmelSintetik('Nama <x@lti.kuizen.invalid>'), true);
assert.equal(adalahEmelSintetik('"Nama @example.test" <x@SUB.LTI.Kuizen.Invalid>'), true);
assert.equal(adalahEmelSintetik('Nama <x@lti.kuizen.invalid.example>'), false);
assert.equal(adalahEmelSintetik('x@lti.kuizen.invalid.'), true);

const emel = binaEmelSintetik('platform-1', 'peserta');
assert.match(emel, /^lti-[0-9a-f]{32}@lti\.kuizen\.invalid$/);
assert.equal(binaEmelSintetik('platform-1', 'peserta'), emel);
assert.notEqual(binaEmelSintetik('platform-1', 'peserta-lain'), emel);
assert.notEqual(binaEmelSintetik('platform-2', 'peserta'), emel);
assert.notEqual(binaEmelSintetik('a:b', 'c'), binaEmelSintetik('a', 'b:c'));

const campuran = [null, biasa, sintetik, '', domainLain, emel, undefined];
assert.deepEqual(campuran.filter(adaEmelBolehHantar), [biasa, domainLain]);
assert.equal(tapisPenerimaSmtp(sintetik), null);
assert.equal(tapisPenerimaSmtp(`Ali <${biasa}>`), `Ali <${biasa}>`);
assert.deepEqual(
  tapisPenerimaSmtp(`Peserta: Sintetik <${emel}>, Ali <${biasa}>;`),
  [{ name: 'Ali', address: biasa }],
);

console.log('LULUS: 17 semakan e-mel sintetik, penapis kenalan dan penerima SMTP.');

async function ujiBarisGilir() {
  const id = 'c01e1d0e-6c68-49e3-9aed-d29425a680e6';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'ujian-sahaja';
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = '1';
  process.env.SMTP_USER = 'ujian';
  process.env.SMTP_PASS = 'ujian';

  let bilanganSmtp = 0;
  nodemailer.createTransport = () => {
    bilanganSmtp++;
    throw new Error('SMTP tidak dibenarkan dalam ujian.');
  };
  let tuntutan = 0;
  const kemasKini: Record<string, unknown>[] = [];
  let tamat!: () => void;
  const selesai = new Promise<void>((resolve) => { tamat = resolve; });
  globalThis.fetch = async (input, options) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    if (pathname.endsWith('/rpc/qm_claim_certificate_emails')) {
      tuntutan++;
      return Response.json(tuntutan === 1
        ? [{ id, kind: 'certificate', participant_id: id, class_id: id, attempts: 1 }]
        : []);
    }
    if (pathname === `/auth/v1/admin/users/${id}`) {
      return Response.json({ id, email: sintetik });
    }
    if (pathname.endsWith('/qm_certificate_email_queue') && options?.method === 'PATCH') {
      kemasKini.push(JSON.parse(String(options.body)));
      return new Response(null, { status: 204 });
    }
    if (pathname.endsWith('/qm_certificate_email_queue')) {
      tamat();
      return Response.json([]);
    }
    throw new Error(`Laluan ujian tidak dijangka: ${pathname}`);
  };

  const had = setTimeout(() => {
    console.error('GAGAL: Ujian baris gilir tamat masa.');
    process.exit(1);
  }, 5000);
  try {
    mulaPekerja();
    await selesai;
    assert.equal(bilanganSmtp, 0);
    assert.equal(tuntutan, 2);
    assert.deepEqual(
      kemasKini.map(({ updated_at, ...baris }) => baris),
      [{ status: 'cancelled', last_error: 'synthetic_email', locked_at: null }],
    );
    console.log('LULUS: baris gilir melangkau synthetic_email tanpa SMTP atau cubaan semula.');
  } finally {
    clearTimeout(had);
  }
}

void ujiBarisGilir().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
