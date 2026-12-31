/**
 * Ujian sendiri: alat MCP memulangkan SEMUA rekod (tiada had bilangan).
 *
 * Jalankan:  npx tsx scripts/selftest-mcp-tanpa-had.ts
 *
 * PostgREST produksi memotong setiap balasan pada 1000 baris TANPA ralat.
 * Ujian ini memalsukan PostgREST pada peringkat fetch dengan had yang sama,
 * kemudian menjalankan alat MCP dan laluan API yang SEBENAR di atasnya.
 */
export {};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.ujian";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.MCP_PUBLIC_URL = "https://app.ujian";

type Baris = Record<string, any>;
const HAD_PELAYAN = 1000;
const db: Record<string, Baris[]> = {};
let permintaanDb = 0;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) pass++;
  else fail++;
  console.log((cond ? "PASS " : "FAIL ") + name + (cond ? "" : " :: " + JSON.stringify(extra)));
}

const uuid = (jenis: number, n: number) =>
  `${String(jenis).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const masa = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString();
const deret = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

function postgrest(url: URL, init?: RequestInit): Response {
  permintaanDb++;
  const jadual = url.pathname.split("/").pop()!;
  let baris = [...(db[jadual] ?? [])];
  let susun: string[] = [];
  let mula = 0;
  let had = Infinity;
  url.searchParams.forEach((v, k) => {
    if (k === "select") return;
    if (k === "order") { susun = v.split(","); return; }
    if (k === "offset") { mula = Number(v); return; }
    if (k === "limit") { had = Number(v); return; }
    if (v.startsWith("eq.")) baris = baris.filter((b) => String(b[k]) === v.slice(3));
    else if (v.startsWith("in.(")) {
      const set = new Set(v.slice(4, -1).split(",").map((x) => x.replace(/"/g, "")));
      baris = baris.filter((b) => set.has(String(b[k])));
    } else if (v.startsWith("neq.")) baris = baris.filter((b) => String(b[k]) !== v.slice(4));
    else if (v === "is.null") baris = baris.filter((b) => b[k] == null);
    else if (v === "not.is.null") baris = baris.filter((b) => b[k] != null);
    else if (v.startsWith("ilike.")) {
      const cari = v.slice(6).replace(/%/g, "").toLowerCase();
      baris = baris.filter((b) => String(b[k]).toLowerCase().includes(cari));
    } else throw new Error(`penapis tidak disokong ${k}=${v}`);
  });
  // Tanpa susunan unik, Postgres bebas memulangkan baris seri dalam susunan
  // berbeza antara halaman. Kocok ikut nombor permintaan untuk mendedahkannya.
  if (permintaanDb % 2 === 0) baris.reverse();
  baris.sort((a, b) => {
    for (const s of susun) {
      const [kol, arah] = s.split(".");
      if (a[kol] === b[kol]) continue;
      return (a[kol] < b[kol] ? -1 : 1) * (arah === "desc" ? -1 : 1);
    }
    return 0;
  });
  const jumlah = baris.length;
  baris = baris.slice(mula, mula + Math.min(had, HAD_PELAYAN));
  const tunggal = new Headers(init?.headers).get("accept")?.includes("pgrst.object");
  return new Response(init?.method === "HEAD" ? null : JSON.stringify(tunggal ? baris[0] ?? null : baris), {
    status: 200,
    headers: { "content-type": "application/json", "content-range": `0-0/${jumlah}` },
  });
}

async function main() {
  const { NextRequest } = await import("next/server");
  const { createClient } = await import("@supabase/supabase-js");
  const { TOOLS } = await import("../src/lib/mcp/tools");
  const laluan: Array<[RegExp, string[], any]> = [
    [/^\/api\/live\/quizzes$/, [], await import("../src/app/api/live/quizzes/route")],
    [/^\/api\/live\/sessions$/, [], await import("../src/app/api/live/sessions/route")],
    [/^\/api\/live\/sessions\/([^/]+)\/results$/, ["sessionId"], await import("../src/app/api/live/sessions/[sessionId]/results/route")],
    [/^\/api\/live\/sessions\/([^/]+)$/, ["sessionId"], await import("../src/app/api/live/sessions/[sessionId]/route")],
    [/^\/api\/live\/play\/([^/]+)\/leaderboard$/, ["code"], await import("../src/app/api/live/play/[code]/leaderboard/route")],
    [/^\/api\/classes\/([^/]+)\/scores$/, ["id"], await import("../src/app/api/classes/[id]/scores/route")],
    [/^\/api\/classes\/([^/]+)\/hunts\/([^/]+)\/results$/, ["id", "huntId"], await import("../src/app/api/classes/[id]/hunts/[huntId]/results/route")],
    [/^\/api\/classes\/([^/]+)\/certificates\/email\/status$/, ["id"], await import("../src/app/api/classes/[id]/certificates/email/status/route")],
    [/^\/api\/analytics\/activity-stats$/, [], await import("../src/app/api/analytics/activity-stats/route")],
  ];

  const SAYA = uuid(1, 1);
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input.url ?? String(input));
    if (url.host === "db.ujian") {
      if (url.pathname.startsWith("/auth/")) return Response.json({ id: SAYA, email: "a@b.c", aud: "authenticated" });
      return postgrest(url, init);
    }
    for (const [pola, nama, modul] of laluan) {
      const m = pola.exec(url.pathname);
      if (!m) continue;
      const params = Object.fromEntries(nama.map((n, i) => [n, m[i + 1]]));
      return modul.GET(new NextRequest(url, { headers: init?.headers as any }), { params });
    }
    throw new Error("laluan tidak dijangka " + url.pathname);
  }) as typeof fetch;

  const sesi: any = {
    userId: SAYA, email: "a@b.c", role: "educator", scope: "read write", accessToken: "tok",
    db: createClient("https://db.ujian", "anon", { auth: { persistSession: false, autoRefreshToken: false } }),
  };
  const guna = (nama: string, args: Baris = {}) => TOOLS.find((t) => t.name === nama)!.handler(args, sesi);
  const unik = (x: Baris[], k = "id") => new Set(x.map((b) => b[k])).size;

  const KELAS = uuid(2, 1);
  const HUNT = uuid(3, 1);
  db.qm_profiles = [{ id: SAYA, role: "educator", suspended: false, display_name: "Saya" }];
  db.qm_classes = deret(130, (i) => ({ id: uuid(2, i + 1), name: `Kelas ${i}`, owner_id: SAYA, is_archived: false, created_at: masa(0) }));
  db.qm_class_educators = [{ class_id: KELAS, educator_id: SAYA, accepted_at: masa(0) }];
  db.qm_class_members = deret(1500, (i) => ({ class_id: KELAS, user_id: uuid(4, i), joined_at: masa(0) }));
  db.qm_class_individual_scores = deret(1500, (i) => ({ class_id: KELAS, user_id: uuid(4, i), display_name: `P${i}`, total_score: i }));
  db.qm_hunts = deret(130, (i) => ({ id: uuid(3, i + 1), class_id: KELAS, title: `Kelas aktiviti ${i}`, status: "open", created_at: masa(0) }));
  db.qm_challenges = deret(120, (i) => ({ id: uuid(5, i), hunt_id: HUNT, title: `C${i}`, points: 1, order_idx: 0 }));
  db.qm_submissions = deret(2400, (i) => ({ id: uuid(6, i), challenge_id: uuid(5, i % 60), user_id: uuid(4, i % 1500), status: "approved", created_at: masa(0) }));
  db.qm_learning_boards = [{ id: uuid(7, 1), class_id: KELAS, title: "Papan", created_at: masa(0) }];
  db.qm_learning_columns = [{ id: uuid(8, 1), board_id: uuid(7, 1), title: "L", position: 0 }];
  db.qm_learning_cards = deret(1100, (i) => ({ id: uuid(9, i), board_id: uuid(7, 1), column_id: uuid(8, 1), position: 0, created_at: masa(0) }));
  db.qm_teams = deret(120, (i) => ({ id: uuid(10, i), class_id: KELAS, hunt_id: null, name: `T${i}`, created_at: masa(0) }));
  db.qm_team_members = deret(1200, (i) => ({ team_id: uuid(10, i % 120), user_id: uuid(4, i), role: "member" }));
  // 1300 kuiz: yang lama (kelas KELAS) tersorok di bawah 200 dan 1000 terbaru.
  db.qm_live_quizzes = deret(1300, (i) => ({
    id: uuid(11, i), owner_id: SAYA, class_id: i < 5 ? KELAS : null, title: i < 5 ? `DEI3033 ${i}` : `Kuiz ${i}`,
    description: null, created_at: masa(i), class: i < 5 ? { name: "Kelas 0" } : null,
  }));
  db.qm_live_questions = deret(1300 * 3, (i) => ({ id: uuid(12, i), quiz_id: uuid(11, i % 1300), order_idx: 0, prompt: "?", options: [], correct_key: "A", qtype: "multiple" }));
  const SESI = uuid(13, 0);
  db.qm_live_sessions = deret(150, (i) => ({ id: uuid(13, i), quiz_id: uuid(11, 0), host_id: SAYA, code: `K${i}`, status: "ended", created_at: masa(0), game_mode: "classic" }));
  db.qm_live_players = deret(150 * 20, (i) => ({ id: uuid(14, i), session_id: uuid(13, i % 150), nickname: `N${i}`, user_id: null, score: 5, total_ms: 1, joined_at: masa(0), streak: 0 }));
  db.qm_live_answers = deret(150 * 20 * 3, (i) => ({ id: uuid(15, i), session_id: uuid(13, i % 150), player_id: uuid(14, i % 3000), question_id: uuid(12, 0), choice_key: "A", is_correct: true, ms_taken: 1, attempt: 1 }));
  db.qm_certificates = deret(1200, (i) => ({ id: uuid(16, i), class_id: KELAS, code: `S${i}`, name_snapshot: `P${i}`, issued_at: masa(0), emailed_at: null, revoked_at: null }));
  db.qm_certificate_email_queue = deret(1200, (i) => ({ id: uuid(17, i), certificate_id: uuid(16, i), status: "sent", attempts: 1, created_at: masa(0) }));
  db.qm_student_score_adjustments = deret(1100, (i) => ({ id: uuid(18, i), class_id: KELAS, user_id: uuid(4, i), delta: 1, created_at: masa(0) }));

  // Senarai yang memulangkan tatasusunan.
  for (const [nama, args, jumlah, kunci] of [
    ["list_classes", {}, 130, "id"],
    ["list_hunts", { class_id: KELAS }, 130, "id"],
    ["list_challenges", { hunt_id: HUNT }, 120, "id"],
    ["list_members", { class_id: KELAS }, 1500, "user_id"],
    ["list_submissions", {}, 2400, "id"],
    ["list_score_adjustments", { kind: "student", class_id: KELAS }, 1100, "id"],
  ] as Array<[string, Baris, number, string]>) {
    const r = await guna(nama, args);
    check(`${nama}: semua ${jumlah} rekod tanpa ulangan`, r.length === jumlah && unik(r, kunci) === jumlah, { n: r.length, unik: unik(r, kunci) });
  }
  const h1 = await guna("list_members", { class_id: KELAS, limit: 1200 });
  const h2 = await guna("list_members", { class_id: KELAS, limit: 1200, offset: 1200 });
  check("list_members: limit dan offset menyambung tanpa jurang", h1.length === 1200 && h2.length === 300 && unik([...h1, ...h2], "user_id") === 1500, [h1.length, h2.length]);

  const papan = await guna("get_board", { board_id: uuid(7, 1) });
  check("get_board: semua kad", papan.columns[0].cards.length === 1100, papan.columns[0].cards.length);
  const pasukan = await guna("list_teams", { class_id: KELAS });
  check("list_teams: semua kumpulan dan ahli", pasukan.teams.length === 120 && pasukan.teams.every((t: Baris) => t.member_count === 10), pasukan.teams.length);
  const cari = await guna("search", { query: "Kelas" });
  check("search: semua padanan", cari.results.length === 260, cari.results.length);
  const lapor = await guna("class_progress_report", { class_id: KELAS });
  check("class_progress_report: semua penghantaran dan cabaran kosong",
    lapor.submissions_total === 2400 && lapor.challenges_without_submissions.length === 60,
    [lapor.submissions_total, lapor.challenges_without_submissions.length]);
  const sijil = await guna("list_certificates", { class_id: KELAS });
  check("list_certificates: semua sijil", sijil.certificates.length === 1200, sijil.certificates.length);

  // Kuiz Live.
  const kuiz = await guna("list_live_quizzes");
  check("list_live_quizzes: semua kuiz dengan kiraan soalan betul",
    kuiz.quizzes.length === 1300 && kuiz.total === 1300 && kuiz.next_offset === null && kuiz.quizzes.every((q: Baris) => q.question_count === 3),
    [kuiz.quizzes.length, kuiz.total, kuiz.next_offset]);
  const kuizKelas = await guna("list_live_quizzes", { class_id: KELAS });
  check("list_live_quizzes: tapisan class_id menemui kuiz lama",
    kuizKelas.quizzes.length === 5 && kuizKelas.quizzes[0].class_name === "Kelas 0", kuizKelas.quizzes);
  const kuizTajuk = await guna("list_live_quizzes", { query: "dei3033", limit: 2, offset: 2 });
  check("list_live_quizzes: carian tajuk, limit, offset dan next_offset",
    kuizTajuk.quizzes.length === 2 && kuizTajuk.total === 5 && kuizTajuk.next_offset === 4, kuizTajuk);

  // Sesi, keputusan dan markah melalui laluan sebenar.
  const s1 = await guna("list_live_sessions");
  check("list_live_sessions: semua sesi, pemain dan penjawab dikira penuh",
    s1.data.length === 150 && s1.total === 150 && s1.truncated === false &&
      s1.data.every((x: Baris) => x.players === 20 && x.answered_players === 20),
    [s1.data.length, s1.total, s1.data[0]]);
  const s2 = await guna("list_live_sessions", { limit: 100, offset: 100 });
  check("list_live_sessions: offset memberi baki", s2.data.length === 50 && s2.truncated === false && s2.next_offset === null, [s2.data.length, s2.truncated]);
  const s3 = await guna("list_live_sessions", { limit: 100 });
  check("list_live_sessions: truncated dan next_offset bila limit diminta", s3.truncated === true && s3.next_offset === 100, s3.next_offset);

  db.qm_live_players.push(...deret(60, (i) => ({ id: uuid(19, i), session_id: SESI, nickname: `X${i}`, user_id: null, score: 1, total_ms: 1, joined_at: masa(0), streak: 0 })));
  db.qm_live_answers.push(...deret(60 * 20, (i) => ({ id: uuid(20, i), session_id: SESI, player_id: uuid(19, i % 60), question_id: uuid(12, 0), choice_key: "A", is_correct: true, ms_taken: 1, attempt: 1 })));
  const kep = await guna("get_live_session_results", { session_id: SESI });
  check("get_live_session_results: jawapan melebihi 1000 dikira penuh",
    kep.players.reduce((j: number, p: Baris) => j + p.answered, 0) === 60 + 1200, kep.summary);
  const lead = await guna("get_live_leaderboard", { session_id: SESI });
  check("get_live_leaderboard: semua pemain, bukan 20", lead.leaderboard.length === 80 && lead.leaderboard[79].rank === 80, lead.leaderboard.length);

  const mk = await guna("get_class_scores", { class_id: KELAS });
  check("get_class_scores: semua pelajar", mk.data.students.length === 1500 && mk.total === 1500 && mk.truncated === false && mk.data.students[0].total === 1499, [mk.data.students.length, mk.total]);
  const mk2 = await guna("get_class_scores", { class_id: KELAS, limit: 700, offset: 700 });
  check("get_class_scores: limit dan offset", mk2.data.students.length === 700 && mk2.truncated === true && mk2.next_offset === 1400 && mk2.data.students[0].rank === 701, mk2.next_offset);

  const hr = await guna("get_hunt_results", { class_id: KELAS, hunt_id: HUNT });
  check("get_hunt_results: semua ahli dan hantaran",
    hr.students.length === 1500 && hr.challenges.reduce((j: number, c: Baris) => j + c.approved, 0) === 2400,
    [hr.students.length, hr.challenges[0]]);
  const st = await guna("get_activity_stats", { class_id: KELAS });
  check("get_activity_stats: semua hantaran", st.quests.find((q: Baris) => q.id === HUNT).totalSubmissions === 2400, st.quests[0]);
  const em = await guna("get_certificate_email_status", { class_id: KELAS });
  check("get_certificate_email_status: semua sijil", em.certificates.length === 1200 && em.counts.sent === 1200, em.counts);

  console.log(`\nJumlah: ${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
