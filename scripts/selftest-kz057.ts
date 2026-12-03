/**
 * Ujian logik KZ-057: tutup lubang akses lama dan sembunyikan emel pendidik.
 *
 * Semakan statik sahaja: tiada rangkaian, tiada pangkalan data, tiada shell
 * (tiada child_process). Ujian SQL sebenar dijalankan CTO di VPS menggunakan
 * KZ-057-uji.sql dalam transaksi dibatalkan.
 *
 * Jalankan: npx tsx scripts/selftest-kz057.ts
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
// 1. Fail migrasi 0089 dan 0090 wujud
// ---------------------------------------------------------------------
const fail0089 = path.join(akar, 'supabase', 'migrations', '0089_emel_pendidik_tersembunyi.sql');
const fail0090 = path.join(akar, 'supabase', 'migrations', '0090_tutup_lubang_akses.sql');
semak('0089-wujud', fs.existsSync(fail0089), 'supabase/migrations/0089_emel_pendidik_tersembunyi.sql wujud');
semak('0090-wujud', fs.existsSync(fail0090), 'supabase/migrations/0090_tutup_lubang_akses.sql wujud');
const m0089 = fs.existsSync(fail0089) ? fs.readFileSync(fail0089, 'utf8') : '';
const m0090 = fs.existsSync(fail0090) ? fs.readFileSync(fail0090, 'utf8') : '';

// ---------------------------------------------------------------------
// 2. 0089: emel pendidik disembunyikan daripada pelajar
// ---------------------------------------------------------------------
semak('0089-emel-null-untuk-pelajar', m0089.includes('then u.email::text else null end'), 'CASE memulangkan null bagi bukan pendidik/admin');
semak('0089-security-definer', /security definer/.test(m0089), 'fungsi qm_list_class_educators SECURITY DEFINER');
semak('0089-search-path', /set search_path to 'public', 'pg_temp'/.test(m0089), 'search_path ditetapkan');
semak('0089-revoke-anon', m0089.includes('revoke execute on function public.qm_list_class_educators(uuid) from anon'), 'execute direvoke daripada anon');

// ---------------------------------------------------------------------
// 3. 0090: kelima-lima dasar longgar dijatuhkan (drop policy if exists)
//    dan tidak dicipta semula sebagai dasar ALL
// ---------------------------------------------------------------------
const dasarDibuang: Array<[string, string]> = [
  ['p_cm_self', 'drop policy if exists p_cm_self on public.qm_class_members;'],
  ['qm_memberships_self', 'drop policy if exists qm_memberships_self on public.qm_memberships;'],
  ['qm_team_members_self', 'drop policy if exists qm_team_members_self on public.qm_team_members;'],
  ['sbi_owner_rw', 'drop policy if exists sbi_owner_rw on public.qm_submission_board_items;'],
  ['qm_teams_code_lookup', 'drop policy if exists qm_teams_code_lookup on public.qm_teams;'],
];
for (const [nama, baris] of dasarDibuang) {
  semak(`0090-drop:${nama}`, m0090.includes(baris), 'dasar dijatuhkan dalam 0090');
}
// Dasar baharu bukan ALL: p_cm_self hanya select + delete; qm_memberships_self
// hanya select + delete; tiada dasar ALL baharu pada tiga jadual itu.
semak('0090-p_cm_self-tiada-insert', !/create policy p_cm_self (for insert|for all|for update)/.test(m0090), 'tiada dasar INSERT/UPDATE/ALL baharu p_cm_self');
semak('0090-memberships-tiada-insert', !m0090.includes('create policy qm_memberships_self on') && !m0090.includes('create policy qm_memberships_self for'), 'tiada dasar qm_memberships_self ALL/INSERT baharu');
semak('0090-team-members-tiada-all', !/create policy qm_team_members_self(?!_)/.test(m0090), 'tiada dasar qm_team_members_self ALL baharu');
semak('0090-sbi-tiada-all', !/create policy sbi_owner_rw/.test(m0090), 'tiada dasar sbi_owner_rw ALL baharu');
semak('0090-teams-tiada-lookup', !/create policy qm_teams_code_lookup/.test(m0090), 'tiada dasar qm_teams_code_lookup baharu');

// ---------------------------------------------------------------------
// 4. 0090: RPC baharu SECURITY DEFINER dengan search_path dan kebenaran
// ---------------------------------------------------------------------
function cekRpc(sumber: string, nama: string, param: string) {
  const sadi = new RegExp(`create or replace function public\\.${nama}\\(${param}\\)`).test(sumber);
  semak(`0090-rpc:${nama}-wujud`, sadi, `fungsi ${nama} dicipta`);
  // Ambil blok fungsi dan semak security definer + search_path dalam blok itu.
  const mula = sumber.indexOf(`create or replace function public.${nama}(`);
  const hujung = sumber.indexOf('$function$;', mula);
  const blok = mula >= 0 && hujung > mula ? sumber.slice(mula, hujung) : '';
  semak(`0090-rpc:${nama}-security-definer`, /security definer/.test(blok), `${nama} SECURITY DEFINER`);
  semak(`0090-rpc:${nama}-search-path`, /set search_path = 'public', 'pg_temp'/.test(blok), `${nama} menetapkan search_path`);
  semak(`0090-rpc:${nama}-semak-uid`, /auth\.uid\(\)/.test(blok), `${nama} menyemak auth.uid()`);
}
cekRpc(m0090, 'qm_join_team_by_code', 'p_code text');
cekRpc(m0090, 'qm_team_preview_by_code', 'p_code text');

// Gelagat pembaikan CTO (komit 9e2e0f8, diuji pada DB sebenar): kod pasukan
// yang sah ialah jemputan ke kelas pasukan; kelas tamat ditolak dan kelas
// diarkib dianggap kod tidak sah.
{
  const mula = m0090.indexOf('create or replace function public.qm_join_team_by_code(');
  const hujung = m0090.indexOf('$function$;', mula);
  const blok = mula >= 0 && hujung > mula ? m0090.slice(mula, hujung) : '';
  semak('0090-rpc-join-jemputan-kelas', blok.includes('insert into public.qm_class_members(class_id, user_id)'), 'RPC memasukkan pelajar ke kelas pasukan jika belum ahli');
  semak('0090-rpc-join-tolak-kelas-tamat', blok.includes("'This class has ended and is no longer accepting new members'"), 'kelas tamat ditolak');
  semak('0090-rpc-join-tolak-arkib', /if v_arkib then[\s\S]*?'Invalid team code'/.test(blok), 'kelas diarkib dianggap kod tidak sah');
  semak('0090-rpc-join-hunt-ahli', /qm_memberships[\s\S]*?hunt_id = v_hunt and m\.user_id = v_uid/.test(blok), 'pasukan hunt tanpa kelas mesti ahli hunt');
}

semak('0090-revoke-join', m0090.includes('revoke execute on function public.qm_join_team_by_code(text) from public, anon'), 'qm_join_team_by_code direvoke daripada public dan anon');
semak('0090-revoke-preview', m0090.includes('revoke execute on function public.qm_team_preview_by_code(text) from public, anon'), 'qm_team_preview_by_code direvoke daripada public dan anon');
semak('0090-grant-authenticated', (m0090.match(/grant execute on function public\.qm_(join_team|team_preview)_by_code\(text\) to authenticated;/g) || []).length === 2, 'kedua-dua RPC diberikan kepada authenticated');
semak('0090-notify-pgrst', m0090.includes("notify pgrst, 'reload schema'"), 'notify pgrst di hujung');
semak('0090-bungkus-transaksi', /^begin;$/m.test(m0090) && /^commit;$/m.test(m0090), 'migrasi dibungkus begin..commit');

// Dasar baharu yang wajib ada pada 0090.
const dasarBaharu = [
  'create policy p_cm_self_select on public.qm_class_members',
  'create policy p_cm_self_delete on public.qm_class_members',
  'create policy qm_memberships_self_select on public.qm_memberships',
  'create policy qm_memberships_self_delete on public.qm_memberships',
  'create policy sbi_owner_select on public.qm_submission_board_items',
  'create policy sbi_owner_update on public.qm_submission_board_items',
  'create policy sbi_owner_delete on public.qm_submission_board_items',
  'create policy sbi_member_insert on public.qm_submission_board_items',
];
for (const d of dasarBaharu) {
  semak(`0090-dasar-baharu:${d.split(' ')[2]}`, m0090.includes(d), 'dasar baharu dijumpai');
}
// sbi_member_insert mesti mensyaratkan ahli kelas dan papan terbuka.
semak('0090-sbi-member-insert-ahli-kelas', /sbi_member_insert[\s\S]*?qm_is_class_member\(b\.class_id\)/.test(m0090), 'INSERT mensyaratkan ahli kelas papan');
semak('0090-sbi-member-insert-is-open', /sbi_member_insert[\s\S]*?b\.is_open/.test(m0090), 'INSERT mensyaratkan papan terbuka');
// Pencetus kekal board_id/submitted_by (corak 0088).
semak('0090-pencetus-kekal', m0090.includes('tg_qm_submission_board_items_kekal') && /new\.board_id\s*:=\s*old\.board_id/.test(m0090) && /new\.submitted_by\s*:=\s*old\.submitted_by/.test(m0090), 'pencetus mengekalkan board_id dan submitted_by');

// ---------------------------------------------------------------------
// 5. Tiada INSERT/UPSERT terus pada qm_class_members / qm_memberships /
//    qm_team_members dalam src/ (kecuali laluan service_role).
//    Laluan service_role yang dibenarkan: salin kelas (duplicate) guna
//    getServiceSupabase, RLS tidak terpakai.
// ---------------------------------------------------------------------
function kutipFail(dir: string, ext: string[]): string[] {
  const keluar: string[] = [];
  for (const entri of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entri.name === 'node_modules' || entri.name === '.next' || entri.name.startsWith('.')) continue;
    const penuh = path.join(dir, entri.name);
    if (entri.isDirectory()) keluar.push(...kutipFail(penuh, ext));
    else if (ext.some((e) => entri.name.endsWith(e))) keluar.push(penuh);
  }
  return keluar;
}

const failSrc = kutipFail(path.join(akar, 'src'), ['.ts', '.tsx']);
const ALLOW_SERVICE_ROLE = ['src/app/api/classes/[id]/duplicate/route.ts'];
const jadualDilarang = ['qm_class_members', 'qm_memberships', 'qm_team_members'];
const salinanPath = path.join(akar, 'src', 'app', 'api', 'classes', '[id]', 'duplicate', 'route.ts');
semak('service-role-allowlist-sah', fs.existsSync(salinanPath) && fs.readFileSync(salinanPath, 'utf8').includes('getServiceSupabase'), 'laluan duplicate memang getServiceSupabase (service_role)');

const jadualDihantar = new Map<string, string[]>();
for (const f of failSrc) {
  const rel = path.relative(akar, f).split(path.sep).join('/');
  const baris = fs.readFileSync(f, 'utf8').split('\n');
  baris.forEach((b, i) => {
    for (const j of jadualDilarang) {
      if (b.includes(`.from('${j}')`) && (/\.insert\(/.test(b) || /\.upsert\(/.test(b))) {
        const senarai = jadualDihantar.get(j) || [];
        senarai.push(`${rel}:${i + 1}`);
        jadualDihantar.set(j, senarai);
      }
    }
  });
}
for (const j of jadualDilarang) {
  const hits = (jadualDihantar.get(j) || []).filter((r) => !ALLOW_SERVICE_ROLE.some((a) => r.startsWith(a)));
  semak(`src-tiada-insert:${j}`, hits.length === 0, hits.length === 0 ? 'tiada INSERT/UPSERT terus' : `dijumpai: ${hits.join(', ')}`);
  const allowHits = (jadualDihantar.get(j) || []).filter((r) => ALLOW_SERVICE_ROLE.some((a) => r.startsWith(a)));
  if (allowHits.length > 0) {
    console.log(`MAKLUM src-tiada-insert:${j}: laluan service_role dikecualikan: ${allowHits.join(', ')}`);
  }
}

// ---------------------------------------------------------------------
// 6. data.ts guna RPC dan tidak lagi bergantung dasar yang dibuang
// ---------------------------------------------------------------------
const data = fs.readFileSync(path.join(akar, 'src', 'lib', 'data.ts'), 'utf8');
semak('data-join-team-rpc', data.includes("rpc('qm_join_team_by_code', { p_code: norm })"), 'joinTeamByCode memanggil RPC');
semak('data-preview-team-rpc', data.includes("rpc('qm_team_preview_by_code', { p_code: norm })"), 'previewTeamByCode memanggil RPC');
semak('data-tiada-getTeamByCode', !data.includes('getTeamByCode'), 'getTeamByCode dibuang');
semak('data-tiada-joinHuntByCode', !/export (async )?function joinHuntByCode/.test(data), 'tiada lagi definisi joinHuntByCode');
semak('data-tiada-auto-enroll', !/qm_class_members'\)\.insert/.test(data), 'auto-enroll tanpa kod dibuang');
semak('data-kunci-ralat', data.includes('kunciRalatPasukan'), 'pemeta mesej ralat RPC wujud');

const joinTeam = path.join(akar, 'src', 'app', 'participant', 'join-team', 'page.tsx');
const teamsPage = path.join(akar, 'src', 'app', 'participant', 'teams', 'page.tsx');
semak('page-join-team-pratonton', fs.readFileSync(joinTeam, 'utf8').includes('previewTeamByCode'), 'halaman join-team guna RPC pratonton');
semak('page-teams-pemeta-ralat', fs.readFileSync(teamsPage, 'utf8').includes('kunciRalatPasukan'), 'halaman teams petakan ralat RPC');

// ---------------------------------------------------------------------
// 7. Tiada em dash dalam fail yang diubah
// ---------------------------------------------------------------------
const failDiubah = [fail0089, fail0090, path.join(akar, 'src', 'lib', 'data.ts'), joinTeam, teamsPage, __filename];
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
