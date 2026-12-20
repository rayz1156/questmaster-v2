-- 0106: KZ-PQ, butiran peserta kuiz awam (kuiz tanpa kelas).
--
-- 1. qm_live_quizzes.collect_phone: togol pendidik "Ask for phone number"
--    (lalai mati). Borang masuk tetamu hanya meminta telefon bila togol hidup.
-- 2. qm_quiz_participants: satu baris setiap kemasukan tetamu/pengguna pada
--    kuiz tanpa kelas (sesi Live atau larian Solo). RLS dihidupkan TANPA
--    polisi: anon dan authenticated tidak mempunyai sebarang akses terus;
--    tulisan melalui laluan pelayan (service role) dan bacaan melalui API
--    yang menyemak pemilik kuiz / admin.
-- 3. qm_certificates: sijil boleh dikeluarkan kepada peserta kuiz tanpa
--    kelas (tiada profil). participant_id dibenarkan NULL dan rujukan
--    quiz_participant_id ditambah; e-mel sijil diambil daripada
--    qm_quiz_participants melalui qm_certificate_email_targets.
--
-- Idempoten sepenuhnya. Tiada BEGIN/COMMIT di sini (hanya dijalankan sebagai
-- satu transaksi oleh pemanggil).
-- Mesej ralat tiada; fungsi SQL di bawah mengekalkan mesej Bahasa Inggeris
-- yang sampai ke skrin pengguna melalui json.error.

-- ---------------------------------------------------------------------
-- 1. Togol "Ask for phone number" pada kuiz live.
-- ---------------------------------------------------------------------
alter table public.qm_live_quizzes
  add column if not exists collect_phone boolean not null default false;

-- ---------------------------------------------------------------------
-- 2. Jadual qm_quiz_participants.
-- ---------------------------------------------------------------------
create table if not exists public.qm_quiz_participants (
  id            uuid primary key default gen_random_uuid(),
  quiz_id       uuid        not null references public.qm_live_quizzes(id) on delete cascade,
  -- Null untuk larian solo; rujukan pemain Live untuk pencarian markah.
  session_id    uuid        references public.qm_live_sessions(id) on delete set null,
  player_id     uuid unique references public.qm_live_players(id) on delete set null,
  -- Null untuk kemasukan Live.
  solo_run_id   uuid unique references public.qm_solo_runs(id) on delete set null,
  mode          text not null check (mode in ('live', 'solo')),
  -- Null bagi tetamu; terisi apabila pengguna log masuk.
  user_id       uuid        references auth.users(id) on delete set null,
  full_name     text        not null check (char_length(btrim(full_name)) between 1 and 120),
  email         text        not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  phone         text        check (phone is null or char_length(phone) between 8 and 20),
  created_at    timestamptz not null default now()
);

create index if not exists qm_quiz_participants_quiz_idx
  on public.qm_quiz_participants (quiz_id, created_at);

-- RLS: hidupkan tetapi TIADA polisi. Tiada anon/authenticated boleh baca atau
-- tulis terus; hanya service role (laluan pelayan) melangkaunya.
alter table public.qm_quiz_participants enable row level security;

revoke all on public.qm_quiz_participants from public, anon, authenticated;
grant select, insert, update, delete on public.qm_quiz_participants to service_role;

-- ---------------------------------------------------------------------
-- 3. Sijil untuk peserta kuiz tanpa kelas.
-- ---------------------------------------------------------------------
-- Peserta kuiz tiada profil qm_profiles, jadi participant_id mesti boleh NULL
-- untuk sijil mereka. Baris kelas sedia ada tidak terjejas (nilai kekal).
alter table public.qm_certificates
  alter column participant_id drop not null;

alter table public.qm_certificates
  add column if not exists quiz_participant_id uuid
    references public.qm_quiz_participants(id) on delete cascade;

-- Sijil lama mempunyai participant_id NOT NULL sebelum migrasi ini.
alter table public.qm_certificates
  drop constraint if exists qm_certificates_satu_penerima_chk,
  add constraint qm_certificates_satu_penerima_chk
    check (num_nonnulls(participant_id, quiz_participant_id) = 1);

create or replace function public.qm_kekalkan_penerima_sijil()
returns trigger
language plpgsql
set search_path = public
as $fn$
begin
  if row(new.participant_id, new.quiz_participant_id, new.class_id)
    is distinct from row(old.participant_id, old.quiz_participant_id, old.class_id) then
    raise check_violation using message = 'Certificate recipient and class cannot be changed.';
  end if;
  return new;
end;
$fn$;

revoke all on function public.qm_kekalkan_penerima_sijil() from public, anon, authenticated;
drop trigger if exists qm_kekalkan_penerima_sijil on public.qm_certificates;
create trigger qm_kekalkan_penerima_sijil before update on public.qm_certificates
  for each row execute function public.qm_kekalkan_penerima_sijil();

-- Satu sijil aktif bagi setiap peserta kuiz bagi setiap templat (selari
-- dengan unique (template_id, participant_id) baris kelas).
create unique index if not exists qm_certificates_quiz_participant_uniq
  on public.qm_certificates (template_id, quiz_participant_id)
  where quiz_participant_id is not null and revoked_at is null;

-- Sijil kuiz menggunakan laluan pelayan dan semakan pemilik kuiz.
drop policy if exists qm_quiz_certificates_server_only on public.qm_certificates;
create policy qm_quiz_certificates_server_only on public.qm_certificates
  as restrictive for all to anon, authenticated
  using (quiz_participant_id is null) with check (quiz_participant_id is null);

create or replace function public.qm_revoke_certificate(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_class_id uuid;
  v_quiz_participant_id uuid;
begin
  select c.class_id, c.quiz_participant_id into v_class_id, v_quiz_participant_id
    from public.qm_certificates c where c.id = p_id;
  if v_class_id is null then
    raise exception 'Certificate not found.';
  end if;
  if v_quiz_participant_id is not null then
    if not (public.qm_admin_aktif() or exists (
      select 1 from public.qm_quiz_participants qp
      join public.qm_live_quizzes q on q.id = qp.quiz_id
      join public.qm_profiles p on p.id = q.owner_id
      where qp.id = v_quiz_participant_id and q.owner_id = auth.uid()
        and not coalesce(p.suspended, false)
    )) then
      raise exception 'Only the quiz owner or an active admin can revoke this certificate.';
    end if;
  elsif not public.qm_certificate_is_educator(v_class_id) then
    raise exception 'Only the class educator can revoke a certificate.';
  end if;
  update public.qm_certificates
     set revoked_at = now(), revoked_reason = p_reason
   where id = p_id and revoked_at is null;
  if not found then
    raise exception 'Certificate is already revoked.';
  end if;
end;
$fn$;

revoke all on function public.qm_revoke_certificate(uuid, text) from public, anon, authenticated;
grant execute on function public.qm_revoke_certificate(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. qm_certificate_email_targets: sijil peserta kuiz mengambil e-mel
--    daripada qm_quiz_participants. Tandatangan dan semakan kebenaran
--    pendidik kelas kekal, dengan semakan profil aktif dan pemilik kuiz.
--    Salinan 0055:216-277.
-- ---------------------------------------------------------------------
create or replace function public.qm_certificate_email_targets(
  p_class uuid,
  p_limit integer default 200,
  p_ids uuid[] default null,
  p_resend boolean default false
)
returns table (
  certificate_id uuid,
  code            text,
  name_snapshot   text,
  program_snapshot text,
  email           text
)
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_class_educator boolean := public.qm_certificate_is_educator(p_class);
  v_admin boolean := public.qm_admin_aktif();
begin
  -- Semakan kebenaran: pendidik kelas sahaja (pemilik atau co-educator
  -- yang jemputannya sudah diterima), selari dengan laluan API.
  if not (v_class_educator or v_admin) or not exists (
    select 1 from public.qm_profiles p
    where p.id = auth.uid() and not coalesce(p.suspended, false)
  ) then
    raise exception 'Only the class educator can send certificate emails.';
  end if;

  return query
    select
      c.id,
      c.code,
      c.name_snapshot,
      c.program_snapshot,
      coalesce(u.email::text, qp.email) as email
    from public.qm_certificates c
    left join public.qm_profiles p on p.id = c.participant_id
    left join auth.users u on u.id = p.id
    left join public.qm_quiz_participants qp on qp.id = c.quiz_participant_id
    left join public.qm_live_quizzes q on q.id = qp.quiz_id
    where c.class_id = p_class
      and ((c.quiz_participant_id is null and v_class_educator)
        or (c.quiz_participant_id is not null and p_ids is not null
          and (q.owner_id = auth.uid() or v_admin)))
      and c.revoked_at is null
      and c.pdf_path is not null
      -- KZ-007: penapis pilihan sijil (null = semua yang memenuhi syarat lain).
      and (p_ids is null or c.id = any(p_ids))
      -- KZ-007: tanpa p_resend hanya yang belum diemel; hantar semula hanya
      -- bila p_ids diberi (supaya "resend semua" tidak berlaku secara senyap).
      and (c.emailed_at is null or (p_resend and p_ids is not null))
      and coalesce(u.email::text, qp.email) is not null
    order by c.issued_at asc
    limit least(greatest(coalesce(p_limit, 200), 1), 200)::int;
end;
$fn$;

revoke all on function public.qm_certificate_email_targets(uuid, integer, uuid[], boolean) from public, anon;
grant execute on function public.qm_certificate_email_targets(uuid, integer, uuid[], boolean) to authenticated;


-- Kemasukan dan butiran peserta disimpan dalam transaksi yang sama.
create or replace function public.qm_live_join_public(
  p_session_id uuid, p_nickname text, p_user uuid, p_name text, p_email text, p_phone text
)
returns table (player_id uuid, player_token text, nickname text)
language plpgsql
set search_path = public
as $fn$
declare
  v_quiz uuid;
begin
  select q.id into v_quiz
  from public.qm_live_sessions s
  join public.qm_live_quizzes q on q.id = s.quiz_id
  where s.id = p_session_id and s.status <> 'ended'
    and q.class_id is null and (not q.collect_phone or p_phone is not null)
  for update of s, q;

  if not found then
    raise exception 'Session not found, or already over.' using errcode = 'LV004';
  end if;

  if p_user is not null then
    select p.id, p.player_token, p.nickname into player_id, player_token, nickname
    from public.qm_live_players p
    where p.session_id = p_session_id and p.user_id = p_user;
  end if;

  if player_id is null then
    select p.player_id, p.player_token into player_id, player_token
    from public.qm_live_join_player(p_session_id, p_nickname) p;
    nickname := p_nickname;
    if p_user is not null then
      update public.qm_live_players set user_id = p_user where id = player_id;
    end if;
  end if;

  insert into public.qm_quiz_participants
    (quiz_id, session_id, player_id, user_id, full_name, email, phone, mode)
  values (v_quiz, p_session_id, player_id, p_user, p_name, p_email, p_phone, 'live')
  on conflict on constraint qm_quiz_participants_player_id_key do nothing;
  return next;
end;
$fn$;

create or replace function public.qm_solo_start_public(p_run jsonb, p_participant jsonb)
returns setof public.qm_solo_runs
language plpgsql
set search_path = public
as $fn$
declare
  v_run public.qm_solo_runs := jsonb_populate_record(null::public.qm_solo_runs, p_run);
begin
  perform 1 from public.qm_live_quizzes q
  where q.id = v_run.quiz_id and q.class_id is null and q.solo_enabled
    and (not q.collect_phone or p_participant->>'phone' is not null)
  for update;

  if not found then
    raise exception 'Public solo quiz is unavailable.';
  end if;

  insert into public.qm_solo_runs
    (quiz_id, user_id, nickname, token_hash, question_ids, ip_hash, test_mode, measure_point)
  values (v_run.quiz_id, v_run.user_id, v_run.nickname, v_run.token_hash,
    v_run.question_ids, v_run.ip_hash, v_run.test_mode, v_run.measure_point)
  returning * into v_run;

  insert into public.qm_quiz_participants
    (quiz_id, solo_run_id, user_id, full_name, email, phone, mode)
  values (v_run.quiz_id, v_run.id, v_run.user_id, p_participant->>'full_name',
    p_participant->>'email', p_participant->>'phone', 'solo');

  return next v_run;
end;
$fn$;

-- Laluan pelayan memilih RPC yang betul selepas menentukan jenis kuiz.
revoke all on function public.qm_live_join_player(uuid, text) from public, anon, authenticated;
grant execute on function public.qm_live_join_player(uuid, text) to service_role;

revoke all on function public.qm_live_join_public(uuid, text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.qm_solo_start_public(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.qm_live_join_public(uuid, text, uuid, text, text, text) to service_role;
grant execute on function public.qm_solo_start_public(jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
