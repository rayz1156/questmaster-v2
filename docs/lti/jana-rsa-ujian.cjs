const { generateKeyPairSync } = require('node:crypto');
const { mkdirSync, existsSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const directory = process.argv[2];
mkdirSync(directory, { recursive: true });
const privatePath = path.join(directory, 'lti-ujian-private.pem');
const publicPath = path.join(directory, 'lti-ujian-public.pem');
if (existsSync(privatePath) || existsSync(publicPath)) {
  if (!existsSync(privatePath) || !existsSync(publicPath)) throw Error('Pasangan kunci tidak lengkap.');
  process.exit(0);
}
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
writeFileSync(privatePath, privateKey, { flag: 'wx', mode: 0o600 });
writeFileSync(publicPath, publicKey, { flag: 'wx' });
