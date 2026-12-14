import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

function pastikanDiLuarRepo(folder: string) {
  for (let path = folder; ; path = dirname(path)) {
    const git = lstatSync(join(path, '.git'), { throwIfNoEntry: false });
    if (git) throw new Error('Folder kunci mesti di luar repositori Git.');
    if (path === dirname(path)) return;
  }
}

async function janaKunci() {
  const folder = process.argv[2];
  if (!folder || process.argv.length !== 3) {
    throw new Error('Cara guna: npx tsx scripts/lti-jana-kunci.ts <folder>');
  }

  const sasaran = resolve(folder);
  let induk = sasaran;
  while (!lstatSync(induk, { throwIfNoEntry: false })) induk = dirname(induk);
  pastikanDiLuarRepo(await realpath(induk));
  await mkdir(sasaran, { recursive: true, mode: 0o700 });
  const lokasi = await realpath(sasaran);
  pastikanDiLuarRepo(lokasi);

  const kid = randomUUID();
  const { publicKey, privateKey } = await generateKeyPair('RS256', {
    modulusLength: 2048,
    extractable: true,
  });
  const destinasi = join(lokasi, kid);
  await mkdir(destinasi, { mode: 0o700 });
  await writeFile(join(destinasi, 'public.pem'), await exportSPKI(publicKey), { flag: 'wx' });
  await writeFile(join(destinasi, 'kid.txt'), kid + '\n', { flag: 'wx' });
  await writeFile(join(destinasi, 'private.pem'), await exportPKCS8(privateKey), {
    flag: 'wx',
    mode: 0o600,
  });

  console.log('Pasangan kunci RSA disimpan dalam subfolder baharu.');
}

janaKunci().catch((error: unknown) => {
  const message = error instanceof Error && !('code' in error)
    ? error.message
    : 'Gagal menyimpan pasangan kunci RSA.';
  console.error(message);
  process.exitCode = 1;
});
