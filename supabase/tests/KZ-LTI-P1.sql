-- Jalankan pada skema ujian dengan 0088 dan 0090.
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
  insert into public.qm_hunts (id, class_id, owner_id, title, topic_code, portfolio_individu)
  values (v_hunt, v_class, v_owner, 'Portfolio', v_topik, true),
         (v_disabled, v_class, v_owner, 'Aktiviti biasa', null, false);

  v_counts := array[(select count(*) from public.qm_boards),
    (select count(*) from public.qm_submissions), (select count(*) from public.qm_group_submissions)];

  set local role service_role;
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
      perform public.qm_portfolio_review(v_actor, v_hunt, v_class, v_s.id, 'grade', 75, null);
      raise exception 'Penilai tanpa hak diterima';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.qm_portfolio_review(v_owner, v_hunt, v_class, gen_random_uuid(), 'grade', 75, null);
    raise exception 'Hantaran di luar skop ditemui';
  exception when no_data_found then null;
  end;
  begin
    perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_s.id, 'grade', 101, null);
    raise exception 'Markah melebihi 100 diterima';
  exception when invalid_parameter_value then null;
  end;

  v_s := public.qm_portfolio_review(v_owner, v_hunt, v_class, v_s.id, 'grade', 75, null);
  assert v_s.status = 'graded' and v_s.score = 75 and v_s.graded_by = v_owner;
  assert (select markah = 75 from public.qm_lti_pencapaian_sah(v_member, v_topik));

  v_s := public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Draf dua', null, null);
  assert v_s.status = 'in_review' and v_s.versi = 2 and v_s.score is null
    and v_s.graded_by is null and v_s.graded_at is null;
  assert (select not pending_manual from public.qm_portfolio_submission_history
    where submission_id = v_s.id and versi = 2 and status = 'in_review');
  assert (select markah = 75 from public.qm_lti_pencapaian_sah(v_member, v_topik));

  v_s := public.qm_portfolio_review(v_co, v_hunt, v_class, v_s.id, 'grade', 40, null);
  assert v_s.graded_by = v_co and v_s.score = 40;
  assert (select markah = 40 from public.qm_lti_pencapaian_sah(v_member, v_topik));

  v_s := public.qm_portfolio_review(v_co, v_hunt, v_class, v_s.id, 'revise', null, 'Baiki sumber');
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
    perform public.qm_portfolio_review(v_member, v_hunt, v_class, v_s.id, 'grade', 100, null);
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
    'public.qm_portfolio_review(uuid,uuid,uuid,uuid,text,integer,text)', 'execute');
  assert v_counts = array[(select count(*) from public.qm_boards),
    (select count(*) from public.qm_submissions), (select count(*) from public.qm_group_submissions)];
end;
$$;

rollback;
