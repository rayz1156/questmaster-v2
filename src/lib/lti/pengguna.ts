import { adalahEmelSintetik, binaEmelSintetik } from '../emelSintetik';
import type { getServiceSupabase } from '../supabase-route';
import type { TuntutanLti } from './jenis';
import type { PerananLti } from './peranan';

type Padanan = { keputusan: 'pautan' | 'emel' | 'cipta' | 'sintetik'; userId: string }
  | { keputusan: 'menunggu' | 'akaun_disekat' };
type Calon = { keputusan: 'pautan' | 'emel'; userId: string }
  | { keputusan: 'menunggu' | 'akaun_disekat' | 'cipta' | 'sintetik' };
type Butiran = { platform: string; sub: string; emel: string | null; nama: string | null; roles: string[]; konteks: string };

export function storPengguna(db: ReturnType<typeof getServiceSupabase>) {
  return {
    async padan(b: Butiran): Promise<Calon> {
      const { data, error } = await db.rpc('lti_padan_pengguna', {
        p_platform: b.platform, p_sub: b.sub, p_emel: b.emel, p_nama: b.nama,
        p_peranan: b.roles, p_konteks: b.konteks,
      });
      if (error) throw error;
      return data;
    },
    async cipta(b: Butiran, emel: string, peranan: PerananLti) {
      const { data, error } = await db.auth.admin.createUser({
        email: emel, email_confirm: true,
        app_metadata: { lti_asal: { platform: b.platform, sub: b.sub } },
        user_metadata: {
          lti_cipta: true, full_name: b.nama, display_name: b.nama,
          ...(peranan === 'pengajar' ? { role: 'educator' } : {}),
        },
      });
      if (error) throw error;
      return data.user.id;
    },
  };
}

export async function padankanPengguna(platform: string, tuntutan: TuntutanLti, konteks: string,
  peranan: PerananLti, stor: ReturnType<typeof storPengguna>): Promise<Padanan> {
  const normal = tuntutan.email?.trim().toLowerCase();
  const emel = normal && !adalahEmelSintetik(normal) ? normal : null;
  const nama = tuntutan.name || [tuntutan.given_name, tuntutan.family_name].filter(Boolean).join(' ') || null;
  const butiran = { platform, sub: tuntutan.sub, emel, nama, roles: tuntutan.roles, konteks };
  if (!emel) console.warn('[LTI] Pelancaran tanpa e-mel yang boleh digunakan', { platform });

  const padanan = await stor.padan(butiran);
  if (padanan.keputusan === 'menunggu' || padanan.keputusan === 'akaun_disekat') {
    return { keputusan: padanan.keputusan };
  }
  if ('userId' in padanan) return padanan;
  const sintetik = padanan.keputusan === 'sintetik' || !emel;
  // Akaun sintetik yang dinyahpaut masih memegang alamatnya, jadi cuba generasi seterusnya.
  for (let generasi = 0; ; generasi++) {
    try {
      const alamat = sintetik ? binaEmelSintetik(platform, tuntutan.sub, generasi) : emel;
      const userId = await stor.cipta(butiran, alamat, peranan);
      return { keputusan: sintetik ? 'sintetik' : 'cipta', userId };
    } catch (ralat) {
      // Selepas perlumbaan atau respons Auth terputus, semak hasil yang sudah dikomit.
      const semula = await stor.padan(butiran);
      if (semula.keputusan === 'menunggu' || semula.keputusan === 'akaun_disekat') {
        return { keputusan: semula.keputusan };
      }
      if ('userId' in semula) return semula;
      const diambil = (ralat as { code?: string } | null)?.code === 'email_exists';
      if (!sintetik || !diambil || generasi >= 5) throw ralat;
    }
  }
}
