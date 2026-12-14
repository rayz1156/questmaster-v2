import { randomBytes, randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { bacaTetapanDeepLink } from '@/lib/lti/deeplink';
import { simpanKonteksKursus } from '@/lib/lti/konteks';
import { halamanOidc, hashOidc } from '@/lib/lti/oidc';
import { padankanPengguna, storPengguna } from '@/lib/lti/pengguna';
import { bolehDeepLink } from '@/lib/lti/peranan';
import { terimaLaunch } from '@/lib/lti/sahkan';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const gagal = 'Only an approved instructor of the linked Kuizen class can choose activities.';
const mesejTunggu = 'Your account needs approval by your instructor or a Kuizen administrator.';

export const POST = (req: NextRequest) => terimaLaunch(req, 'deepLinkUrl', undefined, async tuntutan => {
  if (!bolehDeepLink(tuntutan.roles)) return halamanOidc(gagal, 403);
  const db = getServiceSupabase();
  const platform = await db.from('lti_platforms').select('issuer').eq('id', tuntutan.platform_id).single();
  if (platform.error) throw platform.error;
  const tetapan = bacaTetapanDeepLink(tuntutan.deep_linking_settings, platform.data.issuer);
  if (!tetapan) return halamanOidc('This Moodle request has invalid content selection settings.', 400);
  const konteks = await simpanKonteksKursus(db, tuntutan.platform_id, tuntutan.deployment_id, tuntutan);
  if (!konteks) return halamanOidc('This Moodle course has incomplete launch settings.', 400);

  const pengguna = await padankanPengguna(tuntutan.platform_id, tuntutan, konteks.id, 'pengajar', storPengguna(db));
  if (pengguna.keputusan === 'menunggu') return halamanOidc(mesejTunggu, 403);
  if (!('userId' in pengguna)) return halamanOidc(gagal, 403);
  const { userId } = pengguna;
  const pautan = await db.from('lti_user_links').select('id').eq('platform_id', tuntutan.platform_id)
    .eq('lti_sub', tuntutan.sub).eq('user_id', userId).maybeSingle();
  if (pautan.error) throw pautan.error;
  if (!pautan.data) return halamanOidc(gagal, 403);

  // Buang sesi lama; serahannya turut dipadam melalui FK.
  await db.from('lti_deeplink_sesi').delete().lt('tamat_pada', new Date(Date.now() - 86_400_000).toISOString());
  const sesi = randomUUID();
  const rekod = await db.from('lti_deeplink_sesi').insert({
    id: sesi, user_id: userId, pautan_id: pautan.data.id, lti_sub: tuntutan.sub,
    platform_id: tuntutan.platform_id, deployment_id: tuntutan.deployment_id, context_id: konteks.id,
    return_url: tetapan.returnUrl, data: tetapan.data,
  });
  if (rekod.error) throw rekod.error;

  // Fungsi yang sama menentukan akses untuk halaman pemilihan.
  const senarai = await db.rpc('qm_lti_dl_senarai', { p_sesi: sesi, p_user: userId });
  if (senarai.error) throw senarai.error;
  if (!senarai.data?.kelas?.length) {
    await db.from('lti_deeplink_sesi').delete().eq('id', sesi);
    return halamanOidc(gagal, 403);
  }

  const kod = randomBytes(32).toString('base64url');
  const { error } = await db.from('lti_handoffs').insert({
    kod_hash: hashOidc(kod), user_id: userId, deeplink_id: sesi, pautan_id: pautan.data.id,
    lti_sub: tuntutan.sub, deployment_id: tuntutan.deployment_id, peranan: 'educator',
    destinasi: `/lti/pilih?sesi=${sesi}`,
  });
  if (error) throw error;
  return new Response(null, {
    status: 303, headers: { Location: `/lti/masuk#kod=${kod}`, 'Cache-Control': 'no-store' },
  });
});
