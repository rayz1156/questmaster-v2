-- Jalankan pada skema ujian dengan 0088, 0090, 0091 dan 0092.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_co uuid := gen_random_uuid();
  v_pending uuid := gen_random_uuid();
  v_outside uuid := gen_random_uuid();
  v_class uuid := gen_random_uuid();
  v_class_other uuid := gen_random_uuid();
  v_hunt uuid := gen_random_uuid();
  v_disabled uuid := gen_random_uuid();
  v_topik text := 'TEST-PF1-' || upper(replace(gen_random_uuid()::text, '-', ''));
  v_quiz_topik text := 'TEST-QZ-' || upper(replace(gen_random_uuid()::text, '-', ''));
  v_s public.qm_portfolio_submissions;
  v_actor uuid;
  v_other_s public.qm_portfolio_submissions;
  v_counts bigint[];
begin
  insert into auth.users (id, email)
  select u, 'portfolio-' || u || '@example.invalid'
  from unnest(array[v_owner,v_member,v_other,v_co,v_pending,v_outside]) as x(u);

  insert into public.qm_profiles (id, role, approved, suspended, plan,
    max_classes_owned, max_classes_as_coeducator, max_live_players, max_quizzes_owned)
  select u, case when u in (v_member, v_other) then 'participant' else 'educator' end,
    true, false, 'pro', 1000000, 1000000, 1000000, 1000000
  from unnest(array[v_owner,v_member,v_other,v_co,v_pending,v_outside]) as x(u)
  on conflict (id) do update set role = excluded.role, approved = true, suspended = false, plan = 'pro';

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner)::text, true);
  insert into public.qm_classes (id, owner_id, name)
  values (v_class, v_owner, 'Portfolio P1'), (v_class_other, v_outside, 'Kelas lain P1');
  insert into public.qm_class_educators (class_id, educator_id, role, accepted_at)
  values (v_class, v_co, 'co_creator', now()), (v_class, v_pending, 'co_creator', null);
  insert into public.qm_class_members (class_id, user_id)
  values (v_class, v_member), (v_class, v_other);
  insert into public.qm_hunts (id, class_id, owner_id, title, topic_code, portfolio_individu, status)
  values (v_hunt, v_class, v_owner, 'Portfolio', v_topik, true, 'active'),
         (v_disabled, v_class, v_owner, 'Aktiviti biasa', null, false, 'active');

  insert into public.qm_portfolio_fail_terlindung (file_code) values ('s5__lamauji');
  v_counts := array[(select count(*) from public.qm_boards),
    (select count(*) from public.qm_submissions), (select count(*) from public.qm_group_submissions)];

  set local role service_role;
  perform id from public.qm_file_usage where file_code = 's5__lamauji'
    and uploaded_by = v_member and class_id = v_class;
  assert public.qm_portfolio_fail_lama('s5__lamauji');
  assert not public.qm_portfolio_fail_lama('s5__lain');
  assert not has_function_privilege('anon', 'public.qm_portfolio_fail_lama(text)', 'execute');

  v_s := public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Draf satu', null, null);
  v_other_s := public.qm_portfolio_submit(v_other, v_hunt, v_class, null, 'https://example.invalid', null);
  assert v_s.status = 'in_review' and v_s.versi = 1 and v_s.id <> v_other_s.id;
  assert (public.qm_portfolio_list(v_member, v_hunt, v_class) #>> '{submission,id}')::uuid = v_s.id;
  assert (public.qm_portfolio_list(v_other, v_hunt, v_class) #>> '{submission,id}')::uuid = v_other_s.id;
  assert jsonb_array_length(public.qm_portfolio_list(v_owner, v_hunt, v_class) -> 'submissions') = 2;
  begin
    perform public.qm_portfolio_list(v_pending, v_hunt, v_class);
    raise exception 'Jemputan belum diterima dapat membaca hantaran';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) = 1 and bool_and(pending_manual)
    from public.qm_portfolio_submission_history where submission_id = v_s.id);

  begin
    perform public.qm_portfolio_submit(v_outside, v_hunt, v_class, 'Draf', null, null);
    raise exception 'Orang luar diterima';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.qm_portfolio_submit(v_member, v_disabled, v_class, 'Draf', null, null);
    raise exception 'Portfolio yang dimatikan diterima';
  exception when insufficient_privilege then null;
  end;

  for v_actor in select unnest(array[v_member, v_other, v_pending, v_outside]) loop
    begin
      perform public.qm_portfolio_review(v_actor, v_hunt, v_class, v_s.id, 'grade', 75, null, v_s.versi);
      raise exception 'Penilai tanpa hak diterima';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.qm_portfolio_review(v_owner, v_hunt, v_class, gen_random_uuid(), 'grade', 75, null, 1);
    raise exception 'Hantaran di luar skop ditemui';
  exception when no_data_found then null;
  end;
  begin
    perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_s.id, 'grade', 101, null, v_s.versi);
    raise exception 'Markah melebihi 100 diterima';
  exception when invalid_parameter_value then null;
  end;

  v_s := public.qm_portfolio_review(v_owner, v_hunt, v_class, v_s.id, 'grade', 75, null, v_s.versi);
  assert v_s.status = 'graded' and v_s.score = 75 and v_s.graded_by = v_owner;
  assert (select markah = 75 from public.qm_lti_pencapaian_sah(v_member, v_topik));

  v_s := public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Draf dua', null, null);
  assert v_s.status = 'in_review' and v_s.versi = 2 and v_s.score is null
    and v_s.graded_by is null and v_s.graded_at is null;
  assert (select not pending_manual from public.qm_portfolio_submission_history
    where submission_id = v_s.id and versi = 2 and status = 'in_review');
  assert (select markah = 75 from public.qm_lti_pencapaian_sah(v_member, v_topik));

  v_s := public.qm_portfolio_review(v_co, v_hunt, v_class, v_s.id, 'grade', 40, null, v_s.versi);
  assert v_s.graded_by = v_co and v_s.score = 40;
  assert (select markah = 40 from public.qm_lti_pencapaian_sah(v_member, v_topik));

  v_s := public.qm_portfolio_review(v_co, v_hunt, v_class, v_s.id, 'revise', null, 'Baiki sumber', v_s.versi);
  assert v_s.status = 'needs_revision' and v_s.feedback = 'Baiki sumber';
  v_s := public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Draf tiga', null, null);
  assert v_s.versi = 3 and v_s.status = 'in_review' and v_s.score is null;
  assert (select count(*) = 6 and count(*) filter (where pending_manual) = 3
    from public.qm_portfolio_submission_history where submission_id = v_s.id);

  perform public.qm_lti_kemas_pencapaian(v_member, v_quiz_topik, 80, v_class, v_hunt, 'quiz');
  perform public.qm_lti_kemas_pencapaian(v_member, v_quiz_topik, 30, v_class_other, v_hunt, 'quiz');
  assert (select markah = 80 from public.qm_lti_pencapaian_sah(v_member, v_quiz_topik));
  reset role;

  update public.qm_class_educators set accepted_at = null where class_id = v_class and educator_id = v_co;
  assert public.qm_portfolio_role(v_co, v_hunt, v_class) is null;
  update public.qm_profiles set role = 'educator' where id = v_member;
  insert into public.qm_class_educators (class_id, educator_id, role, accepted_at)
  values (v_class, v_member, 'co_creator', now());
  begin
    perform public.qm_portfolio_review(v_member, v_hunt, v_class, v_s.id, 'grade', 100, null, v_s.versi);
    raise exception 'Pendidik dapat menilai diri sendiri';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.qm_portfolio_submissions set status = 'graded' where id = v_s.id;
    raise exception 'Status graded tanpa markah diterima';
  exception when check_violation then null;
  end;
  assert not has_table_privilege('authenticated', 'public.qm_portfolio_submissions', 'select');
  assert not has_table_privilege('anon', 'public.qm_portfolio_submission_history', 'select');
  assert not has_function_privilege('authenticated',
    'public.qm_portfolio_review(uuid,uuid,uuid,uuid,text,integer,text,integer)', 'execute');
  assert v_counts = array[(select count(*) from public.qm_boards),
    (select count(*) from public.qm_submissions), (select count(*) from public.qm_group_submissions)];
end;
$$;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_nonmember uuid := gen_random_uuid();
  v_class uuid := gen_random_uuid();
  v_class2 uuid := gen_random_uuid();
  v_hunt uuid := gen_random_uuid();
  v_hunt_sama uuid := gen_random_uuid();
  v_hunt2 uuid := gen_random_uuid();
  v_a public.qm_portfolio_submissions;
  v_b public.qm_portfolio_submissions;
  v_target uuid;
begin
  insert into auth.users (id, email)
  select u, 'qa-' || u || '@example.invalid' from unnest(array[v_owner,v_member,v_nonmember]) as x(u);
  insert into public.qm_profiles (id, role, approved, suspended, plan,
    max_classes_owned, max_classes_as_coeducator, max_live_players, max_quizzes_owned)
  select u, case when u = v_owner then 'educator' else 'participant' end, true, false, 'pro',
    1000000, 1000000, 1000000, 1000000
  from unnest(array[v_owner,v_member,v_nonmember]) as x(u)
  on conflict (id) do update set role = excluded.role, approved = true, suspended = false, plan = 'pro';
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner)::text, true);
  insert into public.qm_classes (id, owner_id, name)
  values (v_class, v_owner, 'QA satu'), (v_class2, v_owner, 'QA dua');
  insert into public.qm_class_members (class_id, user_id)
  values (v_class, v_member), (v_class2, v_member), (v_class2, v_nonmember);
  insert into public.qm_hunts (id, class_id, owner_id, title, portfolio_individu, status)
  values (v_hunt, v_class, v_owner, 'A', true, 'active'), (v_hunt_sama, v_class, v_owner, 'B', true, 'active'),
         (v_hunt2, v_class2, v_owner, 'C', true, 'active');

  set local role service_role;
  -- Peserta berdaftar tetapi bukan ahli kelas ini.
  begin
    perform public.qm_portfolio_submit(v_nonmember, v_hunt, v_class, 'Draf', null, null);
    raise exception 'Peserta bukan ahli kelas dapat menghantar';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.qm_portfolio_list(v_nonmember, v_hunt, v_class);
    raise exception 'Peserta bukan ahli kelas dapat membaca';
  exception when insufficient_privilege then null;
  end;

  -- Hantaran sebenar dari aktiviti lain dan kelas lain (pemilik sama).
  v_a := public.qm_portfolio_submit(v_member, v_hunt_sama, v_class, 'lain aktiviti', null, null);
  v_b := public.qm_portfolio_submit(v_member, v_hunt2, v_class2, 'lain kelas', null, null);
  foreach v_target in array array[v_a.id, v_b.id] loop
    begin
      perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_target, 'grade', 10, null, 1);
      raise exception 'Hantaran sebenar di luar skop dapat dinilai';
    exception when no_data_found then null;
    end;
  end loop;
  reset role;
end;
$$;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_owner_y uuid := gen_random_uuid();
  v_s1 uuid := gen_random_uuid();
  v_class uuid := gen_random_uuid();
  v_class_y uuid := gen_random_uuid();
  v_hunt uuid := gen_random_uuid();
  v_hunt_y uuid := gen_random_uuid();
  v_topik text := 'SEC-REG' || upper(substr(md5(random()::text), 1, 6));
  v_s public.qm_portfolio_submissions;
  v_m int;
  v_quiz uuid := gen_random_uuid();
  v_quiz_topik text := v_topik || '-KUIZ';
  v_y_submission uuid;
  v_x_submission uuid;
begin
  insert into auth.users (id, email)
  select u, 'reg-' || u || '@example.invalid' from unnest(array[v_owner, v_owner_y, v_s1]) x(u);
  insert into public.qm_profiles (id, role, approved, suspended, plan,
    max_classes_owned, max_classes_as_coeducator, max_live_players, max_quizzes_owned)
  select u, case when u = v_s1 then 'participant' else 'educator' end,
    true, false, 'pro', 1000000, 1000000, 1000000, 1000000
  from unnest(array[v_owner, v_owner_y, v_s1]) x(u)
  on conflict (id) do update set role = excluded.role, approved = true, suspended = false, plan = 'pro';

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner)::text, true);
  insert into public.qm_classes (id, owner_id, name) values (v_class, v_owner, 'Kelas X');
  insert into public.qm_class_members (class_id, user_id) values (v_class, v_s1);
  insert into public.qm_hunts (id, class_id, owner_id, title, topic_code, portfolio_individu, status)
  values (v_hunt, v_class, v_owner, 'Portfolio X', v_topik, true, 'active');

  begin
    insert into public.qm_live_quizzes (class_id, owner_id, title, topic_code)
    values (v_class, v_owner, 'Kuiz bercanggah', v_topik);
    raise exception 'Kuiz dapat mengambil kod portfolio dalam kelas sama';
  exception when check_violation then null;
  end;

  insert into public.qm_live_quizzes (id, class_id, owner_id, title, topic_code)
  values (v_quiz, v_class, v_owner, 'Kuiz X', v_quiz_topik);

  begin
    insert into public.qm_hunts (class_id, owner_id, title, topic_code, portfolio_individu, status)
    values (v_class, v_owner, 'Portfolio bercanggah', v_quiz_topik, true, 'active');
    raise exception 'Portfolio baharu dapat mengambil kod kuiz dalam kelas sama';
  exception when check_violation then null;
  end;
  begin
    update public.qm_hunts set topic_code = v_quiz_topik where id = v_hunt;
    raise exception 'Portfolio dapat mengambil kod kuiz dalam kelas sama';
  exception when check_violation then null;
  end;
  begin
    update public.qm_live_quizzes set topic_code = v_topik where id = v_quiz;
    raise exception 'Kuiz dapat menukar kod kepada kod portfolio dalam kelas sama';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub', v_owner_y::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_y)::text, true);
  insert into public.qm_classes (id, owner_id, name) values (v_class_y, v_owner_y, 'Kelas Y');
  insert into public.qm_class_members (class_id, user_id) values (v_class_y, v_s1);
  insert into public.qm_hunts (id, class_id, owner_id, title, topic_code, portfolio_individu, status)
  values (v_hunt_y, v_class_y, v_owner_y, 'Portfolio Y', v_topik, true, 'active');

  set local role service_role;

  -- Kes A: rekod kuiz lama dengan kod sama kekal 90 selepas portfolio mendapat 40.
  perform public.qm_lti_kemas_pencapaian(v_s1, v_topik, 90, v_class, v_quiz, 'quiz');
  v_s := public.qm_portfolio_submit(v_s1, v_hunt, v_class, 'v1', null, null);
  v_x_submission := v_s.id;
  perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_s.id, 'grade', 40, null, v_s.versi);
  select markah into v_m from public.qm_lti_pencapaian_sah(v_s1, v_topik);
  raise notice 'Kes A: pencapaian=% (dijangka 90)', v_m;
  assert v_m = 90, format('Kes A GAGAL: kuiz 90 diturunkan oleh portfolio kepada %s', v_m);

  -- Kes B: pendidik kelas lain (Y) memberi 0 tidak boleh menurunkan pencapaian.
  v_s := public.qm_portfolio_submit(v_s1, v_hunt_y, v_class_y, 'y1', null, null);
  v_y_submission := v_s.id;
  perform public.qm_portfolio_review(v_owner_y, v_hunt_y, v_class_y, v_s.id, 'grade', 0, null, v_s.versi);
  select markah into v_m from public.qm_lti_pencapaian_sah(v_s1, v_topik);
  raise notice 'Kes B: pencapaian=% (dijangka 90)', v_m;
  assert v_m = 90, format('Kes B GAGAL: pendidik kelas lain menurunkan pencapaian kepada %s', v_m);

  perform public.qm_lti_kemas_pencapaian(v_s1, v_topik, 50, v_class, v_quiz, 'quiz');
  assert (select markah = 90 from public.qm_lti_pencapaian_sah(v_s1, v_topik));

  perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_x_submission, 'grade', 96, null, 1);
  perform public.qm_portfolio_review(v_owner_y, v_hunt_y, v_class_y, v_y_submission, 'grade', 98, null, 1);
  assert (select markah = 98 from public.qm_lti_pencapaian_sah(v_s1, v_topik));

  perform public.qm_portfolio_review(v_owner_y, v_hunt_y, v_class_y, v_y_submission, 'grade', 1, null, 1);
  assert (select markah = 96 from public.qm_lti_pencapaian_sah(v_s1, v_topik));
  assert (select sumber_kelas_id = v_class and sumber_aktiviti_id = v_hunt
    from public.topic_achievements where kuizen_user_id = v_s1 and topic_code = v_topik);

  perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_x_submission, 'grade', 2, null, 1);
  assert (select markah = 90 from public.qm_lti_pencapaian_sah(v_s1, v_topik));
  assert (select sumber_jenis = 'quiz' from public.topic_achievements
    where kuizen_user_id = v_s1 and topic_code = v_topik);
  assert not has_table_privilege('authenticated', 'public.topic_achievement_sources', 'select');

  reset role;
end $$;

rollback;
