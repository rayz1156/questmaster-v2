import type { NextRequest } from 'next/server';
import { simpanKonteks, storKonteks, uruskanKonteks } from '@/lib/lti/konteks';
import { padankanPengguna, storPengguna } from '@/lib/lti/pengguna';
import { petakanPeranan } from '@/lib/lti/peranan';
import { terimaLaunch } from '@/lib/lti/sahkan';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const mesejSekatan = {
  akaun_disekat: 'Akaun Kuizen anda disekat.',
  kelas_diarkib: 'Kelas ini telah diarkibkan.',
  kelas_tamat: 'Kelas ini telah tamat.',
  kelas_tiada: 'Kelas ini tidak tersedia.',
  peserta_dibuang: 'Pendidik telah mengeluarkan anda daripada kelas ini.',
};

export const POST = (req: NextRequest) => terimaLaunch(req, 'launchUrl', undefined, async tuntutan => {
  const hasil = (data: object, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  const peranan = petakanPeranan(tuntutan.roles);
  if (peranan === 'tidak_disokong') return hasil({ keputusan: peranan }, 403);
  const db = getServiceSupabase();
  const konteks = await simpanKonteks(db, tuntutan.platform_id, tuntutan.deployment_id, tuntutan);
  if (!konteks) return hasil({ keputusan: 'tuntutan_konteks_tidak_lengkap' }, 400);
  const pengguna = await padankanPengguna(tuntutan.platform_id, tuntutan, konteks.id, peranan, storPengguna(db));
  if (pengguna.keputusan === 'menunggu') return hasil(pengguna);
  if (!('userId' in pengguna)) {
    return hasil({ keputusan: pengguna.keputusan, mesej: mesejSekatan.akaun_disekat }, 403);
  }
  const keputusan = await uruskanKonteks(konteks, tuntutan, pengguna.userId, peranan, storKonteks(db));
  if (keputusan.keputusan === 'kelas_dipautkan' || keputusan.keputusan === 'konteks_belum_dipautkan') {
    return hasil(keputusan);
  }
  return hasil({ ...keputusan, mesej: mesejSekatan[keputusan.keputusan] }, 403);
});
