import { randomUUID } from 'node:crypto';
import { tandatangan } from './kunci';
import { sahkanUrlPlatformLti } from './konfig';

export type PlatformTokenLti = {
  id: string;
  client_id: string;
  issuer: string;
  auth_token_url: string | null;
};

export const SKOP_TOKEN_LTI = [
  'https://purl.imsglobal.org/spec/lti-ags/scope/score',
  'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
  'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly',
  'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly',
].join(' ');

export class RalatTokenLti extends Error {
  constructor(
    mesej: string,
    readonly statusHttp: number | null = null,
    readonly bolehCubaSemula = false,
  ) {
    super(mesej);
  }
}

type TokenAkses = { nilai: string; sahHingga: number };
type EntriToken = {
  clientId: string;
  url: string;
  token?: TokenAkses;
  permintaan?: Promise<TokenAkses>;
};

const cacheToken = new Map<string, EntriToken>();
const HAD_TEMPOH_TOKEN_SAAT = 3600;
const HAD_RESPONS_TOKEN_BAIT = 64 * 1024;

function kunciCache(platform: PlatformTokenLti, skop: string) {
  return JSON.stringify([platform.id, skop]);
}

async function bacaResponsToken(respons: Response): Promise<unknown> {
  const pembaca = respons.body?.getReader();
  if (!pembaca) throw new SyntaxError();

  const penyahkod = new TextDecoder();
  let jumlahBait = 0;
  let teks = '';
  try {
    while (true) {
      const { done, value } = await pembaca.read();
      if (done) break;
      jumlahBait += value.byteLength;
      if (jumlahBait > HAD_RESPONS_TOKEN_BAIT) {
        void pembaca.cancel().catch(() => {});
        throw new RalatTokenLti('Respons token LTI melebihi 64 KiB.', respons.status);
      }
      teks += penyahkod.decode(value, { stream: true });
    }
    return JSON.parse(teks + penyahkod.decode());
  } finally {
    pembaca.releaseLock();
  }
}

async function mintaToken(clientId: string, aud: string, url: URL, skop: string): Promise<TokenAkses> {
  const masaMula = Date.now();
  const iat = Math.floor(masaMula / 1000);
  const perakuan = await tandatangan({}, {
    issuer: clientId,
    subject: clientId,
    audience: aud,
    issuedAt: iat,
    expirationTime: iat + 300,
    jwtId: randomUUID(),
  });

  let respons: Response;
  try {
    respons = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: perakuan,
        scope: skop,
      }),
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new RalatTokenLti('Permintaan token LTI gagal di rangkaian.', null, true);
  }

  if (!respons.ok) {
    await respons.body?.cancel().catch(() => {});
    const status = respons.status;
    throw new RalatTokenLti(`Pelayan token LTI membalas HTTP ${status}.`, status, status === 429 || status >= 500);
  }

  let data: unknown;
  try {
    data = await bacaResponsToken(respons);
  } catch (ralat) {
    if (ralat instanceof RalatTokenLti) throw ralat;
    const bolehCubaSemula = !(ralat instanceof SyntaxError);
    throw new RalatTokenLti('Respons token LTI gagal dibaca.', respons.status, bolehCubaSemula);
  }
  const medan = typeof data === 'object' && data !== null
    ? data as { access_token?: unknown; expires_in?: unknown }
    : null;
  const token = medan?.access_token;
  const tempoh = medan?.expires_in;
  if (typeof token !== 'string' || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)
    || typeof tempoh !== 'number' || !Number.isFinite(tempoh) || tempoh <= 0) {
    throw new RalatTokenLti('Respons token LTI tidak sah.', respons.status);
  }
  return { nilai: token, sahHingga: masaMula + (Math.min(tempoh, HAD_TEMPOH_TOKEN_SAAT) - 60) * 1000 };
}

export async function dapatkanTokenLti(platform: PlatformTokenLti, skop = SKOP_TOKEN_LTI): Promise<string> {
  const urlAsal = platform.auth_token_url;
  if (!urlAsal) throw new RalatTokenLti('URL token LTI belum ditetapkan.');
  let url: URL;
  let issuer: URL;
  try {
    url = sahkanUrlPlatformLti(urlAsal);
    issuer = sahkanUrlPlatformLti(platform.issuer);
  } catch {
    throw new RalatTokenLti('URL token atau issuer LTI tidak sah.');
  }
  if (url.host !== issuer.host) {
    throw new RalatTokenLti('Hos atau port token LTI tidak sepadan dengan platform.');
  }
  const kunci = kunciCache(platform, skop);
  const sediaAda = cacheToken.get(kunci);
  if (sediaAda?.url === urlAsal && sediaAda.clientId === platform.client_id) {
    if (sediaAda.permintaan) return (await sediaAda.permintaan).nilai;
    if (sediaAda.token && sediaAda.token.sahHingga > Date.now()) return sediaAda.token.nilai;
  }

  const entri: EntriToken = { url: urlAsal, clientId: platform.client_id };
  entri.permintaan = mintaToken(entri.clientId, urlAsal, url, skop);
  cacheToken.set(kunci, entri);
  try {
    entri.token = await entri.permintaan;
    return entri.token.nilai;
  } finally {
    delete entri.permintaan;
    if (cacheToken.get(kunci) === entri && (!entri.token || entri.token.sahHingga <= Date.now())) {
      cacheToken.delete(kunci);
    }
  }
}

export function buangTokenLti(platform: PlatformTokenLti, tokenDitolak: string, skop = SKOP_TOKEN_LTI) {
  const kunci = kunciCache(platform, skop);
  const entri = cacheToken.get(kunci);
  if (entri?.token?.nilai === tokenDitolak && entri.url === platform.auth_token_url
    && entri.clientId === platform.client_id) {
    cacheToken.delete(kunci);
  }
}
