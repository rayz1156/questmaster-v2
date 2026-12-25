/**
 * Pembantu kongsi untuk laluan hos Kuiz Langsung (src/app/api/live/).
 *
 * Keselamatan: semua tulisan hos mesti melalui semakan pendidik di sini.
 * Kunci jawapan (correct_key) TIDAK PERNAH dilog. Laluan peserta berada di
 * src/app/api/live/play/ dan hanya menggunakan bahagian "Nama dan keahlian
 * peserta" di bawah (dikongsi oleh whoami dan join, temuan R1 V2-007-sec);
 * semakan hos di bahagian ini tidak digunakan oleh laluan peserta.
 */
import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { bearerFromReq, getServiceSupabase, requireUser } from '@/lib/supabase-route';

type SupaClient = Awaited<ReturnType<typeof requireUser>>['supa'];

export interface LiveHostAuth {
  user: User;
  supa: SupaClient;
  /** Jika tidak null, pulangkan terus sebagai balasan. */
  response: NextResponse | null;
}

const ADMIN_ROLES = ['admin', 'superadmin'];

export interface LiveQuizRow {
  id: string; class_id: string | null; owner_id: string;
  title: string; description: string | null; created_at: string;
  streak_bonus?: boolean;
  topic_code?: string | null;
  /** KZ-PQ: togol "Ask for WhatsApp number" untuk tetamu kuiz tanpa kelas. */
  collect_phone?: boolean;
}
export interface LiveQuestionRow {
  id: string; quiz_id: string; order_idx: number; prompt: string;
  options: { key: string; text: string }[]; correct_key: string;
  points: number; time_limit_sec: number; use_countdown?: boolean;
  double_points?: boolean;
  /** KZ-045: jenis soalan bank tunggal ('multiple' untuk baris lama). */
  qtype?: string;
  /** KZ-045: kunci jawapan jenis bukan aneka (RAHSIA; editor sahaja). */
  data?: unknown;
  hint?: unknown;
}

/* ============================================================
 * KZ-045: satu bank soalan
 * ============================================================
 * Bank Kuiz kini memegang 6 jenis soalan Arena. Enjin Live (klasik,
 * lumba, raksasa) hanya memainkan soalan SERASI Live: aneka pilihan
 * atau betul-salah dengan TEPAT satu jawapan betul. Semua laluan yang
 * mengindeks soalan untuk DIMAINKAN mesti membaca melalui helper
 * soalanSerasiLive di bawah supaya current_index sentiasa merujuk
 * senarai yang sama; laluan penyuntingan pendidik terus membaca semua.
 */

/** Lajur soalan untuk laluan penyuntingan pendidik (termasuk kunci). */
export const LAJUR_SOALAN_PENUH =
  'id, quiz_id, order_idx, prompt, options, correct_key, points, time_limit_sec, use_countdown, double_points, qtype, data, hint';

/** Baca soalan kuik yang serasi enjin Live, ikut order_idx. */
export function soalanSerasiLive(supa: SupaClient, quizId: string, lajur: string) {
  return supa
    .from('qm_live_questions')
    .select(lajur)
    .eq('quiz_id', quizId)
    .in('qtype', ['multiple', 'ox'])
    .neq('correct_key', '')
    .order('order_idx');
}

/* ============================================================
 * Pemarkahan
 * ============================================================
 * Setanding Kahoot. Kahoot memberi
 *     mata = bulat( (1 - (masa / had) / 2) * mata_penuh )
 * jadi betul serta-merta dapat penuh dan betul pada saat terakhir dapat
 * separuh. Kahoot juga memberi mata penuh untuk jawapan betul di bawah 0.5
 * saat, supaya kelewatan rangkaian tidak menghukum pemain.
 *
 * Kuizen menambah satu perkara yang Kahoot tiada dalam permainan langsung:
 * pendidik boleh mematikan kira detik. Bila dimatikan, tiada had masa, tetapi
 * mata masih menurun mengikut masa melalui lengkung susut lembut
 *     mata = mata_penuh * (0.5 + 0.5 * rentak / (rentak + masa))
 * yang menghampiri 50% tanpa pernah rata sepenuhnya. Jadi dua pemain yang
 * menjawab betul pada saat ke-30 dan saat ke-90 tetap tidak sama markah.
 */

/** Jawapan betul di bawah tempoh ini sentiasa dapat mata penuh (paras Kahoot). */
export const SCORE_INSTANT_MS = 500;
/**
 * Bonus rentetan, mengikut jadual Kahoot: jawapan betul kedua berturut-turut
 * dapat +100, ketiga +200, dan seterusnya, berhenti pada +500.
 *
 * Satu perbezaan yang disengajakan: bonus diskalakan mengikut mata asas soalan
 * (asas / 1000). Pada soalan 1000 mata lalai ia sama persis dengan Kahoot,
 * tetapi pada soalan 100 mata bonus tidak lagi menenggelamkan mata jawapan.
 */
export const STREAK_BONUS_STEP = 100;
export const STREAK_BONUS_MAX = 500;
export const STREAK_BONUS_REFERENCE_POINTS = 1000;
/** Kelonggaran rangkaian selepas kira detik tamat sebelum mata jadi sifar. */
export const SCORE_LATE_GRACE_MS = 1500;
/** Nisbah terendah bagi jawapan betul yang paling lambat. */
export const SCORE_FLOOR_RATIO = 0.5;

export interface ScoreInput {
  isCorrect: boolean;
  /** Masa dari soalan dibuka, dikira di pelayan. */
  msTaken: number;
  /** Mata penuh soalan sebelum darab dua. */
  points: number;
  /** Had masa bila kira detik hidup; rentak rujukan bila dimatikan. */
  timeLimitSec: number;
  useCountdown: boolean;
  /** Suis setiap soalan: darabkan mata asas dengan dua. */
  doublePoints?: boolean;
  /** Bilangan jawapan betul berturut-turut TERMASUK jawapan ini. */
  streak?: number;
  /** Suis setiap kuiz, dipetik ke sesi. */
  streakBonusEnabled?: boolean;
}

export interface ScoreResult {
  /** Jumlah yang ditambah kepada skor: basePoints + streakBonus. */
  pointsAwarded: number;
  /** Mata kelajuan sahaja, sudah termasuk darab dua. */
  basePoints: number;
  /** Bonus rentetan sahaja. */
  streakBonus: number;
  /** Kira detik sudah tamat, jadi jawapan ini tidak diberi mata. */
  late: boolean;
}

/** Kira mata satu jawapan. Satu-satunya tempat formula ini wujud. */
export function scoreAnswer(input: ScoreInput): ScoreResult {
  const nil = { pointsAwarded: 0, basePoints: 0, streakBonus: 0 };
  if (!input.isCorrect) return { ...nil, late: false };

  const base = Math.max(1, Math.floor(input.points)) * (input.doublePoints ? 2 : 1);
  const t = Math.max(0, input.msTaken);
  const windowMs = Math.max(1, Math.floor(input.timeLimitSec)) * 1000;

  // Lewat melepasi kelonggaran rangkaian: tiada mata, dan rentetan putus.
  if (input.useCountdown && t > windowMs + SCORE_LATE_GRACE_MS) {
    return { ...nil, late: true };
  }

  let basePoints: number;
  if (t <= SCORE_INSTANT_MS) {
    basePoints = base;
  } else {
    const ratio = input.useCountdown
      ? Math.max(0, 1 - t / windowMs)
      : windowMs / (windowMs + t);
    basePoints = Math.round(base * (SCORE_FLOOR_RATIO + (1 - SCORE_FLOOR_RATIO) * ratio));
  }

  let streakBonus = 0;
  const streak = Math.max(0, Math.floor(input.streak ?? 0));
  if (input.streakBonusEnabled && streak >= 2) {
    const flat = Math.min(STREAK_BONUS_MAX, (streak - 1) * STREAK_BONUS_STEP);
    streakBonus = Math.round(flat * (base / STREAK_BONUS_REFERENCE_POINTS));
  }

  return { pointsAwarded: basePoints + streakBonus, basePoints, streakBonus, late: false };
}
export interface LiveSessionRow {
  id: string; quiz_id: string; host_id: string; code: string; status: string;
  current_index: number; question_started_at: string | null;
  max_players?: number; streak_bonus?: boolean;
  created_at?: string; ended_at?: string | null;
}
interface ClassRef { id: string; owner_id: string }
interface ProfileRef { role: string; suspended: boolean | null }

/**
 * Sahkan pengguna ialah pendidik kelas (pemilik atau ahli) atau admin.
 * Corak sama dengan requireClassOwner/requireClassMember dalam
 * src/lib/supabase-route.ts, tambah semakan peranan admin.
 */
export async function requireLiveHost(
  req: NextRequest | Request | null,
  classId: string,
): Promise<LiveHostAuth> {
  const auth = await requireUser(req);
  if (auth.response || !auth.user) return { user: null as unknown as User, supa: auth.supa, response: auth.response || null };
  const userId = auth.user.id;

  const { data: klass } = (await auth.supa
    .from('qm_classes')
    .select('id, owner_id')
    .eq('id', classId)
    .maybeSingle()) as { data: ClassRef | null };

  if (klass && klass.owner_id === userId) {
    return { user: auth.user, supa: auth.supa, response: null };
  }

  if (klass) {
    // PENTING: pendidik kelas berada dalam qm_class_educators dengan lajur
    // educator_id. qm_class_members ialah jadual PESERTA. Menyemak
    // qm_class_members di sini akan memberi setiap pelajar hak mengawal
    // kuiz langsung. Jemputan yang belum diterima juga tidak memberi hak.
    const { data: educator } = await auth.supa
      .from('qm_class_educators')
      .select('educator_id, accepted_at')
      .eq('class_id', classId)
      .eq('educator_id', userId)
      .not('accepted_at', 'is', null)
      .maybeSingle();
    if (educator) return { user: auth.user, supa: auth.supa, response: null };
  }

  const { data: profile } = await auth.supa
    .from('qm_profiles')
    .select('role, suspended')
    .eq('id', userId)
    .maybeSingle();
  const me = profile as ProfileRef | null;
  if (me && !me.suspended && ADMIN_ROLES.includes(me.role)) {
    return { user: auth.user, supa: auth.supa, response: null };
  }

  return {
    user: null as unknown as User,
    supa: auth.supa,
    response: NextResponse.json({ error: 'You are not an educator of this class.' }, { status: 403 }),
  };
}

/** Semak peranan admin dalam qm_profiles. Dibetulkan sebelum ini: JANGAN
 *  sekali-kali semak qm_class_members; itu jadual PESERTA dan menyemaknya
 *  memberi setiap pelajar hak mengawal sesi kuiz.
 */
export async function profilAktifKuiz(supa: SupaClient, userId: string) {
  const { data: profile } = await supa
    .from('qm_profiles')
    .select('role, suspended')
    .eq('id', userId)
    .maybeSingle();
  const me = profile as ProfileRef | null;
  return me && !me.suspended ? { admin: ADMIN_ROLES.includes(me.role) } : null;
}

export async function isLiveAdmin(supa: SupaClient, userId: string): Promise<boolean> {
  return (await profilAktifKuiz(supa, userId))?.admin === true;
}

/* ============================================================
 * Nama dan keahlian peserta (temuan R1 V2-007-sec)
 * ============================================================
 * Dikongsi oleh laluan peserta whoami dan join
 * (src/app/api/live/play/[code]/...). Sebelum ini logik yang sama dibawa
 * berasingan dalam kedua-dua laluan dan boleh bercapah apabila satu
 * dibetulkan tanpa yang satu lagi.
 */

/** Potong nama kepada 24 aksara, mengikut had nickname qm_live_players. */
export function potongNama(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const bersih = v.trim();
  if (bersih.length === 0) return null;
  return bersih.slice(0, 24);
}

/**
 * Nama berdaftar pengguna: display_name, jika tiada bahagian emel sebelum @.
 *
 * qm_profiles TIADA lajur email (migrasi 0009b menyatakan ia dengan jelas),
 * jadi memilih email daripada jadual itu membuatkan seluruh pertanyaan gagal
 * pada PostgREST. Email sebaliknya dihantar oleh pemanggil daripada token
 * (auth.getUser), yang sudah disahkan di pelayan.
 */
export async function namaBerdaftar(
  supa: SupaClient,
  userId: string,
  emel: string | null | undefined = null,
): Promise<string | null> {
  return potongNama(await namaPenuhBerdaftar(supa, userId, emel));
}

export async function namaPenuhBerdaftar(
  supa: SupaClient,
  userId: string,
  emel?: string | null,
): Promise<string | null> {
  const { data: profil } = await supa
    .from('qm_profiles')
    .select('display_name')
    .eq('id', userId)
    .limit(1)
    .maybeSingle();
  const emelSahih = typeof emel === 'string' && emel.includes('@') ? emel : '';
  const nama = profil?.display_name?.trim() || emelSahih.split('@')[0];
  return nama.slice(0, 120) || null;
}

export interface KeahlianKelas {
  member: { user_id: string } | null;
  educator: { educator_id: string } | null;
  owner: { id: string } | null;
}

/**
 * Semak kedudukan pengguna dalam satu kelas (service role): ahli
 * (qm_class_members), educator diterima (qm_class_educators dengan
 * accepted_at), atau pemilik kelas (qm_classes.owner_id). Ketiga-tiga
 * pertanyaan dijalankan tanpa jalan pintas supaya masa respons whoami
 * seragam untuk semua pemanggil (temuan R2 V2-007-sec).
 */
export async function ahliKelas(
  supa: SupaClient,
  classId: string,
  userId: string,
): Promise<KeahlianKelas> {
  const { data: member } = await supa
    .from('qm_class_members')
    .select('user_id')
    .eq('class_id', classId)
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle();
  const { data: educator } = await supa
    .from('qm_class_educators')
    .select('educator_id')
    .eq('class_id', classId)
    .eq('educator_id', userId)
    .not('accepted_at', 'is', null)
    .limit(1)
    .maybeSingle();
  const { data: owner } = await supa
    .from('qm_classes')
    .select('id')
    .eq('id', classId)
    .eq('owner_id', userId)
    .limit(1)
    .maybeSingle();
  return {
    member: (member as { user_id: string } | null) ?? null,
    educator: (educator as { educator_id: string } | null) ?? null,
    owner: (owner as { id: string } | null) ?? null,
  };
}

/* ============================================================
 * Keputusan masuk peserta (V2-012)
 * ============================================================ */

/** Hasil keputusanMasuk: aliran yang mesti diambil skrin masuk peserta. */
export type KeputusanMasuk = 'tetamu' | 'ahli' | 'perlu_log_masuk' | 'bukan_ahli';

export interface SyaratMasuk {
  /** Sesi ini milik kuiz yang ada kelas (class_id tidak null). */
  adaKelas: boolean;
  /** Pemanggil log masuk dengan Bearer yang sah. */
  logMasuk: boolean;
  /** Pemanggil berkeahlian: ahli kelas, pendidik diterima atau pemilik. */
  ahli: boolean;
}

/**
 * Satu tempat memutuskan aliran masuk sesi, supaya laluan join
 * (src/app/api/live/play/[code]/join) dan halaman main
 * (src/app/live/[code]) tidak bercapah:
 *
 *   tetamu          kuiz tanpa kelas: kekal terbuka kepada sesiapa;
 *   ahli            kuiz kelas dan pemanggil berkeahlian: nama berdaftar,
 *                   user_id ditetapkan, markah masuk kedudukan kelas;
 *   perlu_log_masuk kuiz kelas tetapi pemanggil tidak log masuk;
 *   bukan_ahli      kuiz kelas, pemanggil log masuk tetapi bukan ahli.
 */
export function keputusanMasuk(syarat: SyaratMasuk): KeputusanMasuk {
  if (!syarat.adaKelas) return 'tetamu';
  if (!syarat.logMasuk) return 'perlu_log_masuk';
  return syarat.ahli ? 'ahli' : 'bukan_ahli';
}

/** Muat kuiz dan sahkan pemanggil ialah hos kuiz itu (Fasa 2, class_id nullable):
 *  1. pemilik kuiz sentiasa dibenarkan (jalan utama untuk kuiz peribadi);
 *  2. jika class_id tidak null, pendidik kelas itu (qm_class_educators,
 *     educator_id + accepted_at tidak null) dibenarkan;
 *  3. jika tidak, admin;
 *  4. jika tidak, tolak 403. */
export async function requireQuizHost(
  req: NextRequest | Request | null,
  quizId: string,
): Promise<LiveHostAuth & { quiz: LiveQuizRow | null }> {
  const auth = await requireUser(req);
  if (auth.response || !auth.user) {
    return { user: null as unknown as User, supa: auth.supa, quiz: null, response: auth.response || null };
  }
  const userId = auth.user.id;

  const { data: quiz } = (await auth.supa
    .from('qm_live_quizzes')
    .select('id, class_id, owner_id, title, description, created_at, streak_bonus, topic_code, collect_phone')
    .eq('id', quizId)
    .maybeSingle()) as { data: LiveQuizRow | null };
  if (!quiz) {
    return {
      user: null as unknown as User,
      supa: auth.supa,
      quiz: null,
      response: NextResponse.json({ error: 'Quiz not found.' }, { status: 404 }),
    };
  }

  // 1. Pemilik kuiz, dibenarkan tanpa syarat (kuiz peribadi dan berkongsi).
  if (quiz.owner_id === userId) {
    return { user: auth.user, supa: auth.supa, quiz, response: null };
  }

  // 2. Pendidik kelas, hanya apabila kuiz berkongsi dengan sesuatu kelas.
  if (quiz.class_id) {
    const { data: educator } = await auth.supa
      .from('qm_class_educators')
      .select('educator_id, accepted_at')
      .eq('class_id', quiz.class_id)
      .eq('educator_id', userId)
      .not('accepted_at', 'is', null)
      .maybeSingle();
    if (educator) return { user: auth.user, supa: auth.supa, quiz, response: null };
  }

  // 3. Admin.
  if (await isLiveAdmin(auth.supa, userId)) {
    return { user: auth.user, supa: auth.supa, quiz, response: null };
  }

  // 4. Tolak.
  return {
    user: null as unknown as User,
    supa: auth.supa,
    quiz: null,
    response: NextResponse.json({ error: 'You are not an educator of this class.' }, { status: 403 }),
  };
}

/** Semak hak kelas semasa bagi perubahan kod topik, termasuk pengosongan kod. */
export async function canEditQuizTopic(supa: SupaClient, classId: string): Promise<boolean> {
  const { data, error } = await supa.rpc('qm_lti_boleh_sunting_kod_topik', { p_kelas: classId });
  return !error && data === true;
}

/** Muat soalan dan sahkan pemanggil pendidik kelas kuiz induknya. */
export async function requireQuestionHost(
  req: NextRequest | Request | null,
  questionId: string,
): Promise<LiveHostAuth & { question: LiveQuestionRow | null }> {
  const auth = await requireUser(req);
  if (auth.response) {
    return { user: null as unknown as User, supa: auth.supa, question: null, response: auth.response };
  }

  const { data: question } = (await auth.supa
    .from('qm_live_questions')
    .select('id, quiz_id, order_idx, prompt, options, correct_key, points, time_limit_sec, use_countdown, double_points, qtype, data, hint')
    .eq('id', questionId)
    .maybeSingle()) as { data: LiveQuestionRow | null };
  if (!question) {
    return {
      user: null as unknown as User,
      supa: auth.supa,
      question: null,
      response: NextResponse.json({ error: 'Question not found.' }, { status: 404 }),
    };
  }

  const host = await requireQuizHost(req, question.quiz_id);
  if (host.response) return { ...host, question: null };
  return { ...host, question };
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // tiada 0, O, 1, I

/**
 * Jana kod sesi 6 aksara huruf besar tanpa 0, O, 1, I. Cuba semula jika kod
 * bertindih dengan sesi yang belum tamat (status != 'ended').
 */
export async function generateSessionCode(supa: SupaClient): Promise<string | null> {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    const { data } = await supa
      .from('qm_live_sessions')
      .select('id')
      .eq('code', code)
      .neq('status', 'ended')
      .maybeSingle();
    if (!data) return code;
  }
  return null;
}

/** Sahkan struktur pilihan soalan: array [{"key":"A","text":"..."}], 2-6 item. */
export function validateOptions(options: unknown): { ok: boolean; error?: string; keys?: string[] } {
  if (!Array.isArray(options) || options.length < 2 || options.length > 6) {
    return { ok: false, error: 'A question must have between 2 and 6 options.' };
  }
  const keys: string[] = [];
  for (const opt of options) {
    if (!opt || typeof opt !== 'object') return { ok: false, error: 'Invalid option.' };
    const o = opt as { key?: unknown; text?: unknown };
    if (typeof o.key !== 'string' || !o.key.trim() || typeof o.text !== 'string' || !o.text.trim()) {
      return { ok: false, error: 'Every option needs both key and text.' };
    }
    keys.push(o.key);
  }
  if (new Set(keys).size !== keys.length) {
    return { ok: false, error: 'Option keys must be unique.' };
  }
  return { ok: true, keys };
}

export type ParsedAikenQuestion = {
  prompt: string;
  options: { key: string; text: string }[];
  correct_key: string;
};

/**
 * Pecah kandungan Aiken ikut baris kosong. Baris pertama ialah soalan (boleh
 * berbilang baris sehingga jumpa baris pilihan pertama). Pilihan bermula
 * dengan huruf diikuti `.` atau `)`. `ANSWER:` menentukan kunci betul.
 * Blok rosak dilangkau (dikira dalam skipped), import tidak gagalkan.
 */
export function parseAiken(content: string): { questions: ParsedAikenQuestion[]; skipped: number } {
  const questions: ParsedAikenQuestion[] = [];
  let skipped = 0;

  const blocks = content
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3) { skipped++; continue; }

    const optionRe = /^([A-Za-z])[.)]\s+(.+)$/;
    const answerRe = /^ANSWER:\s*([A-Za-z])\s*$/i;

    const optionLines: { key: string; text: string }[] = [];
    const promptLines: string[] = [];
    let correctKey: string | null = null;
    let hasJunkAfterOptions = false;

    for (const line of lines) {
      const ans = answerRe.exec(line);
      if (ans) { correctKey = ans[1].toUpperCase(); continue; }
      const opt = optionRe.exec(line);
      if (opt) {
        optionLines.push({ key: opt[1].toUpperCase(), text: opt[2].trim() });
        continue;
      }
      if (optionLines.length === 0) promptLines.push(line);
      // sebarang baris lain selepas pilihan bermula => blok rosak
      else { hasJunkAfterOptions = true; break; }
    }

    if (hasJunkAfterOptions) { skipped++; continue; }
    const prompt = promptLines.join(' ').trim();
    if (!prompt || optionLines.length < 2 || optionLines.length > 6 || !correctKey) {
      skipped++;
      continue;
    }
    if (!optionLines.some((o) => o.key === correctKey)) { skipped++; continue; }

    questions.push({ prompt, options: optionLines, correct_key: correctKey });
  }

  return { questions, skipped };
}

/* ============================================================
 * Import CSV (templat muat turun -> isi -> muat naik)
 * ============================================================
 * Pendidik memuat turun templat, mengisinya dalam Excel atau Sheets, dan
 * memuat naik semula. Semua baris disahkan dahulu: jika satu baris rosak,
 * TIADA soalan dimasukkan dan senarai ralat dipulangkan. Ini menjadikan
 * muat naik boleh diulang tanpa meninggalkan separuh kuiz dalam pangkalan
 * data.
 */

/** Had muat naik: cukup besar untuk kelas sebenar, kecil untuk nginx (1 MB). */
export const QUIZ_CSV_MAX_QUESTIONS = 100;
export const QUIZ_CSV_MAX_BYTES = 500_000;

export const QUIZ_CSV_HEADER =
  'question,option_a,option_b,option_c,option_d,correct,points,seconds,countdown,double_points';

/** Templat yang dimuat turun pendidik. CRLF supaya Excel gembira. */
export const QUIZ_CSV_TEMPLATE = [
  QUIZ_CSV_HEADER,
  '"What is the capital of Malaysia?",Johor Bahru,Kuala Lumpur,Ipoh,Melaka,B,1000,20,yes,no',
  '"Which planet is closest to the Sun?",Venus,Mars,Mercury,Jupiter,C,1000,20,yes,yes',
  '"2 + 2 x 3 = ?",8,10,12,6,A,1000,15,no,no',
  '',
].join('\r\n');

export interface QuizCsvError {
  /** Nombor baris seperti dilihat dalam Excel (baris 1 = pengepala). 0 = fail. */
  row: number;
  message: string;
}
export interface ParsedCsvQuestion {
  prompt: string;
  options: { key: string; text: string }[];
  correct_key: string;
  points: number;
  time_limit_sec: number;
  /** false bermakna tiada kira detik; time_limit_sec jadi rentak sahaja. */
  use_countdown: boolean;
  /** true mendarabkan mata asas dengan dua. */
  double_points: boolean;
}

/**
 * Pecah teks CSV mengikut RFC 4180: petikan berganda, koma dan baris baharu
 * di dalam medan berpetik, "" sebagai petikan literal. Baris kosong DIKEKALKAN
 * supaya nombor baris yang dilaporkan sepadan dengan yang dilihat pendidik
 * dalam Excel.
 */
export function parseCsvRows(text: string, delimiter = ','): string[][] {
  const s = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === delimiter) { row.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += ch;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

/** Excel dalam sesetengah tetapan wilayah menulis ';' bukan ','. */
export function detectCsvDelimiter(text: string): string {
  const first = text.replace(/^﻿/, '').split(/\r?\n/)[0] || '';
  let best = ',';
  let bestCount = (first.match(/,/g) || []).length;
  for (const d of [';', '\t']) {
    const n = first.split(d).length - 1;
    if (n > bestCount) { best = d; bestCount = n; }
  }
  return best;
}

const OPTION_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];

/** Normalkan nama lajur: huruf kecil, buang ruang dan tanda sempang. */
function normHeader(h: string): string {
  const k = h.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (k === 'prompt' || k === 'soalan' || k === 'questions') return 'question';
  if (k === 'answer' || k === 'key' || k === 'correct_answer' || k === 'correct_key' || k === 'jawapan') return 'correct';
  if (k === 'point' || k === 'mata' || k === 'score') return 'points';
  if (k === 'time' || k === 'time_limit' || k === 'time_limit_sec' || k === 'masa' || k === 'saat') return 'seconds';
  if (k === 'timer' || k === 'countdown_timer' || k === 'use_countdown' || k === 'kira_detik') return 'countdown';
  if (k === 'double' || k === 'x2' || k === 'mata_berganda') return 'double_points';
  const single = /^([a-f])$/.exec(k);
  if (single) return 'option_' + single[1];
  const opt = /^(?:option|pilihan|answer)_([a-f])$/.exec(k);
  if (opt) return 'option_' + opt[1];
  return k;
}

function parseWholeNumber(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  if (!/^-?\d+$/.test(t)) return NaN;
  return parseInt(t, 10);
}

/**
 * Tukar teks CSV kepada senarai soalan. Semua atau tiada: jika `errors`
 * tidak kosong, pemanggil MESTI tidak memasukkan apa-apa.
 */
export function parseQuizCsv(text: string): { questions: ParsedCsvQuestion[]; errors: QuizCsvError[] } {
  const errors: QuizCsvError[] = [];
  const questions: ParsedCsvQuestion[] = [];

  const rows = parseCsvRows(text, detectCsvDelimiter(text));
  const firstIdx = rows.findIndex((r) => r.some((c) => c.trim() !== ''));
  if (firstIdx === -1) {
    return { questions, errors: [{ row: 0, message: 'The file is empty.' }] };
  }

  const header = rows[firstIdx].map(normHeader);
  const col = (name: string) => header.indexOf(name);
  const iQuestion = col('question');
  const iCorrect = col('correct');
  const iPoints = col('points');
  const iSeconds = col('seconds');
  const iCountdown = col('countdown');
  const iDouble = col('double_points');
  const optionCols = OPTION_LETTERS.map((l) => col('option_' + l));

  if (iQuestion === -1) {
    errors.push({ row: firstIdx + 1, message: 'The header row has no "question" column. Start from the downloaded template.' });
  }
  if (optionCols[0] === -1 || optionCols[1] === -1) {
    errors.push({ row: firstIdx + 1, message: 'The header row needs at least "option_a" and "option_b" columns.' });
  }
  if (iCorrect === -1) {
    errors.push({ row: firstIdx + 1, message: 'The header row has no "correct" column.' });
  }
  if (errors.length > 0) return { questions: [], errors };

  const cell = (r: string[], i: number) => (i >= 0 && i < r.length ? String(r[i] ?? '').trim() : '');

  for (let r = firstIdx + 1; r < rows.length; r++) {
    const raw = rows[r];
    if (!raw.some((c) => c.trim() !== '')) continue; // baris kosong dilangkau
    const rowNo = r + 1;

    const prompt = cell(raw, iQuestion);
    if (!prompt) {
      errors.push({ row: rowNo, message: 'the question text is empty.' });
      continue;
    }

    // Pilihan mesti diisi berturutan bermula A. Lompang di tengah adalah
    // ralat: kunci jawapan menjadi mengelirukan kepada pemain.
    const texts = optionCols.map((i) => cell(raw, i));
    let filled = 0;
    let gap = false;
    let gapReported = false;
    for (let k = 0; k < texts.length; k++) {
      if (texts[k]) {
        if (gap) {
          errors.push({
            row: rowNo,
            message: `option_${OPTION_LETTERS[k]} has text but an earlier option is empty. Fill the options in order, starting at option_a.`,
          });
          gapReported = true;
          break;
        }
        filled++;
      } else {
        gap = true;
      }
    }
    if (gapReported) continue;
    if (filled < 2) {
      errors.push({ row: rowNo, message: 'at least two options must be filled in.' });
      continue;
    }
    const options = texts.slice(0, filled).map((t, k) => ({ key: OPTION_LETTERS[k].toUpperCase(), text: t }));

    const correctRaw = cell(raw, iCorrect);
    if (!correctRaw) {
      errors.push({ row: rowNo, message: 'the "correct" column is empty.' });
      continue;
    }
    const correctKey = correctRaw.trim().toUpperCase().replace(/[.)\s]+$/, '');
    if (!/^[A-F]$/.test(correctKey)) {
      errors.push({
        row: rowNo,
        message: `"correct" must be a single letter from A to F, but it reads "${correctRaw}".`,
      });
      continue;
    }
    if (!options.some((o) => o.key === correctKey)) {
      errors.push({
        row: rowNo,
        message: `"correct" is ${correctKey}, but option_${correctKey.toLowerCase()} is empty.`,
      });
      continue;
    }

    let points = 1000;
    const pRaw = iPoints === -1 ? '' : cell(raw, iPoints);
    if (pRaw) {
      const n = parseWholeNumber(pRaw);
      if (n === null || Number.isNaN(n) || n < 1 || n > 10000) {
        errors.push({ row: rowNo, message: `"points" must be a whole number between 1 and 10000, but it reads "${pRaw}".` });
        continue;
      }
      points = n;
    }

    let timeLimitSec = 20;
    const sRaw = iSeconds === -1 ? '' : cell(raw, iSeconds);
    if (sRaw) {
      const n = parseWholeNumber(sRaw);
      if (n === null || Number.isNaN(n) || n < 5 || n > 300) {
        errors.push({ row: rowNo, message: `"seconds" must be a whole number between 5 and 300, but it reads "${sRaw}".` });
        continue;
      }
      timeLimitSec = n;
    }

    // Kira detik hidup secara lalai. Bila dimatikan, lajur seconds menjadi
    // rentak rujukan untuk mata kelajuan, bukan had masa.
    let useCountdown = true;
    const cRaw = iCountdown === -1 ? '' : cell(raw, iCountdown);
    if (cRaw) {
      const v = cRaw.trim().toLowerCase();
      if (['yes', 'y', 'true', '1', 'on', 'ya'].includes(v)) useCountdown = true;
      else if (['no', 'n', 'false', '0', 'off', 'tidak'].includes(v)) useCountdown = false;
      else {
        errors.push({ row: rowNo, message: `"countdown" must be yes or no, but it reads "${cRaw}".` });
        continue;
      }
    }

    let doublePoints = false;
    const dRaw = iDouble === -1 ? '' : cell(raw, iDouble);
    if (dRaw) {
      const v = dRaw.trim().toLowerCase();
      if (['yes', 'y', 'true', '1', 'on', 'ya'].includes(v)) doublePoints = true;
      else if (['no', 'n', 'false', '0', 'off', 'tidak'].includes(v)) doublePoints = false;
      else {
        errors.push({ row: rowNo, message: `"double_points" must be yes or no, but it reads "${dRaw}".` });
        continue;
      }
    }

    questions.push({
      prompt,
      options,
      correct_key: correctKey,
      points,
      time_limit_sec: timeLimitSec,
      use_countdown: useCountdown,
      double_points: doublePoints,
    });
  }

  if (errors.length === 0 && questions.length === 0) {
    errors.push({ row: 0, message: 'The file has a header row but no questions under it.' });
  }
  if (questions.length > QUIZ_CSV_MAX_QUESTIONS) {
    errors.push({
      row: 0,
      message: `The file holds ${questions.length} questions. The limit is ${QUIZ_CSV_MAX_QUESTIONS} per upload. Split it into smaller files.`,
    });
  }
  return { questions: errors.length ? [] : questions, errors };
}

/** Butiran peserta hanya boleh diakses oleh pemilik kuiz atau admin aktif. */
export async function requireQuizParticipantOwner(req: NextRequest, quizId: string) {
  if (!bearerFromReq(req)) {
    return { response: NextResponse.json({ error: 'Not authed' }, { status: 401 }) } as const;
  }
  const auth = await requireUser(req);
  if (auth.response || !auth.user) {
    return { response: auth.response ?? NextResponse.json({ error: 'Not authed' }, { status: 401 }) } as const;
  }
  const me = await profilAktifKuiz(auth.supa, auth.user.id);
  if (!me) {
    return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } as const;
  }
  const svc = getServiceSupabase();
  const { data: quiz } = await svc.from('qm_live_quizzes')
    .select('owner_id').eq('id', quizId).maybeSingle();
  if (!quiz) {
    return { response: NextResponse.json({ error: 'Quiz not found.' }, { status: 404 }) } as const;
  }
  const { admin } = me;
  if (quiz.owner_id !== auth.user.id && !admin) {
    return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } as const;
  }
  return { response: null, user: auth.user, supa: auth.supa, svc, admin } as const;
}
