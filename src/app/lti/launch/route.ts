import { randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { normalisasiKodTopik } from '@/lib/kod-topik';
import { simpanKonteks, storKonteks, uruskanKonteks } from '@/lib/lti/konteks';
import { perananSerahan, tentukanDestinasi } from '@/lib/lti/destinasi';
import { halamanOidc, hashOidc } from '@/lib/lti/oidc';
import { padankanPengguna, storPengguna } from '@/lib/lti/pengguna';
import { petakanPeranan } from '@/lib/lti/peranan';
import { terimaLaunch } from '@/lib/lti/sahkan';
import { getServiceSupabase } from '@/lib/supabase-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

type DB = ReturnType<typeof getServiceSupabase>;

// Ambang paparan Sudah lulus sahaja. Lulus atau gagal aktiviti ditentukan Moodle.
const MARKAH_LULUS = 70;

async function cariTopik(db: DB, kelas: string, kod: string, pilihan: unknown) {
  const [kuiz, aktiviti] = await Promise.all([
    db.from('qm_live_quizzes').select('id,solo_code,solo_enabled').eq('class_id', kelas).eq('topic_code', kod).maybeSingle(),
    // Lajur portfolio_individu tiba melalui tindanan P1.
    db.from('qm_hunts').select().eq('class_id', kelas).eq('topic_code', kod).maybeSingle(),
  ]);
  if (kuiz.error) throw kuiz.error;
  if (aktiviti.error) throw aktiviti.error;
  // Kod dikongsi kuiz dan aktiviti: ikut item yang dipilih semasa Deep Linking.
  const bertindih = !!(kuiz.data && aktiviti.data);
  if (kuiz.data && (!bertindih || pilihan === kuiz.data.id)) return {
    jenis: 'kuiz' as const, id: kuiz.data.id, kodSolo: kuiz.data.solo_enabled ? kuiz.data.solo_code : null,
  };
  if (aktiviti.data && (!bertindih || pilihan === aktiviti.data.id)) return {
    jenis: aktiviti.data.portfolio_individu ? 'portfolio' as const : 'aktiviti' as const, id: aktiviti.data.id,
  };
}

async function adaAksesKelas(db: DB, pengguna: string) {
  const [milik, jemputan] = await Promise.all([
    db.from('qm_classes').select('id').eq('owner_id', pengguna).eq('is_archived', false).is('ended_at', null).limit(1),
    db.from('qm_class_educators').select('class_id,qm_classes!inner(id)').eq('educator_id', pengguna)
      .not('accepted_at', 'is', null).eq('qm_classes.is_archived', false).is('qm_classes.ended_at', null).limit(1),
  ]);
  if (milik.error) throw milik.error;
  if (jemputan.error) throw jemputan.error;
  return !!(milik.data.length || jemputan.data.length);
}

// KZ-LTI-E2: pencapaian sah yang sudah lulus dihantar terus. Kegagalan di sini tidak menghalang pelancaran.
async function beraturSudahLulus(db: DB, userId: string, kodTopik: string) {
  try {
    const sah = await db.rpc('qm_lti_pencapaian_sah', { p_user: userId, p_topic: kodTopik });
    if (sah.error) throw sah.error;
    const markah: unknown = sah.data?.[0]?.markah;
    if (typeof markah !== 'number' || markah < MARKAH_LULUS) return false;
    const { error } = await db.rpc('qm_lti_beratur_skor', {
      p_user: userId, p_topic: kodTopik, p_score: markah, p_progress: 'FullyGraded', p_sumber: 'lama',
    });
    if (error) throw error;
    return true;
  } catch {
    console.error('[lti-skor] pencapaian lama tidak dapat dimasukkan ke baris gilir');
    // E2 R1: rekod supaya pekerja mencuba semula dan halaman skor gagal memaparkannya.
    try {
      const { error } = await db.rpc('qm_lti_tunda_skor', {
        p_user: userId, p_topic: kodTopik, p_progress: 'FullyGraded', p_sumber: 'lama', p_ralat: 'pelancaran',
      });
      if (error) throw error;
    } catch {
      console.error('[lti-skor] skor tertunda tidak dapat direkod');
    }
    return false;
  }
}

const mesejTunggu = 'Your account needs approval by your instructor or a Kuizen administrator.';
const gagal = 'Your Kuizen account cannot open this activity. Launch again from Moodle.';

export const POST = (req: NextRequest) => terimaLaunch(req, 'launchUrl', undefined, async tuntutan => {
  const peranan = petakanPeranan(tuntutan.roles);
  if (peranan === 'tidak_disokong') return halamanOidc(gagal, 403);
  const db = getServiceSupabase();
  const konteks = await simpanKonteks(db, tuntutan.platform_id, tuntutan.deployment_id, tuntutan);
  if (!konteks) return halamanOidc('This Moodle activity has incomplete launch settings.', 400);

  const pengguna = await padankanPengguna(tuntutan.platform_id, tuntutan, konteks.id, peranan, storPengguna(db));
  if (pengguna.keputusan === 'menunggu') return halamanOidc(mesejTunggu);
  if (!('userId' in pengguna)) return halamanOidc(gagal, 403);

  const { userId } = pengguna;
  const [akaun, pautan] = await Promise.all([
    db.from('qm_profiles').select('role,approved,suspended').eq('id', userId).maybeSingle(),
    db.from('lti_user_links').select('id').eq('platform_id', tuntutan.platform_id)
      .eq('lti_sub', tuntutan.sub).eq('user_id', userId).maybeSingle(),
  ]);
  if (akaun.error) throw akaun.error;
  if (pautan.error) throw pautan.error;
  const profil = akaun.data;
  const role = perananSerahan(peranan, profil?.role);
  if (!profil || !role || profil.suspended || !pautan.data) return halamanOidc(gagal, 403);

  if (konteks.class_id) {
    const kelas = await db.from('qm_classes').select('is_archived,ended_at').eq('id', konteks.class_id).maybeSingle();
    if (kelas.error) throw kelas.error;
    if (!kelas.data || kelas.data.is_archived || kelas.data.ended_at !== null) return halamanOidc(gagal, 403);
  }

  const keputusan = await uruskanKonteks(konteks, tuntutan, userId, peranan, storKonteks(db));
  if (!('sumber' in keputusan)) return halamanOidc(gagal, 403);
  const kodTopik = normalisasiKodTopik(tuntutan.custom?.topic_code);
  const topik = konteks.class_id && kodTopik ? await cariTopik(db, konteks.class_id, kodTopik, tuntutan.custom?.kuizen_activity_id) : undefined;
  const pendidikKelas = keputusan.keputusan === 'kelas_dipautkan' ? keputusan.pendidikKelas
    : peranan === 'pengajar' && profil.approved && await adaAksesKelas(db, userId);
  const destinasi = tentukanDestinasi({ peranan, profil, kelasDipaut: !!konteks.class_id, pendidikKelas, topik });
  if (destinasi.keputusan === 'konteks') return halamanOidc('This Moodle course is not linked to a Kuizen class yet.');
  if (destinasi.keputusan === 'tiada_topik') return halamanOidc('This Moodle link has no matching Kuizen activity.');
  if (destinasi.keputusan !== 'sesi') return halamanOidc(gagal, 403);

  // Fragmen hanya membawa kod topik; markah dibaca semula di pelayan (E2 R4).
  const lulus = peranan === 'pelajar' && konteks.class_id && kodTopik
    && await beraturSudahLulus(db, userId, kodTopik) ? kodTopik : null;

  // Buang rekod lama sebelum jam kod baharu bermula.
  await db.from('lti_handoffs').delete().lt('tamat_pada', new Date(Date.now() - 86_400_000).toISOString());
  const kod = randomBytes(32).toString('base64url');
  const { error } = await db.from('lti_handoffs').insert({
    kod_hash: hashOidc(kod), user_id: userId, resource_link_id: keputusan.sumber, pautan_id: pautan.data.id,
    lti_sub: tuntutan.sub, deployment_id: tuntutan.deployment_id, peranan: role, destinasi: destinasi.laluan,
  });
  if (error) throw error;
  return new Response(null, {
    status: 303, headers: { Location: `/lti/masuk#kod=${kod}${lulus ? `&lulus=${lulus}` : ''}`, 'Cache-Control': 'no-store' },
  });
});
