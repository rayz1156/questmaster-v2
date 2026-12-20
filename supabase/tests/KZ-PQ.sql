
-- Jalankan pada pangkalan data ujian selepas migrasi 0106.
begin;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_quiz uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_class uuid := gen_random_uuid();
  v_template uuid := gen_random_uuid();
  v_player uuid;
  v_run uuid;
  v_certificate uuid;
  v_input jsonb;
begin
  if has_table_privilege('authenticated', 'public.qm_quiz_participants', 'SELECT')
    or has_table_privilege('anon', 'public.qm_quiz_participants', 'SELECT')
    or has_function_privilege('anon', 'public.qm_live_join_player(uuid,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.qm_live_join_public(uuid,text,uuid,text,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.qm_solo_start_public(jsonb,jsonb)', 'EXECUTE') then
    raise exception 'Akses terus kepada butiran peserta mesti ditolak.';
  end if;

  insert into auth.users (id, email, aud, role) values
    (v_owner, 'owner-kz-pq@example.invalid', 'authenticated', 'authenticated'),
    (v_other, 'other-kz-pq@example.invalid', 'authenticated', 'authenticated');
  insert into public.qm_classes (id, owner_id, name, color, join_code)
    values (v_class, v_other, 'Kelas KZ-PQ', '#6366f1', 'KZPQ2345');
  insert into public.qm_live_quizzes (id, owner_id, title, solo_enabled, solo_code)
    values (v_quiz, v_owner, 'Kuiz KZ-PQ', true, 'KZPQ23');
  insert into public.qm_live_sessions (id, quiz_id, host_id, code, status)
    values (v_session, v_quiz, v_owner, 'KZPQ24', 'asking');

  set local role service_role;

  begin
    perform public.qm_live_join_public(v_session, 'Rosak', null, 'Rosak', 'invalid', null);
    raise exception 'Kemasukan Live dengan e-mel rosak mesti gagal.';
  exception when check_violation then
    if exists (select 1 from public.qm_live_players where session_id = v_session) then
      raise exception 'Pemain tidak digulung semula.';
    end if;
  end;

  select player_id into strict v_player from public.qm_live_join_public(
    v_session, 'Nama Akaun', v_owner, 'Nama Akaun Panjang', 'account@example.invalid', null);
  perform public.qm_live_join_public(
    v_session, 'Nama Lain', v_owner, 'Nama Akaun Panjang', 'account@example.invalid', null);
  if (select count(*) from public.qm_quiz_participants where session_id = v_session) <> 1
    or not exists (select 1 from public.qm_quiz_participants where player_id = v_player and user_id = v_owner) then
    raise exception 'Kemasukan semula Live mesti kekalkan satu rekod.';
  end if;

  v_input := jsonb_build_object('quiz_id', v_quiz, 'nickname', 'Tetamu',
    'token_hash', repeat('a', 64), 'question_ids', '[]'::jsonb, 'test_mode', false);
  begin
    perform public.qm_solo_start_public(v_input, '{"full_name":"Tetamu","email":"invalid"}');
    raise exception 'Larian Solo dengan e-mel rosak mesti gagal.';
  exception when check_violation then
    if exists (select 1 from public.qm_solo_runs where quiz_id = v_quiz) then
      raise exception 'Larian tidak digulung semula.';
    end if;
  end;
  select id into strict v_run from public.qm_solo_start_public(v_input,
    '{"full_name":"Tetamu Nama Panjang Solo","email":"guest@example.invalid"}');

  reset role;

  insert into public.qm_certificate_templates (id, class_id, title)
    values (v_template, v_class, 'Sijil KZ-PQ');
  insert into public.qm_certificates (template_id, class_id, quiz_participant_id,
    name_snapshot, program_snapshot, code, pdf_path)
    select v_template, v_class, id, full_name, 'Kuiz KZ-PQ', 'KZPQ234567', 'ujian.pdf'
    from public.qm_quiz_participants where solo_run_id = v_run
      and full_name = 'Tetamu Nama Panjang Solo' and mode = 'solo'
    returning id into strict v_certificate;

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  if exists (select 1 from public.qm_certificate_email_targets(v_class, 200, array[v_certificate])) then
    raise exception 'Pemilik templat tidak boleh memperoleh e-mel peserta kuiz orang lain.';
  end if;

  update public.qm_classes set owner_id = v_owner where id = v_class;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  if exists (select 1 from public.qm_certificate_email_targets(v_class)) or not exists (
    select 1 from public.qm_certificate_email_targets(v_class, 200, array[v_certificate])
    where email = 'guest@example.invalid'
  ) then
    raise exception 'E-mel sijil kuiz memerlukan pemilik dan ID sijil.';
  end if;
end $$;

rollback;
