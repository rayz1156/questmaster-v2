import { NextRequest, NextResponse } from 'next/server';
import { ralatJson } from '@/lib/i18n/ralatApi';
import { getServiceSupabase } from '@/lib/supabase-route';
import {
  larianUjianSedia,
  muatKuizSolo,
  soalanIdsSerasi,
  papanSolo,
  semakMasukSolo,
} from '@/lib/lumba-solo-api';
import { namaBerdaftar } from '@/lib/live-quiz';
import { topengPapan, type TitikUkur } from '@/lib/lumba-solo';
import { muatPelan, muatPersetujuan, perluPersetujuan, titikUntukPeserta } from '@/lib/kajian-solo-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Next.js men-cache panggilan fetch Supabase di dalam route handler secara
// lalai, yang membekukan keadaan sesi (corak laluan live). Paksa setiap
// bacaan pergi ke pangkalan data.
export const fetchCache = 'force-no-store';

/**
 * GET /api/solo/[code]: maklumat awam cabaran. TIADA kunci jawapan: hanya
 * tajuk kuiz, bilangan soalan serasi, perlu log masuk atau tidak, dan papan
 * top 10.
 *
 * Kuiz berkelas: nama pada papan ialah nama berdaftar pelajar, jadi nama
 * penuh hanya dipulangkan kepada ahli kelas (Bearer sah). Pemanggil lain
 * (tanpa log masuk, bukan ahli) menerima inisial sahaja.
 */
export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const svc = getServiceSupabase();
  const kuiz = await muatKuizSolo(svc, params.code);
  if (!kuiz) return ralatJson('Challenge not found.', 404);

  const ids = await soalanIdsSerasi(svc, kuiz.id);
  let papan = await papanSolo(svc, kuiz.id);
  // Perlu log masuk hanya bila kuiz berkelas DAN pemanggil belum log masuk
  // (Bearer sah). Pengguna log masuk yang bukan ahli ditolak di /start (403).
  let needLogin = false;
  let alreadyDone = false;
  // KZ-UTT Fasa 4: titik berkesan bagi pengguna ini (?titik= daripada e-mel)
  // dan teks persetujuan kajian jika belum diputuskan.
  let titik: TitikUkur | null = kuiz.measure_point;
  let consent: { required: boolean; text: string | null; version: number } | null = null;
  // KZ-PQ: semak masuk sentiasa dijalankan supaya borang masuk tetamu kuiz
  // tanpa kelas boleh diisi awal dengan nama dan e-mel akaun.
  const masuk = await semakMasukSolo(req, svc, kuiz);
  if (kuiz.class_id || kuiz.test_mode) {
    if (kuiz.class_id && masuk.response) papan = topengPapan(papan);
    needLogin = masuk.keputusan === 'perlu_log_masuk' || (kuiz.test_mode && !masuk.user);
    // KZ-UTT: beritahu klien jika pengguna sudah menamatkan titik semasa.
    if (kuiz.test_mode && masuk.user) {
      const pelan = await muatPelan(svc, kuiz.id);
      titik = await titikUntukPeserta(svc, kuiz, masuk.user.id, req.nextUrl.searchParams.get('titik'), pelan);
      if (pelan) {
        const p = await muatPersetujuan(svc, kuiz.id, masuk.user.id);
        consent = {
          required: perluPersetujuan(pelan, p),
          text: pelan.consent_text,
          version: pelan.consent_version,
        };
      }
      if (titik) {
        const sedia = await larianUjianSedia(svc, kuiz.id, masuk.user.id, titik);
        alreadyDone = sedia?.status === 'finished';
      }
    }
  }

  // KZ-PQ: nama dan e-mel akaun (data sendiri) untuk mengisi awal borang
  // masuk tetamu kuiz tanpa kelas.
  const emelSendiri = masuk.user?.email && masuk.user.email.includes('@') ? masuk.user.email : null;
  const namaSendiri = !kuiz.class_id && masuk.user ? await namaBerdaftar(svc, masuk.user.id, masuk.user.email) : null;

  return NextResponse.json({
    title: kuiz.title,
    totalQuestions: ids.length,
    needLogin,
    // KZ-UTT: tiada papan pendahulu dalam mod ujian (mata mendedahkan prestasi).
    leaderboard: kuiz.test_mode ? [] : papan,
    testMode: kuiz.test_mode,
    measurePoint: titik,
    testOpen: !kuiz.test_mode || titik !== null,
    alreadyDone,
    consent,
    // KZ-PQ: borang masuk tetamu kuiz tanpa kelas.
    classQuiz: !!kuiz.class_id,
    collectPhone: kuiz.collect_phone,
    guestName: namaSendiri,
    guestEmail: kuiz.class_id ? null : emelSendiri,
  });
}