import { normalisasiKodTopik } from '../kod-topik';
import type { getServiceSupabase } from '../supabase-route';
import type { TuntutanLti } from './jenis';
import type { PerananLti } from './peranan';

const teks = (nilai: unknown) => typeof nilai === 'string' && nilai.trim() ? nilai : undefined;
type DB = ReturnType<typeof getServiceSupabase>;
type Konteks = { id: string; class_id: string | null };
type KeputusanDaftar = 'daftar' | 'kelas_tiada' | 'kelas_diarkib' | 'kelas_tamat' | 'peserta_dibuang' | 'akaun_disekat';

// Deep Linking tiada resource_link, jadi konteks kursus disimpan sendiri.
export async function simpanKonteksKursus(db: DB, platform: string, deployment: string, tuntutan: TuntutanLti) {
  const context_id = teks(tuntutan.context?.id);
  if (!context_id) return null;
  const { data, error } = await db.from('lti_contexts').upsert({
    platform_id: platform, deployment_id: deployment, context_id,
    tajuk: teks(tuntutan.context?.title), label: teks(tuntutan.context?.label),
    nrps_url: teks(tuntutan.namesroleservice?.context_memberships_url),
  }, { onConflict: 'platform_id,context_id' }).select('id,class_id').single<Konteks>();
  if (error) throw error;
  return data;
}

export async function simpanKonteks(db: DB, platform: string, deployment: string, tuntutan: TuntutanLti) {
  const resourceId = teks(tuntutan.resource_link?.id);
  if (!resourceId) return null;
  const data = await simpanKonteksKursus(db, platform, deployment, tuntutan);
  return data && { ...data, resourceId, platform };
}

export function storKonteks(db: DB) {
  return {
    async simpanSumber(rekod: Record<string, string | undefined>) {
      const { data, error } = await db.from('lti_resource_links').upsert(rekod, {
        onConflict: 'context_id,resource_link_id',
      }).select('id').single<{ id: string }>();
      if (error) throw error;
      return data.id;
    },
    async simpanLaunch(rekod: Record<string, string | null>) {
      const { error } = await db.from('lti_launch_users').upsert(rekod, { onConflict: 'user_id,resource_link_id' });
      if (error) throw error;
    },
    async daftar(classId: string, userId: string, platform: string, sub: string): Promise<KeputusanDaftar> {
      const { data, error } = await db.rpc('lti_daftar_ahli_kelas', { p_class: classId, p_user: userId, p_platform: platform, p_sub: sub });
      if (error) throw error;
      return data;
    },
    async pendidik(classId: string, userId: string) {
      const { data: kelas, error } = await db.from('qm_classes').select('owner_id').eq('id', classId).single();
      if (error) throw error;
      if (kelas.owner_id === userId) return true;
      const { data, error: ralat } = await db.from('qm_class_educators').select('educator_id')
        .eq('class_id', classId).eq('educator_id', userId).not('accepted_at', 'is', null).maybeSingle();
      if (ralat) throw ralat;
      return !!data;
    },
  };
}

export async function uruskanKonteks(konteks: Konteks & { resourceId: string; platform: string }, tuntutan: TuntutanLti,
  userId: string, peranan: PerananLti, stor: ReturnType<typeof storKonteks>) {
  if (konteks.class_id && peranan === 'pelajar') {
    const keputusan = await stor.daftar(konteks.class_id, userId, konteks.platform, tuntutan.sub);
    if (keputusan !== 'daftar') return { keputusan };
  }
  const lineitem = teks(tuntutan.endpoint?.lineitem);
  const masa = new Date().toISOString();
  const sumber = await stor.simpanSumber({
    context_id: konteks.id, resource_link_id: konteks.resourceId, tajuk: teks(tuntutan.resource_link?.title),
    topic_code: normalisasiKodTopik(tuntutan.custom?.topic_code) ?? undefined,
    lineitem_url: lineitem, dikemas_pada: masa,
  });
  await stor.simpanLaunch({
    user_id: userId, resource_link_id: sumber, lti_sub: tuntutan.sub, lineitem_url: lineitem ?? null,
    launch_terakhir: masa,
  });
  if (!konteks.class_id) return { keputusan: 'konteks_belum_dipautkan', sumber } as const;
  const pendidikKelas = peranan === 'pengajar' && await stor.pendidik(konteks.class_id, userId);
  return { keputusan: 'kelas_dipautkan', pendidikKelas, sumber } as const;
}
