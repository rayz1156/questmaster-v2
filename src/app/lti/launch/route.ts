import type { NextRequest } from 'next/server';
import { simpanKonteks, storKonteks, uruskanKonteks } from '@/lib/lti/konteks';
import { padankanPengguna, storPengguna } from '@/lib/lti/pengguna';
import { petakanPeranan } from '@/lib/lti/peranan';
import { terimaLaunch } from '@/lib/lti/sahkan';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const POST = (req: NextRequest) => terimaLaunch(req, 'launchUrl', undefined, async tuntutan => {
  const hasil = (data: object, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  const peranan = petakanPeranan(tuntutan.roles);
  if (peranan === 'tidak_disokong') return hasil({ keputusan: peranan }, 403);
  const db = getServiceSupabase();
  const konteks = await simpanKonteks(db, tuntutan.platform_id, tuntutan.deployment_id, tuntutan);
  if (!konteks) return hasil({ keputusan: 'tuntutan_konteks_tidak_lengkap' }, 400);
  const pengguna = await padankanPengguna(tuntutan.platform_id, tuntutan, konteks.id, peranan, storPengguna(db));
  if (pengguna.keputusan === 'menunggu') return hasil(pengguna);
  return hasil(await uruskanKonteks(konteks, tuntutan, pengguna.userId, peranan, storKonteks(db)));
});
