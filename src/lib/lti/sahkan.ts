import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { NextRequest } from 'next/server';
import { getServiceSupabase } from '../supabase-route';
import type { PlatformOidc, StateOidc, TuntutanLti } from './jenis';
import { muatKonfigLti, sahkanUrlPlatformLti } from './konfig';
import { hadOidc, halamanOidc, hashOidc, medanOidc, medanPlatform } from './oidc';

const lti = 'https://purl.imsglobal.org/spec/lti/claim/';

type StorLaunch = {
  cari(hash: string): Promise<{ state: StateOidc; platform: PlatformOidc } | null>;
  makan(hash: string, nonce: string, deployment: string): Promise<boolean>;
};

function storLaunch(): StorLaunch {
  const db = getServiceSupabase();
  return {
    async cari(hash) {
      const { data, error } = await db.from('lti_oidc_states')
        .select(`state_hash,nonce_hash,platform_id,target_link_uri,deployment_id,platform:lti_platforms!inner(${medanPlatform})`)
        .eq('state_hash', hash).is('diguna_pada', null).gt('tamat_pada', new Date().toISOString())
        .eq('platform.status', 'aktif').maybeSingle<{ platform: PlatformOidc } & StateOidc>();
      if (error) throw error;
      return data && { state: data, platform: data.platform };
    },
    async makan(hash, nonce, deployment) {
      const { data, error } = await db.rpc('lti_oidc_makan_state', {
        p_state_hash: hash, p_nonce_hash: nonce, p_deployment: deployment,
      });
      if (error) throw error;
      return data?.length === 1;
    },
  };
}

function objek(nilai: unknown): Record<string, unknown> | undefined {
  return nilai !== null && typeof nilai === 'object' && !Array.isArray(nilai)
    ? nilai as Record<string, unknown> : undefined;
}

const teks = (nilai: unknown) => typeof nilai === 'string' ? nilai : undefined;
const cache = new Map<string, { url: string; set: ReturnType<typeof createRemoteJWKSet> }>();

export async function sahkanLaunch(state: string, token: string, sasaran: string, stor: StorLaunch): Promise<TuntutanLti> {
  const gagal = () => new Error('Invalid LTI launch');
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw gagal();
  const hash = hashOidc(state);
  const rekod = await stor.cari(hash);
  if (!rekod || rekod.state.target_link_uri !== sasaran || rekod.platform.status !== 'aktif') throw gagal();
  const { platform } = rekod;
  if (!platform.jwks_url) throw gagal();
  const url = sahkanUrlPlatformLti(platform.jwks_url);
  let simpan = cache.get(platform.id);
  if (simpan?.url !== url.href) {
    simpan = { url: url.href, set: createRemoteJWKSet(url, { cooldownDuration: 1_000 }) };
    cache.set(platform.id, simpan);
  }
  const { payload } = await jwtVerify(token, simpan.set, {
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
    || (rekod.state.deployment_id && rekod.state.deployment_id !== deployment)
    || payload[lti + 'version'] !== '1.3.0'
    || !((jenis === 'LtiResourceLinkRequest' && sasaran === launchUrl && sasaranToken === sasaran)
      || (jenis === 'LtiDeepLinkingRequest' && sasaran === deepLinkUrl && (sasaranToken === undefined || sasaranToken === sasaran)))
    || (payload.exp ?? 0) <= Math.floor(Date.now() / 1000)) throw gagal();

  const nonce = hashOidc(payload.nonce);
  if (nonce !== rekod.state.nonce_hash || !await stor.makan(hash, nonce, deployment)) throw gagal();

  const peranan = payload[lti + 'roles'];
  return {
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

export async function terimaLaunch(req: NextRequest, jenis: 'launchUrl' | 'deepLinkUrl', stor?: StorLaunch) {
  const had = hadOidc(req, 'launch');
  if (had) return had;
  try {
    const borang = await req.formData();
    const state = medanOidc(borang, 'state', 43);
    const token = medanOidc(borang, 'id_token', 65536);
    if (!state || !token) throw new Error('Invalid LTI launch form');
    await sahkanLaunch(state, token, muatKonfigLti()[jenis], stor ?? storLaunch());
    return halamanOidc('Launch verified');
  } catch {
    return halamanOidc('LTI launch could not be verified.', 400);
  }
}
