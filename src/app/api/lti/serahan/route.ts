import type { NextRequest } from 'next/server';
import { bakiSaat, dalamHad } from '@/lib/hadKadar';
import { laluanSerahanSah } from '@/lib/lti/destinasi';
import { hashOidc } from '@/lib/lti/oidc';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

function balas(data: object, status = 200, tambahan?: Record<string, string>) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...tambahan } });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-real-ip')?.trim() || '0.0.0.0';
  const kunci = `lti:serahan:${ip}`;
  if (!dalamHad(kunci, 300)) return balas({ error: 'rate_limit' }, 429, { 'Retry-After': String(bakiSaat(kunci)) });
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return balas({ error: 'invalid_request' }, 415);
  }
  const badan = await req.json().catch(() => null);
  const kod: unknown = badan?.kod;
  if (typeof kod !== 'string' || kod.length !== 43 || !/^[A-Za-z0-9_-]+$/.test(kod)) {
    return balas({ error: 'invalid_request' }, 400);
  }
  try {
    const db = getServiceSupabase();
    const tebus = (fungsi: string) => db.rpc(fungsi, { p_kod_hash: hashOidc(kod) })
      .maybeSingle<{ user_id: string; emel: string; destinasi: string }>();
    let { data: serahan, error } = await tebus('lti_makan_serahan');
    // Kod Deep Linking tiada resource_link dan ditebus oleh fungsinya sendiri.
    if (!serahan && !error) ({ data: serahan, error } = await tebus('lti_makan_serahan_dl'));
    if (error) return balas({ error: 'unavailable' }, 503);
    if (!serahan || !laluanSerahanSah(serahan.destinasi)) return balas({ error: 'expired' }, 410);

    const { data, error: ralatPautan } = await db.auth.admin.generateLink({ type: 'magiclink', email: serahan.emel });
    const hashedToken = data?.properties?.hashed_token;
    if (ralatPautan || !hashedToken || data.user?.id !== serahan.user_id) return balas({ error: 'unavailable' }, 503);
    const nama = data.user.user_metadata?.display_name;
    // ID dan e-mel tidak dipulangkan; pelayar hanya perlu tahu sama ada sesinya akaun yang sama.
    return balas({
      hashedToken, destinasi: serahan.destinasi, akaunSama: badan.semasa === serahan.user_id,
      nama: typeof nama === 'string' ? nama : null,
    });
  } catch {
    return balas({ error: 'unavailable' }, 503);
  }
}
