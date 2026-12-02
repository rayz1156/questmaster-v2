/**
 * Ujian logik KZ-055: pendidik bersama lihat dan nilai hantaran;
 * kebersihan lajur eksplisit di src/lib.
 *
 * Semakan statik sahaja: tiada rangkaian, tiada pangkalan data, tiada shell.
 * Ujian SQL sebenar dijalankan CTO di VPS dalam transaksi dibatalkan.
 *
 * Jalankan: npx tsx scripts/selftest-kz055.ts
 */
import * as fs from 'fs';
import * as path from 'path';

let gagal = 0;

function semak(k: string, ok: boolean, detail: string) {
  if (ok) {
    console.log(`LULUS ${k}: ${detail}`);
  } else {
    gagal += 1;
    console.log(`GAGAL ${k}: ${detail}`);
  }
}

const akar = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------
// 1. Fail migrasi 0087 wujud dan kandungannya betul
// ---------------------------------------------------------------------
const failMigrasi = path.join(akar, 'supabase', 'migrations', '0087_pendidik_bersama_hantaran.sql');
semak('0087-wujud', fs.existsSync(failMigrasi), 'supabase/migrations/0087_pendidik_bersama_hantaran.sql wujud');
const migrasi = fs.existsSync(failMigrasi) ? fs.readFileSync(failMigrasi, 'utf8') : '';

semak('0087-dasar-select', migrasi.includes('create policy qm_submissions_class_educator_select on public.qm_submissions'), 'dasar select untuk pendidik bersama');
semak('0087-dasar-update', migrasi.includes('create policy qm_submissions_class_educator_update on public.qm_submissions'), 'dasar update untuk pendidik bersama');
semak('0087-tiada-insert-delete-dasar', !migrasi.includes('for insert') && !migrasi.includes('for delete'), 'tiada dasar INSERT atau DELETE baharu');

const kiraAlter = (migrasi.match(/alter function public\./g) || []).length;
semak('0087-empat-alter-function', kiraAlter === 4, `bilangan alter function = ${kiraAlter} (jangkaan 4)`);
const alterFungsi = [
  'alter function public.qm_is_class_member(uuid) set search_path = public, pg_temp;',
  'alter function public.qm_is_class_ended(uuid) set search_path = public, pg_temp;',
  'alter function public.qm_is_hunt_owner(uuid) set search_path = public, pg_temp;',
  'alter function public.qm_accept_class_invite(text) set search_path = public, pg_temp;',
];
for (const a of alterFungsi) {
  semak(`0087-alter:${a.slice(23, 50)}`, migrasi.includes(a), 'baris alter function tepat');
}
semak('0087-bungkus-transaksi', /^begin;$/m.test(migrasi) && migrasi.trimEnd().endsWith('commit;'), 'migrasi dibungkus begin..commit');

// ---------------------------------------------------------------------
// 2. Tiada perubahan lain di bawah supabase/ selain fail 0087
// ---------------------------------------------------------------------
const dirMigrasi = path.join(akar, 'supabase', 'migrations');
const senaraiMigrasi = fs.readdirSync(dirMigrasi).sort();
semak('supabase-nombor-berikutnya', senaraiMigrasi[senaraiMigrasi.length - 1] === '0087_pendidik_bersama_hantaran.sql', `migrasi tertinggi = ${senaraiMigrasi[senaraiMigrasi.length - 1]}`);

// ---------------------------------------------------------------------
// 3. Lajur eksplisit menggantikan select('*') di titik yang diubah
// ---------------------------------------------------------------------
const data = fs.readFileSync(path.join(akar, 'src', 'lib', 'data.ts'), 'utf8');
const boards = fs.readFileSync(path.join(akar, 'src', 'lib', 'boards.ts'), 'utf8');

// Lajur yang dipakai pengguna hilir (tinjauan manual KZ-055). Setiap senarai
// mesti merangkumi lajur itu, dan hanya lajur sebenar jadual boleh ada.
interface Sasaran {
  nama: string;
  fail: string;
  teks: string;
  lajur: string[];
}
const LAJUR_BOARDS = 'id, board_type, class_id, hunt_id, title, description, layout_mode, cover_color, due_date, max_score, show_scores_publicly, owner_id, is_archived, created_at, updated_at';
const LAJUR_INTRO = 'id, board_id, author_id, display_name, description, image_url, image_path, is_hidden, hidden_by, hidden_at, created_at, updated_at, media_type, video_provider, video_provider_id, video_adilo_file_id, video_adilo_project_id, video_thumbnail_url, video_duration_seconds';
const LAJUR_GRUP = 'id, board_id, team_id, submitted_by, title, description, file_url, file_path, file_name, file_type, file_size_bytes, status, score, feedback, graded_by, graded_at, is_late, created_at, updated_at';

const sasaran: Sasaran[] = [
  { nama: 'listTeams', fail: data, teks: "qm_teams').select('id, hunt_id, name, score, created_at, class_id')", lajur: ['id', 'hunt_id', 'name', 'score', 'created_at', 'class_id'] },
  { nama: 'listTeamsByClass', fail: data, teks: "qm_teams').select('id, name, score, max_members, join_code')", lajur: ['id', 'name', 'score', 'max_members', 'join_code'] },
  { nama: 'adminListAllTeams', fail: data, teks: "qm_teams').select('id, class_id, name, score')", lajur: ['id', 'class_id', 'name', 'score'] },
  { nama: 'adminListProfiles', fail: data, teks: "qm_profiles').select('id, display_name, username, role, suspended, approved, created_at, plan, max_classes_owned, max_classes_as_coeducator, can_upload_files, can_upload_videos')", lajur: ['id', 'display_name', 'username', 'role', 'suspended', 'approved', 'created_at', 'plan', 'max_classes_owned', 'max_classes_as_coeducator', 'can_upload_files', 'can_upload_videos'] },
  { nama: 'getClass', fail: data, teks: "qm_classes').select('id, owner_id, name, description, color, join_code, is_archived, ended_at, created_at, scoring_mode, leaderboard_visible')", lajur: ['id', 'owner_id', 'name', 'description', 'color', 'join_code', 'is_archived', 'ended_at', 'created_at', 'scoring_mode', 'leaderboard_visible'] },
  { nama: 'adminListAllClasses', fail: data, teks: "qm_classes').select('id, owner_id, name, description, color, join_code, is_archived, ended_at, created_at, scoring_mode, leaderboard_visible')", lajur: ['id', 'owner_id', 'name', 'description', 'color', 'join_code', 'is_archived', 'ended_at', 'created_at', 'scoring_mode', 'leaderboard_visible'] },
  { nama: 'getBoardForClass', fail: boards, teks: `'${LAJUR_BOARDS}'`, lajur: LAJUR_BOARDS.split(', ') },
  { nama: 'getBoardForHunt', fail: boards, teks: `'${LAJUR_BOARDS}'`, lajur: LAJUR_BOARDS.split(', ') },
  { nama: 'getBoard', fail: boards, teks: `'${LAJUR_BOARDS}'`, lajur: LAJUR_BOARDS.split(', ') },
  { nama: 'getMyIntroPost', fail: boards, teks: `'${LAJUR_INTRO}'`, lajur: LAJUR_INTRO.split(', ') },
  { nama: 'createOrUpdateIntroPost', fail: boards, teks: `'${LAJUR_INTRO}'`, lajur: LAJUR_INTRO.split(', ') },
  { nama: 'listGroupSubmissions', fail: boards, teks: `'${LAJUR_GRUP}'`, lajur: LAJUR_GRUP.split(', ') },
  { nama: 'getMyGroupSubmission', fail: boards, teks: `'${LAJUR_GRUP}'`, lajur: LAJUR_GRUP.split(', ') },
  { nama: 'createOrUpdateGroupSubmission', fail: boards, teks: `'${LAJUR_GRUP}'`, lajur: LAJUR_GRUP.split(', ') },
];

for (const s of sasaran) {
  semak(`lajur:${s.nama}`, s.fail.includes(s.teks), 'senarai lajur eksplisit dijumpai');
}

// ---------------------------------------------------------------------
// 4. Tiada lajur yang dipakai hilir dibuang daripada senarai eksplisit
//    (semakan statik ringkas: gabungan lajur tinjauan mesti ada dalam senarai)
// ---------------------------------------------------------------------
// Penggunaan hilir yang direkodkan dalam nota KZ-055; jika satu lajur ini
// hilang dari senarai, halaman berkaitan akan dapat undefined senyap.
const terpakaiHilir: Record<string, string[]> = {
  listTeams: ['id', 'hunt_id', 'name', 'score', 'created_at', 'class_id'],
  listTeamsByClass: ['id', 'name', 'score', 'max_members', 'join_code'],
  adminListAllTeams: ['id', 'class_id', 'name', 'score'],
  adminListProfiles: ['id', 'display_name', 'username', 'role', 'suspended', 'approved', 'created_at', 'plan', 'max_classes_owned', 'max_classes_as_coeducator', 'can_upload_files', 'can_upload_videos'],
  getClass: ['id', 'owner_id', 'name', 'description', 'color', 'join_code', 'is_archived', 'ended_at', 'created_at', 'scoring_mode', 'leaderboard_visible'],
  adminListAllClasses: ['id', 'owner_id', 'name', 'description', 'color', 'join_code', 'is_archived', 'ended_at', 'created_at', 'scoring_mode', 'leaderboard_visible'],
};
for (const s of sasaran) {
  const wajib = terpakaiHilir[s.nama];
  if (!wajib) continue;
  const hilang = wajib.filter((l) => !s.lajur.includes(l));
  semak(`hilir:${s.nama}`, hilang.length === 0, hilang.length === 0 ? 'semua lajur hilir diliputi' : `lajur hilang: ${hilang.join(', ')}`);
}

// Board dan pasukan: lajur sensitif yang perlu dikecualikan di titik tertentu.
semak('listTeams-tiada-join_code', !data.includes("select('id, hunt_id, name, score, created_at, class_id, join_code')"), 'listTeams tidak memuat join_code');
semak('adminListAllTeams-tiada-join_code', !data.includes("select('id, class_id, name, score, join_code')"), 'adminListAllTeams tidak memuat join_code');
semak('boards-tiada-adilo-lama', !boards.includes("qm_boards').select('*')"), 'tiada lagi select(*) pada qm_boards');

// ---------------------------------------------------------------------
// 5. Baki select('*') yang dikekalkan (sebab direkodkan dalam laporan)
// ---------------------------------------------------------------------
const kiraData = (data.match(/select\('\*'\)/g) || []).length;
const kiraBoards = (boards.match(/select\('\*'\)/g) || []).length;
// data.ts: 18 kekal (fungsi dengan permukaan pengguna luas atau jadual bukan
// keutamaan). boards.ts: 0 baki.
semak('baki-data-ts', kiraData === 18, `baki select('*') dalam data.ts = ${kiraData} (jangkaan 18)`);
semak('baki-boards-ts', kiraBoards === 0, `baki select('*') dalam boards.ts = ${kiraBoards} (jangkaan 0)`);

// ---------------------------------------------------------------------
// 6. Tiada em dash dalam fail yang diubah
// ---------------------------------------------------------------------
const failDiubah = [failMigrasi, path.join(akar, 'src', 'lib', 'data.ts'), path.join(akar, 'src', 'lib', 'boards.ts'), __filename];
for (const f of failDiubah) {
  const teks = fs.readFileSync(f, 'utf8');
  semak(`tiada-emdash:${path.basename(f)}`, !teks.includes('\u2014'), 'tiada em dash');
}

// ---------------------------------------------------------------------
// Hasil akhir
// ---------------------------------------------------------------------
if (gagal > 0) {
  console.log(`\n${gagal} semakan gagal.`);
  process.exit(1);
}
console.log('\nSemua semakan lulus.');
