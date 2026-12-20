import { NextRequest, NextResponse } from 'next/server';
import { ralatJson } from '@/lib/i18n/ralatApi';
import { getServiceSupabase } from '@/lib/supabase-route';
import {
  ciptaLarian,
  ipPermintaan,
  kadarLebih,
  larianUjianSedia,
  muatKuizSolo,
  sambungLarianUjian,
  namaPemainSolo,
  semakMasukSolo,
  tamatkanGendala,
} from '@/lib/lumba-solo-api';
import { hashIp, type TitikUkur } from '@/lib/lumba-solo';
import { muatPelan, muatPersetujuan, perluPersetujuan, titikUntukPeserta } from '@/lib/kajian-solo-api';
import { namaPenuhBerdaftar, potongNama } from '@/lib/live-quiz';
import { sahEmel, sahTelefon } from '@/lib/peserta-kuiz';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

/**
 * POST /api/solo/[code]/start, badan { nickname? }.
 *
 * Semak masuk (corak join Arena), tamatkan larian tergendala milik pemain
 * sama (playing lebih 30 minit), kuat kuasa had kadar (maksimum 20 larian
 * dalam 10 minit), kemudian cipta larian baharu dengan soalan serasi yang
 * dikocok pelayan (maksimum 30). Token larian mentah dipulangkan sekali
 * sahaja; pangkalan data hanya menyimpan sha256 hex.
 *
 * KZ-UTT (mod ujian): log masuk wajib walaupun kuiz tanpa kelas, pendidik
 * mesti sudah membuka satu titik (T1, T2 atau T3), dan setiap pengguna hanya
 * ada SATU larian bagi setiap titik. Larian yang belum selesai disambung
 * (token baharu, soalan seterusnya); larian yang sudah selesai ditolak 409.
 *
 * KZ-UTT Fasa 4: badan boleh membawa { titik: 'T2' | 'T3' } daripada pautan
 * e-mel; titik itu dipakai jika tetingkap peserta terbuka mengikut pelan
 * pengukuran. Jika pelan ada teks persetujuan dan peserta belum memberi
 * keputusan, 409 CONSENT_REQUIRED dipulangkan dahulu.
 */
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const svc = getServiceSupabase();
  const kuiz = await muatKuizSolo(svc, params.code);
  if (!kuiz) return ralatJson('Challenge not found.', 404);

  const body = (await req.json().catch(() => null)) ?? {};

  const masuk = await semakMasukSolo(req, svc, kuiz);
  if (masuk.response) return masuk.response;

  // KZ-PQ: kuiz tanpa kelas menerima tetamu, jadi butiran peserta disemak
  // DI PELAYAN (nama penuh dan e-mel wajib; telefon wajib bila togol
  // "Ask for phone number" pendidik dihidupkan). Disimpan ke
  // qm_quiz_participants selepas larian berjaya dicipta.
  const tanpaKelas = !kuiz.class_id;
  let emelPeserta: string | null = null;
  let telefonPeserta: string | null = null;
  let fullName = '';
  if (typeof body.full_name === 'string') {
    fullName = body.full_name.trim().replace(/\s+/g, ' ');
  }
  let emelBadan = '';
  if (typeof body.email === 'string') emelBadan = body.email.trim();
  let telefonBadan = '';
  if (typeof body.phone === 'string') telefonBadan = body.phone.trim();
  if (tanpaKelas) {
    // Pengguna log masuk: e-mel daripada akaun (token), bukan daripada badan.
    emelPeserta = sahEmel(masuk.user ? masuk.user.email : emelBadan);
    if (masuk.user) fullName = (await namaPenuhBerdaftar(svc, masuk.user.id, masuk.user.email)) ?? '';
    if (!emelPeserta) {
      return ralatJson('A valid email address is required.', 400);
    }
    if (!masuk.user) {
      if (!fullName || fullName.length > 120) {
        return ralatJson('Your full name is required (120 characters or fewer).', 400);
      }
    }
    if (kuiz.collect_phone) {
      telefonPeserta = sahTelefon(telefonBadan);
      if (!telefonPeserta) {
        return ralatJson(
          'A valid phone number is required (8 to 20 characters: digits, +, space or hyphen).',
          400,
        );
      }
    }
  }

  const peserta = tanpaKelas && emelPeserta
    ? { full_name: fullName, email: emelPeserta, phone: telefonPeserta }
    : null;

  // KZ-UTT: titik bagi larian ini (Fasa 4: boleh berbeza bagi setiap peserta).
  let titik: TitikUkur | null = kuiz.measure_point;
  if (kuiz.test_mode) {
    if (!masuk.user) {
      return ralatJson('Sign in to take this test.', 401, { code: 'LOGIN_REQUIRED' });
    }
    const pelan = await muatPelan(svc, kuiz.id);
    if (perluPersetujuan(pelan, await muatPersetujuan(svc, kuiz.id, masuk.user.id))) {
      return ralatJson('Please read the research consent first.', 409, { code: 'CONSENT_REQUIRED' });
    }
    titik = await titikUntukPeserta(svc, kuiz, masuk.user.id, body.titik, pelan);
    if (!titik) {
      return ralatJson('This test is not open yet.', 409, { code: 'TEST_NOT_OPEN' });
    }
    const sedia = await larianUjianSedia(svc, kuiz.id, masuk.user.id, titik);
    if (sedia) {
      if (sedia.status === 'finished') {
        return ralatJson('You have already completed this test.', 409, { code: 'TEST_DONE' });
      }
      if (peserta) {
        const { error } = await svc.from('qm_quiz_participants').upsert({
          ...peserta, quiz_id: kuiz.id, mode: 'solo', solo_run_id: sedia.id, user_id: masuk.user.id,
        }, { onConflict: 'solo_run_id', ignoreDuplicates: true });
        if (error) return ralatJson('Could not save participation details.', 503);
      }
      const sambung = await sambungLarianUjian(svc, sedia);
      if (!sambung.larian || !sambung.token) {
        return ralatJson('Could not resume the test.', 503);
      }
      return NextResponse.json({
        runId: sambung.larian.id,
        runToken: sambung.token,
        totalQuestions: sambung.larian.question_ids.length,
        answered: sambung.larian.next_idx,
        resumed: true,
        testMode: true,
      });
    }
  }

  // KZ-UTT: mod ujian sentiasa memakai nama berdaftar pengguna (log masuk wajib).
  const nickname = tanpaKelas ? potongNama(fullName) : await namaPemainSolo(
    svc,
    masuk.keputusan === 'ahli' || (kuiz.test_mode && masuk.user) ? 'ahli' : 'tetamu',
    masuk.user,
    body.nickname,
  );
  if (!nickname) return ralatJson('A player name must be 1 to 24 characters.', 400);

  const ipHash = hashIp(ipPermintaan(req));

  // Had kadar sebelum apa-apa ditulis.
  if (await kadarLebih(svc, kuiz.id, masuk.user?.id ?? null, ipHash)) {
    return ralatJson('Too many runs. Please wait a minute and try again.', 429);
  }

  // Larian playing yang tergendala milik pemain sama ditandakan expired
  // (mod ujian tidak perlu: larian ujian disambung, bukan diganti).
  if (!kuiz.test_mode) await tamatkanGendala(svc, kuiz.id, masuk.user?.id ?? null, ipHash);

  const cipta = await ciptaLarian(svc, kuiz, nickname, masuk.user?.id ?? null, ipHash, {
    testMode: kuiz.test_mode,
    measurePoint: titik,
  }, peserta);
  if (cipta.sebab === 'kurang') {
    return ralatJson('This quiz needs at least 3 multiple-choice questions.', 409);
  }
  if (!cipta.larian || !cipta.token) {
    return ralatJson('Could not start the run.', 503);
  }

  return NextResponse.json({
    runId: cipta.larian.id,
    runToken: cipta.token,
    totalQuestions: cipta.larian.question_ids.length,
    answered: 0,
    resumed: false,
    testMode: kuiz.test_mode,
  });
}