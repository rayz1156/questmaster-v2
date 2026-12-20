/**
 * POST /api/live/play/[code]/join, peserta masuk sesi kuiz langsung.
 *
 * Peserta tiada akaun: semua akses melalui getServiceSupabase() (service role)
 * dan lajur ditapis secara eksplisit di sini. Balasan 409 jika sesi sudah
 * tamat atau nama sudah diambil.
 *
 * Tiket V2-007: jika Bearer sah (auth.getUser(token), bukan kuki) DAN pengguna
 * ahli (qm_class_members) atau educator (qm_class_educators diterima, atau
 * pemilik qm_classes) kelas milik kuiz sesi itu, guna nama berdaftar
 * (display_name, dipotong 24 aksara) dan abaikan nickname daripada klien.
 * Selepas qm_live_join_player berjaya, kemas kini qm_live_players.user_id
 * untuk baris yang baru dicipta sahaja. Jika nama berdaftar sudah diambil
 * (LV009), cuba "<nama> 2" hingga "<nama> 9". Jika pengguna yang sama sudah
 * ada baris dengan user_id sama dalam sesi itu, pulangkan pemain sedia ada
 * (sambung semula): player_token hanya dipulangkan kepada pemilik yang sama,
 * yang sudah disahkan melalui Bearer.
 *
 * Tiket V2-012: kelas kuiz dicari SEBELUM sebarang logik nama. Kuiz yang
 * berkongsi dengan kelas kini ditutup kepada tetamu:
 *   * tidak log masuk (atau Bearer tidak sah): 401 LOGIN_REQUIRED;
 *   * log masuk tetapi bukan ahli kelas: 403 NOT_CLASS_MEMBER;
 *   * ahli: aliran V2-007 penuh, markah dipautkan ke akaun (indeks unik
 *     0049 memaksa satu baris bagi setiap pengguna dalam setiap sesi).
 * Kuiz tanpa kelas kekal terbuka kepada tetamu sesiapa sahaja.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase, getRouteSupabase, bearerFromReq } from '@/lib/supabase-route';
import { namaBerdaftar, namaPenuhBerdaftar, ahliKelas, keputusanMasuk, potongNama } from '@/lib/live-quiz';
import { ralatJson } from '@/lib/i18n/ralatApi';
import { sahEmel, sahTelefon } from '@/lib/peserta-kuiz';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Next.js men-cache panggilan fetch Supabase di dalam route handler secara
// lalai, yang membekukan keadaan sesi langsung (status kekal 'asking' walaupun
// pangkalan data sudah 'revealed'). Paksa setiap bacaan pergi ke pangkalan data.
export const fetchCache = 'force-no-store';

interface SessionRow {
  id: string;
  status: string;
  quiz_id: string | null;
}

interface JoinRpcRow { player_id: string; player_token: string; nickname?: string }

interface JoinError { code?: string; message: string }

// "<nama> 2" hingga "<nama> 9", tetap 24 aksara maksimum.
function namaAkhiran(nama: string, i: number): string {
  const akhiran = ' ' + String(i);
  return nama.slice(0, 24 - akhiran.length) + akhiran;
}

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const code = String(params.code || '').toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return ralatJson('Invalid session code.', 400);
  }

  // Badan pilihan bagi pengguna berdaftar (klien masih menghantar nickname
  // terkunci, tetapi nilai itu tidak dipercayai).
  // Temuan R3 (V2-007-sec): bezakan badan TERLALU BESAR (413) daripada JSON
  // rosak (400). Badan kosong dibenarkan: pengguna berdaftar boleh POST
  // tanpa badan, dan nickname kekal kosong tanpa mesej mengelirukan.
  const HAD_BADAN = 1_000_000; // selari client_max_body_size nginx 1 MB
  const panjangBadan = Number(req.headers.get('content-length') || 0);
  if (panjangBadan > HAD_BADAN) {
    return ralatJson('Request body too large.', 413);
  }
  let raw = '';
  try {
    raw = await req.text();
  } catch {
    raw = '';
  }
  if (raw.length > HAD_BADAN) {
    return ralatJson('Request body too large.', 413);
  }
  let nickname = '';
  // KZ-PQ: butiran tetamu kuiz tanpa kelas (nama penuh, e-mel, telefon).
  let fullName = '';
  let emelBadan = '';
  let telefonBadan = '';
  if (raw.trim() !== '') {
    try {
      const body = JSON.parse(raw) as { nickname?: unknown; full_name?: unknown; email?: unknown; phone?: unknown };
      if (typeof body?.nickname === 'string') nickname = body.nickname.trim();
      if (typeof body?.full_name === 'string') fullName = body.full_name.trim().replace(/\s+/g, ' ');
      if (typeof body?.email === 'string') emelBadan = body.email.trim();
      if (typeof body?.phone === 'string') telefonBadan = body.phone.trim();
    } catch {
      // Badan bukan JSON: ralat yang jujur, bukan "nama mesti 1 hingga 24".
      return ralatJson('Invalid request body.', 400);
    }
  }

  const supa = getServiceSupabase();

  const { data: session } = (await supa
    .from('qm_live_sessions')
    .select('id, status, quiz_id')
    .eq('code', code)
    .neq('status', 'ended')
    .limit(1)
    .maybeSingle()) as { data: SessionRow | null };
  if (!session) {
    return ralatJson('Session not found, or already over.', 404);
  }
  if (session.status === 'ended') {
    return ralatJson('This session is already over.', 409);
  }

  // Kelas kuiz sesi ini dicari SEBELUM sebarang logik nama (V2-012):
  // keahlian kelas menentukan sama ada sesi ini terbuka kepada tetamu.
  let classId: string | null = null;
  let collectPhone = false;
  if (session.quiz_id) {
    const { data: quiz, error: quizError } = await supa
      .from('qm_live_quizzes')
      .select('class_id, collect_phone')
      .eq('id', session.quiz_id)
      .limit(1)
      .maybeSingle();
    if (quizError || !quiz) return ralatJson('Could not read quiz settings.', 503);
    classId = (quiz?.class_id as string | null | undefined) || null;
    collectPhone = (quiz?.collect_phone as boolean | null | undefined) === true;
  }

  // Identiti berdaftar daripada Bearer (pilihan). Email datang bersama token
  // daripada auth.getUser; qm_profiles tiada lajur email (migrasi 0009b),
  // jadi jangan pilih email daripada qm_profiles.
  let user: { id: string; email: string | null } | null = null;
  const token = bearerFromReq(req);
  if (token) {
    const routeSupa = getRouteSupabase(req);
    const { data: gu } = await routeSupa.auth.getUser(token);
    if (gu.user) {
      user = { id: gu.user.id, email: typeof gu.user.email === 'string' ? gu.user.email : null };
    }
  }

  let ahli = false;
  if (classId && user) {
    // Temuan R1 (V2-007-sec): semakan keahlian kongsi dengan whoami
    // (src/lib/live-quiz.ts). Pendidik diterima dan pemilik kelas turut
    // diterima; qm_class_members ialah jadual PESERTA sahaja.
    const k = await ahliKelas(supa, classId, user.id);
    ahli = !!(k.member || k.educator || k.owner);
  }

  // Satu tempat keputusan aliran masuk (V2-012), dikongsi dengan halaman main
  // melalui keputusanMasuk dalam src/lib/live-quiz.ts.
  const keputusan = keputusanMasuk({ adaKelas: !!classId, logMasuk: !!user, ahli });

  if (keputusan === 'perlu_log_masuk') {
    return ralatJson('Sign in to play this class quiz.', 401, { code: 'LOGIN_REQUIRED' });
  }
  if (keputusan === 'bukan_ahli') {
    return ralatJson('Join the class first to play this quiz.', 403, { code: 'NOT_CLASS_MEMBER' });
  }

  // Sahkan butiran peserta kuiz tanpa kelas sebelum memulakan kemasukan.
  const tanpaKelas = !classId;
  let emelPeserta: string | null = null;
  let telefonPeserta: string | null = null;
  if (tanpaKelas) {
    // Pengguna log masuk: e-mel daripada akaun (token), bukan daripada badan.
    emelPeserta = sahEmel(user ? user.email : emelBadan);
    if (user) fullName = (await namaPenuhBerdaftar(supa, user.id, user.email)) ?? '';
    if (!emelPeserta) {
      return ralatJson('A valid email address is required.', 400);
    }
    if (!user) {
      if (!fullName || fullName.length > 120) {
        return ralatJson('Your full name is required (120 characters or fewer).', 400);
      }
    }
    if (collectPhone) {
      telefonPeserta = sahTelefon(telefonBadan);
      if (!telefonPeserta) {
        return ralatJson(
          'A valid phone number is required (8 to 20 characters: digits, +, space or hyphen).',
          400,
        );
      }
    }
  }

  // Kuiz kelas dan ahli: nama berdaftar (V2-007). Jika profil belum ada nama
  // (tiada display_name dan tiada email pada token), guna nickname daripada
  // badan supaya pengguna tetap boleh bermain dan markah tetap dipautkan.
  // KZ-PQ: pada kuiz tanpa kelas, pengguna log masuk turut dipautkan ke
  // baris pemain (nama daripada akaun, jatuh ke nama penuh tetamu).
  let daftar: { userId: string; nama: string } | null = null;
  if (user && (keputusan === 'ahli' || tanpaKelas)) {
    const nama = (tanpaKelas ? potongNama(fullName) : await namaBerdaftar(supa, user.id, user.email))
      || potongNama(nickname);
    if (nama) {
      daftar = { userId: user.id, nama };
    } else {
      return ralatJson('A player name must be 1 to 24 characters.', 400);
    }
  }

  // Sambung semula: baris sedia ada milik pengguna yang sama dalam sesi ini.
  // player_token dipulangkan HANYA kepada pemilik yang sama (sudah disahkan
  // melalui Bearer), jadi tiada token pemain lain terdedah.
  if (daftar && !tanpaKelas) {
    const { data: sedia } = await supa
      .from('qm_live_players')
      .select('id, player_token, nickname')
      .eq('session_id', session.id)
      .eq('user_id', daftar.userId)
      .limit(1)
      .maybeSingle();
    if (sedia) {
      return NextResponse.json({
        playerId: sedia.id,
        playerToken: sedia.player_token,
        nickname: sedia.nickname,
        sessionId: session.id,
        status: session.status,
      });
    }
  }

  const namaMain = daftar ? daftar.nama : (tanpaKelas && fullName ? potongNama(fullName) : null) || nickname;
  // Had 1 hingga 24 aksara hanya untuk nama bebas; nama berdaftar sentiasa
  // sah (dipotong 24) dan badan permintaan boleh kosong sama sekali.
  if (!daftar && (namaMain.length < 1 || namaMain.length > 24)) {
    return ralatJson('A player name must be 1 to 24 characters.', 400);
  }

  // Sisipan pemain melalui qm_live_join_player (migrasi 0018): kiraan pemain
  // dan sisipan dilakukan dalam SATU transaksi di pelayan pangkalan data
  // (baris sesi dikunci, sisipan bersyarat), supaya dua pemain yang masuk
  // serentak pada tempat terakhir tidak kedua-duanya berjaya.
  // Pengguna berdaftar mencuba nama asas, kemudian akhiran 2 hingga 9.
  let cubaan: string[];
  if (daftar) {
    cubaan = [namaMain];
    for (let i = 2; i <= 9; i++) cubaan.push(namaAkhiran(namaMain, i));
  } else {
    cubaan = [namaMain];
  }

  let joined: JoinRpcRow[] | null = null;
  let joinError: JoinError | null = null;
  let namaDigunakan = namaMain;
  for (const calon of cubaan) {
    const args = { p_session_id: session.id, p_nickname: calon };
    const r = (await (tanpaKelas && emelPeserta
      ? supa.rpc('qm_live_join_public', {
          ...args, p_user: user?.id ?? null, p_name: fullName,
          p_email: emelPeserta, p_phone: telefonPeserta,
        })
      : supa.rpc('qm_live_join_player', args))) as { data: JoinRpcRow[] | null; error: JoinError | null };
    joined = r.data;
    joinError = r.error;
    namaDigunakan = r.data?.[0]?.nickname ?? calon;
    if (!joinError) break;
    // Cuma nama diambil: pengguna berdaftar boleh cuba akhiran seterusnya.
    if (joinError.code === 'LV009' && daftar) continue;
    break;
  }

  if (joinError || !joined || joined.length === 0) {
    // LV009 = nama sudah diambil (kekangan unik di pelayan pangkalan data).
    if (joinError?.code === 'LV009') {
      return ralatJson(joinError.message || 'That name is taken. Please choose another.', 409);
    }
    // LV005 = had pemain sesi telah dicapai (Bahagian 2.3).
    if (joinError?.code === 'LV005') {
      return ralatJson(joinError.message || 'This session is full.', 409);
    }
    // LV004 = sesi tidak dijumpai.
    if (joinError?.code === 'LV004') {
      return ralatJson('Session not found, or already over.', 404);
    }
    return ralatJson(joinError?.message || 'Could not join the session.', 500);
  }

  // Kaitkan baris pemain yang BARU dicipta dengan pengguna berdaftar
  // (user_id masih null, lihat syarat .is). Service role, baris ini sahaja.
  if (daftar && !tanpaKelas) {
    const upd = await supa
      .from('qm_live_players')
      .update({ user_id: daftar.userId })
      .eq('id', joined[0].player_id)
      .is('user_id', null);

    // Indeks unik 0049 (session_id, user_id) WHERE user_id IS NOT NULL: dua
    // POST serentak daripada pengguna yang sama boleh kedua-duanya berjaya
    // disisipkan (user_id masih null) dan hanya satu UPDATE berjaya. Yang
    // kalah menerima 23505: baris pemilik sebenar telah wujud, jadi
    // pulangkan baris itu sebagai sambung semula dan buang baris kalah
    // supaya ia tidak memakan petak had pemain.
    if (upd.error && /23505|duplicate key/i.test(String(upd.error.message || ''))) {
      const { data: sedia } = await supa
        .from('qm_live_players')
        .select('id, player_token, nickname')
        .eq('session_id', session.id)
        .eq('user_id', daftar.userId)
        .limit(1)
        .maybeSingle();
      if (sedia) {
        await supa
          .from('qm_live_players')
          .delete()
          .eq('id', joined[0].player_id)
          .is('user_id', null);
        return NextResponse.json({
          playerId: sedia.id,
          playerToken: sedia.player_token,
          nickname: sedia.nickname,
          sessionId: session.id,
          status: session.status,
        });
      }
    }
  }

  return NextResponse.json({
    playerId: joined[0].player_id,
    playerToken: joined[0].player_token,
    nickname: namaDigunakan,
    sessionId: session.id,
    status: session.status,
  });
}
