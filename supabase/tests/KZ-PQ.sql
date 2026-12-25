
-- Jalankan pada pangkalan data ujian selepas migrasi 0107.
begin;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_quiz uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_class uuid := gen_random_uuid();
  v_class_lain uuid := gen_random_uuid();
  v_template uuid := gen_random_uuid();
  v_player uuid;
  v_arena uuid := gen_random_uuid();
  v_arena_player uuid;
  v_arena_resume uuid;
  v_view text;
  v_bil integer := 0;
  v_run uuid;
  v_certificate uuid;
  v_sijil_kelas uuid;
  v_peserta_kuiz uuid;
  v_peserta_live uuid;
  v_input jsonb;
begin
  if not has_function_privilege('service_role', 'public.qm_arena_join_public(uuid,text,text,integer,integer,uuid,text,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.qm_arena_join_public(uuid,text,text,integer,integer,uuid,text,text,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.qm_arena_join_public(uuid,text,text,integer,integer,uuid,text,text,text)', 'EXECUTE') then
    raise exception 'RPC masuk Arena mesti terhad kepada service_role.';
  end if;

  if has_table_privilege('authenticated', 'public.qm_quiz_participants', 'SELECT')
    or has_table_privilege('anon', 'public.qm_quiz_participants', 'SELECT')
    or has_function_privilege('anon', 'public.qm_live_join_player(uuid,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.qm_live_join_public(uuid,text,uuid,text,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.qm_solo_start_public(jsonb,jsonb)', 'EXECUTE') then
    raise exception 'Akses terus kepada butiran peserta mesti ditolak.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.qm_certificates'::regclass
      and conname = 'qm_certificates_satu_penerima_chk' and convalidated
  ) or exists (select 1 from public.qm_certificates where num_nonnulls(participant_id, quiz_participant_id) <> 1) then
    raise exception 'Kekangan penerima mesti disahkan pada semua baris, termasuk sijil lama.';
  end if;

  insert into auth.users (id, email, aud, role) values
    (v_owner, 'owner-kz-pq@example.invalid', 'authenticated', 'authenticated'),
    (v_other, 'other-kz-pq@example.invalid', 'authenticated', 'authenticated');
  insert into public.qm_classes (id, owner_id, name, color, join_code)
    values (v_class, v_other, 'Kelas KZ-PQ', '#6366f1', 'KZPQ2345'),
      (v_class_lain, v_other, 'Kelas lain', '#6366f1', 'KZPQ2346');
  insert into public.qm_live_quizzes (id, owner_id, title, solo_enabled, solo_code, collect_phone)
    values (v_quiz, v_owner, 'Kuiz KZ-PQ', true, 'KZPQ23', true);
  insert into public.qm_live_sessions (id, quiz_id, host_id, code, status)
    values (v_session, v_quiz, v_owner, 'KZPQ24', 'asking');

  foreach v_view in array array['list', 'map', 'pulau', 'hantu'] loop
    v_bil := v_bil + 1;
    insert into public.qm_arena_sessions (id, quiz_id, host_id, code, mode, view)
    values (gen_random_uuid(), v_quiz, v_owner, 'PQARE' || (v_bil + 1), 'freestyle', v_view);
  end loop;
  select id into strict v_arena from public.qm_arena_sessions where quiz_id = v_quiz and view = 'pulau';

  set local role service_role;

  begin
    perform public.qm_arena_join_public(v_arena, 'Rosak', 'gagal', 0, null, null, 'Rosak', 'invalid', null);
    raise exception 'Kemasukan Arena dengan e-mel rosak mesti gagal.';
  exception when check_violation then
    if exists (select 1 from public.qm_arena_players where session_id = v_arena) then
      raise exception 'Pemain Arena tidak digulung semula.';
    end if;
  end;

  for v_arena in select id from public.qm_arena_sessions where quiz_id = v_quiz loop
    select player_id into strict v_arena_player from public.qm_arena_join_public(
      v_arena, 'Tetamu Arena', v_arena::text, 2, null, null,
      'Tetamu Arena Nama Panjang', 'arena@example.invalid', '+60123456789');
    update public.qm_arena_players set score = 75 where id = v_arena_player;
  end loop;

  if (select count(*) from public.qm_quiz_participants qp
      join public.qm_arena_players p on p.id = qp.arena_player_id
      where qp.quiz_id = v_quiz and qp.mode = 'arena' and p.score = 75
        and qp.full_name = 'Tetamu Arena Nama Panjang' and qp.phone = '+60123456789') <> 4 then
    raise exception 'Butiran dan markah empat paparan Arena mesti dipautkan.';
  end if;

  select id into strict v_arena from public.qm_arena_sessions where quiz_id = v_quiz and view = 'pulau';
  select player_id into strict v_arena_player from public.qm_arena_join_public(
    v_arena, 'Akaun Arena', 'akaun-arena', 0, null, v_owner, 'Nama Akaun', 'owner-kz-pq@example.invalid', null);
  select player_id into strict v_arena_resume from public.qm_arena_join_public(
    v_arena, 'Nama Lain', 'token-lain', 0, null, v_owner, 'Nama Lain', 'owner-kz-pq@example.invalid', null);
  if v_arena_player <> v_arena_resume or not exists (
    select 1 from public.qm_quiz_participants
    where arena_player_id = v_arena_player and user_id = v_owner and full_name = 'Nama Akaun' and phone is null
  ) then
    raise exception 'Kemasukan semula Arena mesti kekalkan butiran asal.';
  end if;


  update public.qm_profiles set suspended = true where id = v_owner;
  begin
    perform public.qm_arena_join_public(v_arena, 'Digantung', 'digantung', 0, null,
      v_owner, 'Nama Akaun', 'owner-kz-pq@example.invalid', null);
    raise exception 'Akaun digantung tidak boleh masuk semula melalui RPC Arena.';
  exception when insufficient_privilege then
    null;
  end;
  update public.qm_profiles set suspended = false where id = v_owner;

  update public.qm_arena_sessions set status = 'ended' where id = v_arena;
  begin
    perform public.qm_arena_join_public(v_arena, 'Lewat', 'lewat', 0, null, null, 'Lewat', 'late@example.invalid', null);
    raise exception 'Kemasukan Arena selepas sesi tamat mesti ditolak.';
  exception when sqlstate 'LV004' then
    null;
  end;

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
    or not exists (select 1 from public.qm_quiz_participants where player_id = v_player and user_id = v_owner and phone is null) then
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

  insert into public.qm_quiz_participants (quiz_id, solo_run_id, mode, full_name, email)
    values (v_quiz, v_run, 'solo', 'Nama Pengganti', 'resume@example.invalid')
    on conflict (solo_run_id) do nothing;
  select id into strict v_peserta_kuiz from public.qm_quiz_participants
    where solo_run_id = v_run and mode = 'solo' and email = 'guest@example.invalid' and phone is null;

  reset role;

  insert into public.qm_certificate_templates (id, class_id, title)
    values (v_template, v_class, 'Sijil KZ-PQ');
  insert into public.qm_certificates (template_id, class_id, quiz_participant_id,
    name_snapshot, program_snapshot, code, pdf_path)
    select v_template, v_class, id, full_name, 'Kuiz KZ-PQ', 'KZPQ234567', 'ujian.pdf'
    from public.qm_quiz_participants where solo_run_id = v_run
      and full_name = 'Tetamu Nama Panjang Solo' and mode = 'solo'
    returning id into strict v_certificate;

  insert into public.qm_certificates (template_id, class_id, participant_id,
    name_snapshot, program_snapshot, code)
    values (v_template, v_class, v_owner, 'Nama Akaun', 'Kelas KZ-PQ', 'KZPQ234568')
    returning id into v_sijil_kelas;

  begin
    insert into public.qm_certificates (template_id, class_id, name_snapshot, program_snapshot, code)
      values (v_template, v_class, 'Nama', 'Kuiz KZ-PQ', 'KZPQ234569');
    raise exception 'Sijil tanpa penerima mesti ditolak.';
  exception when check_violation then null;
  end;
  begin
    insert into public.qm_certificates (template_id, class_id, participant_id,
      quiz_participant_id, name_snapshot, program_snapshot, code)
      values (v_template, v_class, v_other, v_peserta_kuiz, 'Nama', 'Kuiz KZ-PQ', 'KZPQ234569');
    raise exception 'Sijil dengan dua penerima mesti ditolak.';
  exception when check_violation then null;
  end;
  begin
    update public.qm_certificates set participant_id = v_other where id = v_sijil_kelas;
    raise exception 'Pertukaran peserta kelas mesti ditolak.';
  exception when check_violation then null;
  end;
  begin
    update public.qm_certificates set quiz_participant_id = v_peserta_kuiz, participant_id = null
      where id = v_sijil_kelas;
    raise exception 'Pertukaran penerima kelas kepada peserta kuiz mesti ditolak.';
  exception when check_violation then null;
  end;
  select id into strict v_peserta_live from public.qm_quiz_participants where player_id = v_player;
  begin
    update public.qm_certificates set quiz_participant_id = v_peserta_live where id = v_certificate;
    raise exception 'Pertukaran peserta kuiz mesti ditolak.';
  exception when check_violation then null;
  end;
  begin
    update public.qm_certificates set class_id = v_class_lain where id = v_certificate;
    raise exception 'Pertukaran kelas sijil mesti ditolak.';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  if exists (select 1 from public.qm_certificate_email_targets(v_class, 200, array[v_certificate])) then
    raise exception 'Pemilik templat tidak boleh memperoleh e-mel peserta kuiz orang lain.';
  end if;

  begin
    perform public.qm_revoke_certificate(v_certificate, 'Cubaan pendidik kelas templat');
    raise exception 'Pembatalan oleh bukan pemilik kuiz mesti ditolak.';
  exception when raise_exception then
    if sqlerrm <> 'Only the quiz owner or an active admin can revoke this certificate.' then raise; end if;
  end;
  perform public.qm_revoke_certificate(v_sijil_kelas, 'Pembatalan sijil kelas');

  update public.qm_classes set owner_id = v_owner where id = v_class;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  if exists (select 1 from public.qm_certificate_email_targets(v_class)) or not exists (
    select 1 from public.qm_certificate_email_targets(v_class, 200, array[v_certificate])
    where email = 'guest@example.invalid'
  ) then
    raise exception 'E-mel sijil kuiz memerlukan pemilik dan ID sijil.';
  end if;
  update public.qm_profiles set suspended = true where id = v_owner;
  begin
    perform public.qm_certificate_email_targets(v_class, 200, array[v_certificate]);
    raise exception 'Pemilik yang digantung tidak boleh membaca sasaran e-mel.';
  exception when raise_exception then
    if sqlerrm <> 'Only the class educator can send certificate emails.' then raise; end if;
  end;
  update public.qm_profiles set suspended = false where id = v_owner;

  -- Kebenaran membatalkan sijil kuiz tidak bergantung pada kelas templat.
  update public.qm_classes set owner_id = v_other where id = v_class;
  perform public.qm_revoke_certificate(v_certificate, 'Pembatalan pemilik kuiz');
  if not exists (select 1 from public.qm_certificates where id = v_certificate and revoked_at is not null) then
    raise exception 'Pembatalan sijil kuiz tidak disimpan.';
  end if;
  insert into public.qm_certificates (template_id, class_id, quiz_participant_id,
    name_snapshot, program_snapshot, code)
    values (v_template, v_class, v_peserta_kuiz, 'Tetamu', 'Kuiz KZ-PQ', 'KZPQ234570')
    returning id into v_certificate;
  update public.qm_profiles set role = 'admin' where id = v_other;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform public.qm_revoke_certificate(v_certificate, 'Pembatalan admin aktif');
end $$;

rollback;
