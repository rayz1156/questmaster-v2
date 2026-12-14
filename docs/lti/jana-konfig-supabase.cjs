const { randomBytes, createHmac } = require('node:crypto');
const { existsSync, writeFileSync } = require('node:fs');

const file = process.argv[2];
if (existsSync(file)) process.exit(0);
const random = (size) => randomBytes(size).toString('hex');
const secret = random(32);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });
const token = (role) => {
  const payload = encode({ role, iss: 'kuizen-lti-i1', exp: Math.floor(Date.now() / 1000) + 31536000 });
  const signature = createHmac('sha256', secret).update(header + '.' + payload).digest('base64url');
  return [header, payload, signature].join('.');
};
writeFileSync(file, [
  'KZ_DB_PASSWORD=' + random(24),
  'KZ_JWT_SECRET=' + secret,
  'KZ_REALTIME_KEY=' + random(8),
  'KZ_REALTIME_BASE=' + random(48),
  'NEXT_PUBLIC_SUPABASE_ANON_KEY=' + token('anon'),
  'SUPABASE_SERVICE_ROLE_KEY=' + token('service_role'),
  '',
].join('\n'), { flag: 'wx', mode: 0o600 });
