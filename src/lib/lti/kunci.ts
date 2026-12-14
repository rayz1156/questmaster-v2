import { createPublicKey, KeyObject } from 'node:crypto';
import { importPKCS8, SignJWT, type JWTPayload } from 'jose';

type KunciAwam = {
  kty: 'RSA';
  alg: 'RS256';
  use: 'sig';
  kid: string;
  n: string;
  e: string;
};

type OpsyenTandatangan = {
  issuer?: string;
  subject?: string;
  audience?: string | string[];
  issuedAt?: number;
  expirationTime?: number | string;
  jwtId?: string;
};

async function muatKunciSemasa() {
  const pem = process.env.LTI_PRIVATE_KEY_PEM?.trim();
  const kid = process.env.LTI_PRIVATE_KEY_KID?.trim();
  if (!pem || !kid) {
    throw new Error('LTI keys are not configured.');
  }

  let privateKey: Awaited<ReturnType<typeof importPKCS8>>;
  try {
    privateKey = await importPKCS8(pem.replace(/\\n/g, '\n'), 'RS256');
  } catch {
    throw new Error('LTI private key must be an RSA PKCS#8 key.');
  }

  const key = KeyObject.from(privateKey);
  if ((key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new Error('LTI RSA private key must be at least 2048 bits.');
  }
  return { key, privateKey, kid };
}

function ialahRekod(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ialahBase64Url(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value)
    && Buffer.from(value, 'base64url').toString('base64url') === value;
}

function binaKunciAwam(kid: string, n: unknown, e: unknown): KunciAwam {
  if (!ialahBase64Url(n) || !ialahBase64Url(e)) {
    throw new Error('LTI public key must have valid RSA parameters.');
  }
  return { kty: 'RSA', alg: 'RS256', use: 'sig', kid, n, e };
}

function muatKunciLama(kidSemasa: string): KunciAwam[] {
  const json = process.env.LTI_RETIRED_PUBLIC_JWKS?.trim();
  if (!json) return [];

  let jwks: unknown;
  try {
    jwks = JSON.parse(json);
  } catch {
    throw new Error('LTI retired JWKS must be valid JSON.');
  }
  if (!ialahRekod(jwks) || !Array.isArray(jwks.keys)) {
    throw new Error('LTI retired JWKS must contain a keys array.');
  }

  const sekarang = Math.floor(Date.now() / 1000);
  const ids = new Set([kidSemasa]);
  const keys: KunciAwam[] = [];
  for (const jwk of jwks.keys as unknown[]) {
    if (!ialahRekod(jwk) || typeof jwk.exp !== 'number' || !Number.isSafeInteger(jwk.exp)) {
      throw new Error('Each retired LTI key must have an integer exp in Unix seconds.');
    }
    if (jwk.exp <= sekarang) continue;
    const kid = typeof jwk.kid === 'string' ? jwk.kid.trim() : '';
    if (jwk.kty !== 'RSA' || !kid || ids.has(kid)) {
      throw new Error('Each active retired LTI key must be RSA and have a unique kid.');
    }
    const kunci = binaKunciAwam(kid, jwk.n, jwk.e);
    const awam = createPublicKey({ key: kunci, format: 'jwk' });
    if ((awam.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      throw new Error('LTI retired RSA keys must be at least 2048 bits.');
    }
    keys.push(kunci);
    ids.add(kid);
  }
  return keys;
}

export async function muatJwksAwam(): Promise<{ keys: KunciAwam[] }> {
  const { key, kid } = await muatKunciSemasa();
  const { n, e } = createPublicKey(key).export({ format: 'jwk' });
  return { keys: [binaKunciAwam(kid, n, e), ...muatKunciLama(kid)] };
}

export async function tandatangan(payload: JWTPayload, opsyen: OpsyenTandatangan = {}) {
  const { privateKey, kid } = await muatKunciSemasa();
  const jwt = new SignJWT(payload).setProtectedHeader({ alg: 'RS256', kid });

  if (opsyen.issuer !== undefined) jwt.setIssuer(opsyen.issuer);
  if (opsyen.subject !== undefined) jwt.setSubject(opsyen.subject);
  if (opsyen.audience !== undefined) jwt.setAudience(opsyen.audience);
  if (opsyen.issuedAt !== undefined) jwt.setIssuedAt(opsyen.issuedAt);
  if (opsyen.expirationTime !== undefined) jwt.setExpirationTime(opsyen.expirationTime);
  if (opsyen.jwtId !== undefined) jwt.setJti(opsyen.jwtId);

  return jwt.sign(privateKey);
}
