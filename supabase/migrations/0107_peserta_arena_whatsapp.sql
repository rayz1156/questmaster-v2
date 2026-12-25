-- KZ-PQ2: pautkan butiran peserta kepada pemain Arena.
alter table public.qm_quiz_participants
  add column if not exists arena_player_id uuid unique
    references public.qm_arena_players(id) on delete set null,
  drop constraint if exists qm_quiz_participants_mode_check,
  add constraint qm_quiz_participants_mode_check check (mode in ('live', 'solo', 'arena'));

create or replace function public.qm_arena_join_public(
  p_session_id uuid, p_nickname text, p_token text, p_avatar integer, p_team integer,
  p_user uuid, p_name text, p_email text, p_phone text
)
returns table (player_id uuid, player_token text, nickname text)
language plpgsql
set search_path = public
as $fn$
declare
  v_quiz uuid;
begin
  select q.id into v_quiz
  from public.qm_arena_sessions s
  join public.qm_live_quizzes q on q.id = s.quiz_id
  where s.id = p_session_id and s.status <> 'ended' and q.class_id is null
  for update of s, q;

  if not found then
    raise exception 'Session ended' using errcode = 'LV004';
  end if;

  if p_user is not null then
    if not exists (
      select 1 from public.qm_profiles p where p.id = p_user and not coalesce(p.suspended, false)
    ) then
      raise insufficient_privilege using message = 'Forbidden';
    end if;
    select p.id, p.player_token, p.nickname into player_id, player_token, nickname
    from public.qm_arena_players p
    where p.session_id = p_session_id and p.user_id = p_user
    order by p.joined_at, p.id limit 1;
  end if;

  if player_id is null then
    insert into public.qm_arena_players as p (session_id, nickname, player_token, avatar, team, user_id)
    values (p_session_id, p_nickname, p_token, p_avatar, p_team, p_user)
    returning p.id, p.player_token, p.nickname into player_id, player_token, nickname;
  end if;

  insert into public.qm_quiz_participants
    (quiz_id, arena_player_id, user_id, full_name, email, phone, mode)
  values (v_quiz, player_id, p_user, p_name, p_email, p_phone, 'arena')
  on conflict on constraint qm_quiz_participants_arena_player_id_key do nothing;

  return next;
end;
$fn$;

revoke all on function public.qm_arena_join_public(uuid, text, text, integer, integer, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.qm_arena_join_public(uuid, text, text, integer, integer, uuid, text, text, text)
  to service_role;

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
    and q.class_id is null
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
revoke all on function public.qm_live_join_public(uuid, text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.qm_solo_start_public(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.qm_live_join_public(uuid, text, uuid, text, text, text) to service_role;
grant execute on function public.qm_solo_start_public(jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
