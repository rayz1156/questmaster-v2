import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import type { NextRequest } from 'next/server';
import { getServiceSupabase } from '../supabase-route';
import type { PlatformOidc, StateOidc, TuntutanLti } from './jenis';
import { muatKonfigLti, sahkanUrlPlatformLti } from './konfig';
import { hadOidc, halamanOidc, hashOidc, medanOidc, medanPlatform } from './oidc';

const lti = 'https://purl.imsglobal.org/spec/lti/claim/';
const TEMPOH_TUNGGU_JWKS_MS = 30_000;

type StorLaunch = {
  makan(hash: string): Promise<StateOidc | null>;
  cariPlatform(id: string): Promise<PlatformOidc | null>;
};

function storLaunch(): StorLaunch {
  const db = getServiceSupabase();
  return {
    async makan(hash) {
      const { data, error } = await db.rpc('lti_oidc_makan_state', { p_state_hash: hash }).maybeSingle<StateOidc>();
      if (error) throw error;
      return data;
    },
    async cariPlatform(id) {
      const { data, error } = await db.from('lti_platforms').select(medanPlatform).eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
  };
}

function objek(nilai: unknown): Record<string, unknown> | undefined {
  return nilai !== null && typeof nilai === 'object' && !Array.isArray(nilai)
    ? nilai as Record<string, unknown> : undefined;
}

const teks = (nilai: unknown) => typeof nilai === 'string' ? nilai : undefined;

function pengambilJwks(url: URL) {
  let gagalPada: number | undefined;
  const semakTempohTunggu = () => {
    if (gagalPada !== undefined && Date.now() - gagalPada < TEMPOH_TUNGGU_JWKS_MS) {
      throw new Error('LTI JWKS temporarily unavailable');
    }
  };
  const set = createRemoteJWKSet(url, {
    cooldownDuration: TEMPOH_TUNGGU_JWKS_MS,
    async [customFetch](alamat, pilihan) {
      semakTempohTunggu();
      try {
        const respons = await fetch(alamat, { ...pilihan, cache: 'no-store' });
        if (respons.status !== 200) {
          await respons.body?.cancel();
          throw new Error('Invalid LTI JWKS response');
        }
        const badan = await respons.text();
        const keys: unknown = objek(JSON.parse(badan))?.keys;
        if (!Array.isArray(keys) || !keys.every(objek)) throw new Error('Invalid LTI JWKS response');
        gagalPada = undefined;
        return new Response(badan);
      } catch (ralat) {
        gagalPada = Date.now();
        throw ralat;
      }
    },
  });
  const ambil = async (...args: Parameters<typeof set>) => {
    semakTempohTunggu();
    return set(...args);
  };
  return { url: url.href, ambil };
}

const cache = new Map<string, ReturnType<typeof pengambilJwks>>();

type LaunchDisahkan = TuntutanLti & { platform_id: string; deployment_id: string };

export async function sahkanLaunch(state: string, token: string | null, sasaran: string, stor: StorLaunch): Promise<LaunchDisahkan> {
  const gagal = () => new Error('Invalid LTI launch');
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw gagal();
  const rekod = await stor.makan(hashOidc(state));
  if (!rekod || !token || rekod.target_link_uri !== sasaran) throw gagal();
  const platform = await stor.cariPlatform(rekod.platform_id);
  if (platform?.status !== 'aktif' || !platform.jwks_url) throw gagal();
  const url = sahkanUrlPlatformLti(platform.jwks_url);
  let simpan = cache.get(platform.id);
  if (simpan?.url !== url.href) {
    simpan = pengambilJwks(url);
    cache.set(platform.id, simpan);
  }
  const { payload } = await jwtVerify(token, simpan.ambil, {
    algorithms: ['RS256'], issuer: platform.issuer, audience: platform.client_id,
    clockTolerance: 60, maxTokenAge: '10 minutes', requiredClaims: ['exp', 'nonce', 'sub'],
  });
  const deployment = teks(payload[lti + 'deployment_id']);
  const jenis = payload[lti + 'message_type'];
  const { launchUrl, deepLinkUrl } = muatKonfigLti();
  const sasaranToken = payload[lti + 'target_link_uri'];
  if ((payload.azp !== undefined || (Array.isArray(payload.aud) && payload.aud.length > 1))
    && payload.azp !== platform.client_id) throw gagal();
  if (!payload.sub || typeof payload.nonce !== 'string' || !deployment || !platform.deployment_ids.includes(deployment)
    || (rekod.deployment_id && rekod.deployment_id !== deployment)
    || payload[lti + 'version'] !== '1.3.0'
    || !((jenis === 'LtiResourceLinkRequest' && sasaran === launchUrl && sasaranToken === sasaran)
      || (jenis === 'LtiDeepLinkingRequest' && sasaran === deepLinkUrl && (sasaranToken === undefined || sasaranToken === sasaran)))
    || (payload.exp ?? 0) <= Math.floor(Date.now() / 1000)) throw gagal();

  const nonce = hashOidc(payload.nonce);
  if (nonce !== rekod.nonce_hash) throw gagal();

  const peranan = payload[lti + 'roles'];
  return {
    platform_id: platform.id, deployment_id: deployment,
    sub: payload.sub, email: teks(payload.email), name: teks(payload.name),
    given_name: teks(payload.given_name), family_name: teks(payload.family_name),
    roles: Array.isArray(peranan) ? peranan.filter((r): r is string => typeof r === 'string') : [],
    context: objek(payload[lti + 'context']), resource_link: objek(payload[lti + 'resource_link']),
    custom: objek(payload[lti + 'custom']),
    endpoint: objek(payload['https://purl.imsglobal.org/spec/lti-ags/claim/endpoint']),
    namesroleservice: objek(payload['https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice']),
    deep_linking_settings: objek(payload['https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings']),
    target_link_uri: sasaran,
  };
}

export async function terimaLaunch(req: NextRequest, jenis: 'launchUrl' | 'deepLinkUrl', stor?: StorLaunch,
  urus?: (tuntutan: LaunchDisahkan) => Promise<Response>) {
  const had = hadOidc(req, 'launch');
  if (had) return had;
  let disahkan: LaunchDisahkan;
  try {
    const borang = await req.formData();
    const state = medanOidc(borang, 'state', 43);
    const token = medanOidc(borang, 'id_token', 65536);
    if (!state) throw new Error('Invalid LTI launch form');
    disahkan = await sahkanLaunch(state, token, muatKonfigLti()[jenis], stor ?? storLaunch());
  } catch {
    return halamanOidc('LTI launch could not be verified.', 400);
  }
  try {
    return urus ? await urus(disahkan) : halamanOidc('Launch verified');
  } catch (ralat) {
    const kod = ralat && typeof ralat === 'object' && 'code' in ralat ? ralat.code : null;
    console.error('[LTI] Gagal memproses pelancaran', {
      kod: typeof kod === 'string' && /^(?:[A-Z0-9]{5}|PGRST[0-9]{3}|[a-z_]{3,48})$/.test(kod) ? kod : 'tidak_diketahui',
    });
    return halamanOidc('LTI launch could not be completed.', 500);
  }
}
