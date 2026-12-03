-- 0090_tutup_lubang_akses.sql
-- KZ-057 Bahagian B: tutup lubang akses lama pada qm_class_members,
-- qm_memberships, qm_team_members, qm_submission_board_items dan qm_teams.
--
-- Prinsip: pengguna hanya boleh menyertai kelas melalui kod/jemputan
-- (qm_join_class_by_code / qm_accept_class_invite), pasukan melalui
-- qm_join_team_by_code, dan hantaran papan hanya untuk ahli kelas papan itu.
--
-- Idempoten: `drop policy if exists` sebelum setiap dasar baharu;
-- pencetus dijatuhkan dan dicipta semula.
-- Tiada COMMIT dalaman; fail ini sendiri dalam begin ... commit.

begin;

-- ============================================================
-- 1) qm_class_members: buang dasar ALL diri sendiri. Sertai kelas
--    hanya melalui RPC (kod kelas atau jemputan).
-- ============================================================
drop policy if exists p_cm_self on public.qm_class_members;

drop policy if exists p_cm_self_select on public.qm_class_members;
create policy p_cm_self_select on public.qm_class_members
  for select using (user_id = auth.uid());

-- Keluar kelas sendiri (aliran qm_leave_class_as_student ialah RPC
-- SECURITY DEFINER; dasar ini membenarkan padam baris sendiri sahaja).
drop policy if exists p_cm_self_delete on public.qm_class_members;
create policy p_cm_self_delete on public.qm_class_members
  for delete using (user_id = auth.uid());

-- ============================================================
-- 2) qm_memberships (hunt lama): buang dasar ALL diri sendiri,
--    ganti dengan SELECT dan DELETE sahaja. Aliran sertai hunt
--    dengan kod sudah tiada dalam UI (disahkan dengan grep;
--    lihat KZ-057-nota.md), maka tiada RPC jemput hunt dicipta.
-- ============================================================
drop policy if exists qm_memberships_self on public.qm_memberships;

drop policy if exists qm_memberships_self_select on public.qm_memberships;
create policy qm_memberships_self_select on public.qm_memberships
  for select using (user_id = auth.uid());

drop policy if exists qm_memberships_self_delete on public.qm_memberships;
create policy qm_memberships_self_delete on public.qm_memberships
  for delete using (user_id = auth.uid());

-- ============================================================
-- 3) qm_team_members: buang dasar ALL diri sendiri sahaja.
--    Dasar sedia ada yang kekal: _self_select, _self_leave,
--    _class_self_join, _self_join, _class_select, _class_owner_select,
--    _owner_select, admin. Tiada dasar pendidik ALL ditambah kerana
--    tiada laluan aplikasi pendidik yang menulis ahli pasukan dengan
--    token pengguna (import CSV pasukan guna service_role).
-- ============================================================
drop policy if exists qm_team_members_self on public.qm_team_members;

-- ============================================================
-- 4) qm_submission_board_items: buang dasar ALL pemilik hantaran,
--    pecah kepada select/update/delete milik sendiri dan insert
--    yang mensyaratkan pemanggil ahli kelas papan itu dan papan
--    masih terbuka (laluan API /items sudah menyemak is_open).
-- ============================================================
drop policy if exists sbi_owner_rw on public.qm_submission_board_items;

drop policy if exists sbi_owner_select on public.qm_submission_board_items;
create policy sbi_owner_select on public.qm_submission_board_items
  for select using (submitted_by = auth.uid());

drop policy if exists sbi_owner_update on public.qm_submission_board_items;
create policy sbi_owner_update on public.qm_submission_board_items
  for update
  using (submitted_by = auth.uid())
  with check (submitted_by = auth.uid());

drop policy if exists sbi_owner_delete on public.qm_submission_board_items;
create policy sbi_owner_delete on public.qm_submission_board_items
  for delete using (submitted_by = auth.uid());

drop policy if exists sbi_member_insert on public.qm_submission_board_items;
create policy sbi_member_insert on public.qm_submission_board_items
  for insert
  with check (
    submitted_by = auth.uid()
    and exists (
      select 1 from public.qm_submission_boards b
      where b.id = board_id
        and public.qm_is_class_member(b.class_id)
        and b.is_open
    )
  );

-- Pencetus BEFORE UPDATE (corak 0088): board_id, submitted_by dan
-- created_at kekal, supaya hantaran tidak boleh dipindah ke papan lain
-- walaupun baris dikemas kini oleh pemiliknya.
create or replace function public.tg_qm_submission_board_items_kekal()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $f$
begin
  new.board_id    := old.board_id;
  new.submitted_by := old.submitted_by;
  new.created_at  := old.created_at;
  return new;
end;
$f$;

drop trigger if exists trg_qm_submission_board_items_kekal on public.qm_submission_board_items;
create trigger trg_qm_submission_board_items_kekal
  before update on public.qm_submission_board_items
  for each row execute function public.tg_qm_submission_board_items_kekal();

-- ============================================================
-- 5) qm_teams: buang dasar pembacaan kod tanpa had. Pratonton
--    pasukan berasaskan kod kini melalui RPC di bawah; ahli kelas
--    kekal boleh membaca pasukan kelas mereka melalui dasar
--    qm_teams_class_member_select yang sedia ada.
-- ============================================================
drop policy if exists qm_teams_code_lookup on public.qm_teams;

-- ============================================================
-- 6) RPC baharu: sertai pasukan dengan kod.
--    Gelagat mengikut joinTeamByCode sedia ada (data.ts):
--    - normalisasi huruf besar dan buang ruang;
--    - kod pasukan juga berfungsi sebagai jemputan kelas (gelagat lama
--      joinTeamByCode): jika pemanggil belum ahli kelas pasukan (atau kelas
--      hunt pasukan), dia dimasukkan ke kelas itu, kecuali kelas tamat atau
--      diarkib (pembaikan CTO 3 Dis);
--    - pasukan hunt tanpa kelas: pemanggil WAJIB ahli hunt;
--    - had max_members dihormati (baris pasukan dikunci FOR UPDATE);
--    - pemanggil yang sudah ahli tidak berbuat apa-apa (gelagat semasa
--      membenarkan ahli berada dalam lebih satu pasukan; dikekalkan);
--    - insert ... on conflict do nothing; pulangkan id pasukan.
-- ============================================================
create or replace function public.qm_join_team_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $function$
declare
  v_uid   uuid := auth.uid();
  v_norm  text  := upper(replace(coalesce(p_code, ''), ' ', ''));
  v_team  uuid;
  v_max   integer;
  v_class uuid;
  v_hunt  uuid;
  v_count integer;
  v_kelas uuid;
  v_tamat timestamptz;
  v_arkib boolean;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if v_norm = '' then
    raise exception 'Enter a team code';
  end if;

  -- Kunci baris pasukan supaya semakan had ahli tidak berlumba antara
  -- dua pemanggil serentak.
  select t.id, t.max_members, t.class_id, t.hunt_id
    into v_team, v_max, v_class, v_hunt
    from public.qm_teams t
   where upper(replace(t.join_code, ' ', '')) = v_norm
   for update;

  if v_team is null then
    raise exception 'Invalid team code';
  end if;

  -- Kelas sasaran: kelas pasukan, atau kelas hunt bagi pasukan hunt.
  v_kelas := v_class;
  if v_kelas is null and v_hunt is not null then
    select h.class_id into v_kelas from public.qm_hunts h where h.id = v_hunt;
  end if;

  if v_kelas is not null then
    select c.ended_at, coalesce(c.is_archived, false)
      into v_tamat, v_arkib
      from public.qm_classes c where c.id = v_kelas;
    if not exists (
      select 1 from public.qm_class_members cm
      where cm.class_id = v_kelas and cm.user_id = v_uid
    ) then
      -- Kod pasukan yang sah ialah jemputan ke kelas pasukan itu.
      if v_tamat is not null then
        raise exception 'This class has ended and is no longer accepting new members';
      end if;
      if v_arkib then
        raise exception 'Invalid team code';
      end if;
      insert into public.qm_class_members(class_id, user_id)
      values (v_kelas, v_uid)
      on conflict do nothing;
    elsif v_class is not null and v_tamat is not null then
      raise exception 'This class has ended and is no longer accepting new team members';
    end if;
  else
    -- Pasukan hunt tanpa kelas: pemanggil WAJIB ahli hunt.
    if not exists (
      select 1 from public.qm_memberships m
      where m.hunt_id = v_hunt and m.user_id = v_uid
    ) then
      raise exception 'You must join this activity first before joining a team in it.';
    end if;
  end if;

  select count(*) into v_count
    from public.qm_team_members tm
   where tm.team_id = v_team;

  if v_max is not null and v_count >= v_max then
    raise exception 'This team is full';
  end if;

  insert into public.qm_team_members(team_id, user_id)
  values (v_team, v_uid)
  on conflict do nothing;

  return v_team;
end;
$function$;

-- ============================================================
-- 7) RPC baharu: pratonton pasukan dengan kod (nama sahaja, tiada
--    join_code dipulangkan). Pulangkan sifar baris jika kod tidak
--    ditemui; halaman memaparkan tiada pratonton.
-- ============================================================
create or replace function public.qm_team_preview_by_code(p_code text)
returns table(team_id uuid, team_name text, class_name text, member_count bigint, max_members integer)
language sql
stable security definer
set search_path = 'public', 'pg_temp'
as $function$
  select t.id,
         t.name,
         c.name,
         (select count(*) from public.qm_team_members tm where tm.team_id = t.id),
         t.max_members
  from public.qm_teams t
  left join public.qm_hunts h on h.id = t.hunt_id
  left join public.qm_classes c on c.id = coalesce(t.class_id, h.class_id)
  where auth.uid() is not null
    and upper(replace(t.join_code, ' ', '')) = upper(replace(coalesce(p_code, ''), ' ', ''));
$function$;

-- ============================================================
-- 8) Kebenaran fungsi baharu: authenticated sahaja, bukan anon.
-- ============================================================
revoke execute on function public.qm_join_team_by_code(text) from public, anon;
grant execute on function public.qm_join_team_by_code(text) to authenticated;

revoke execute on function public.qm_team_preview_by_code(text) from public, anon;
grant execute on function public.qm_team_preview_by_code(text) to authenticated;

notify pgrst, 'reload schema';

commit;
