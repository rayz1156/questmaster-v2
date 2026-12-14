import { createHash, randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { bakiSaat, dalamHad } from '../hadKadar';
import { ipPermintaan } from '../lumba-solo-api';
import { getServiceSupabase } from '../supabase-route';
import { muatKonfigLti, sahkanUrlPlatformLti } from './konfig';
import type { PlatformOidc, StateOidc } from './jenis';

const HAD_OIDC_PER_IP = 300;
const HAD_LOGIN_PER_IP_DAN_HINT = 20;

export const medanPlatform = 'id,issuer,client_id,deployment_ids,auth_login_url,jwks_url,status';
export const hashOidc = (nilai: string) => createHash('sha256').update(nilai).digest('hex');

export function halamanOidc(mesej: string, status = 200) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>LTI</title><p>${mesej}</p></html>`, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function semakHadOidc(kunci: string, maks: number) {
  if (dalamHad(kunci, maks)) return null;
  const respons = halamanOidc('Too many LTI requests.', 429);
  respons.headers.set('Retry-After', String(bakiSaat(kunci)));
  return respons;
}

export function hadOidc(req: NextRequest, jenis: 'login' | 'launch') {
  return semakHadOidc(`lti:${jenis}:${ipPermintaan(req)}`, HAD_OIDC_PER_IP);
}

type StorLogin = {
  cari(issuer: string, client: string): Promise<PlatformOidc | null>;
  calon(issuer: string, client: string, deployment: string | null): Promise<boolean>;
  simpan(state: StateOidc): Promise<void>;
};

function storLogin(): StorLogin {
  const db = getServiceSupabase();
  return {
    async cari(issuer, client) {
      const { data, error } = await db.from('lti_platforms').select(medanPlatform)
        .eq('issuer', issuer).eq('client_id', client).maybeSingle();
      if (error) throw error;
      return data;
    },
    async calon(issuer, client, deployment) {
      const { data, error } = await db.rpc('lti_oidc_daftar_calon', {
        p_issuer: issuer, p_client: client, p_deployment: deployment,
      });
      if (error) throw error;
      return data === true;
    },
    async simpan(state) {
      const { error } = await db.from('lti_oidc_states').insert(state);
      if (error) throw error;
      await db.from('lti_oidc_states').delete().lt('tamat_pada', new Date(Date.now() - 86_400_000).toISOString());
    },
  };
}

export function medanOidc(input: URLSearchParams | FormData, nama: string, maks: number) {
  const nilai = input.getAll(nama);
  const pertama = nilai[0];
  if (nilai.length <= 1 && typeof pertama === 'string' && pertama.length <= maks) return pertama;
  return null;
}

export async function mulaOidc(req: NextRequest, stor?: StorLogin) {
  const had = hadOidc(req, 'login');
  if (had) return had;
  const gagal = () => halamanOidc('LTI platform or deployment is not registered.', 403);
  try {
    const input = req.method === 'GET' ? new URL(req.url).searchParams : await req.formData().catch(() => null);
    if (!input) return halamanOidc('Invalid LTI login.', 400);
    const issuer = medanOidc(input, 'iss', 2048);
    const client = medanOidc(input, 'client_id', 255);
    const login = medanOidc(input, 'login_hint', 4096);
    const sasaran = medanOidc(input, 'target_link_uri', 2048);
    const deployment = medanOidc(input, 'lti_deployment_id', 255);
    const mesej = medanOidc(input, 'lti_message_hint', 4096);
    const { launchUrl, deepLinkUrl } = muatKonfigLti();
    if (!issuer || !client || !login || !sasaran || ![launchUrl, deepLinkUrl].includes(sasaran)
      || (input.has('lti_deployment_id') && !deployment) || (input.has('lti_message_hint') && mesej === null)) {
      return halamanOidc('Invalid LTI login.', 400);
    }

    const hadHint = semakHadOidc(`lti:login-hint:${hashOidc(login)}:${ipPermintaan(req)}`, HAD_LOGIN_PER_IP_DAN_HINT);
    if (hadHint) return hadHint;

    const db = stor ?? storLogin();
    const platform = await db.cari(issuer, client);
    if (platform?.status !== 'aktif' || (deployment && !platform.deployment_ids.includes(deployment))) {
      const auto = process.env.LTI_AUTO_PENDING_ISSUERS?.split(',').map(x => x.trim()) ?? [];
      return auto.includes(issuer) && await db.calon(issuer, client, deployment)
        ? halamanOidc('This Moodle tool is awaiting approval by a Kuizen administrator.', 403)
        : gagal();
    }
    if (!platform.auth_login_url) return gagal();

    const url = sahkanUrlPlatformLti(platform.auth_login_url);
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const parameter = {
      scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none',
      client_id: client, redirect_uri: sasaran, login_hint: login, state, nonce,
    };
    for (const [nama, nilai] of Object.entries(parameter)) url.searchParams.set(nama, nilai);
    url.searchParams.delete('lti_message_hint');
    if (mesej !== null) url.searchParams.set('lti_message_hint', mesej);
    await db.simpan({
      state_hash: hashOidc(state), nonce_hash: hashOidc(nonce), platform_id: platform.id,
      target_link_uri: sasaran, deployment_id: deployment,
    });
    return new Response(null, { status: 302, headers: { Location: url.href, 'Cache-Control': 'no-store' } });
  } catch {
    return halamanOidc('LTI login is temporarily unavailable.', 503);
  }
}
