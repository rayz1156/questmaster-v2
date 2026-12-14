import type { NextRequest } from 'next/server';
import { bakiSaat, dalamHad } from '@/lib/hadKadar';
import { binaResponsDeepLink, htmlAutoHantar, urlPulangSah } from '@/lib/lti/deeplink';
import { muatKonfigLti } from '@/lib/lti/konfig';
import { bearerFromReq, getRouteSupabase, getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const tanpaSimpan = { 'Cache-Control': 'no-store' };

function ralat(kod: string, status: number, tambahan?: Record<string, string>) {
  return Response.json({ error: kod }, { status, headers: { ...tanpaSimpan, ...tambahan } });
}

// Bearer sahaja: kuki tidak diterima, jadi tiada permintaan silang tapak.
async function pengguna(req: NextRequest) {
  const ip = req.headers.get('x-real-ip')?.trim() || '0.0.0.0';
  const kunci = `lti:deeplink:${ip}`;
  if (!dalamHad(kunci, 300)) return { respons: ralat('rate_limit', 429, { 'Retry-After': String(bakiSaat(kunci)) }) };
  if (!bearerFromReq(req)) return { respons: ralat('unauthorized', 401) };
  const { data } = await getRouteSupabase(req).auth.getUser();
  return data.user ? { id: data.user.id } : { respons: ralat('unauthorized', 401) };
}

export async function GET(req: NextRequest) {
  try {
    const siapa = await pengguna(req);
    if (siapa.respons) return siapa.respons;
    const sesi = new URL(req.url).searchParams.get('sesi');
    if (!sesi || !uuid.test(sesi)) return ralat('invalid_request', 400);
    const { data, error } = await getServiceSupabase().rpc('qm_lti_dl_senarai', { p_sesi: sesi, p_user: siapa.id });
    if (error) return ralat('unavailable', 503);
    if (!data) return ralat('expired', 410);
    if (!data.kelas.length) return ralat('forbidden', 403);
    return Response.json(data, { headers: tanpaSimpan });
  } catch {
    return ralat('unavailable', 503);
  }
}

export async function POST(req: NextRequest) {
  try {
    const siapa = await pengguna(req);
    if (siapa.respons) return siapa.respons;
    const badan = await req.json().catch(() => null);
    const sesi: unknown = badan?.sesi;
    const jenis: unknown = badan?.jenis;
    const id: unknown = badan?.id;
    if (typeof sesi !== 'string' || !uuid.test(sesi) || typeof id !== 'string' || !uuid.test(id)
      || (jenis !== 'kuiz' && jenis !== 'aktiviti')) return ralat('invalid_request', 400);
    const { launchUrl } = muatKonfigLti();

    const { data, error } = await getServiceSupabase()
      .rpc('qm_lti_dl_pilih', { p_sesi: sesi, p_user: siapa.id, p_jenis: jenis, p_item: id });
    if (error) return ralat('unavailable', 503);
    if (data?.keputusan === 'sesi_tamat') return ralat('expired', 410);
    if (data?.keputusan !== 'ok') return ralat('forbidden', 403);

    urlPulangSah(data.return_url, data.issuer);
    const jwt = await binaResponsDeepLink({
      clientId: data.client_id, issuer: data.issuer, deploymentId: data.deployment_id, data: data.data,
      launchUrl, item: { id, tajuk: data.tajuk, kod: data.kod },
    });
    return new Response(htmlAutoHantar(data.return_url, jwt, data.tajuk), {
      headers: { ...tanpaSimpan, 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch {
    return ralat('unavailable', 503);
  }
}
