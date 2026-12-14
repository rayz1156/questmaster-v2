-- Jalankan pada skema ujian dengan migrasi portfolio P1 dan P2.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_class uuid := gen_random_uuid();
  v_hunt uuid := gen_random_uuid();
  v_status public.qm_hunts.status%type;
  v_old public.qm_portfolio_submissions;
  v_new public.qm_portfolio_submissions;
  v_link text := 'https://example.invalid/' || repeat('a', 2024);
  v_file text := 's5__' || repeat('a', 508);
  v_feedback text := repeat('a', 5000);
begin
  insert into auth.users (id, email)
  select u, 'portfolio-p2-' || u || '@example.invalid'
  from unnest(array[v_owner, v_member]) as x(u);

  insert into public.qm_profiles (id, role, approved, suspended, plan,
    max_classes_owned, max_classes_as_coeducator, max_live_players, max_quizzes_owned)
  select u, case when u = v_owner then 'educator' else 'participant' end,
    true, false, 'pro', 1000000, 1000000, 1000000, 1000000
  from unnest(array[v_owner, v_member]) as x(u)
  on conflict (id) do update set role = excluded.role, approved = true, suspended = false, plan = 'pro';

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner)::text, true);
  insert into public.qm_classes (id, owner_id, name) values (v_class, v_owner, 'Portfolio P2');
  insert into public.qm_class_members (class_id, user_id) values (v_class, v_member);
  insert into public.qm_hunts (id, class_id, owner_id, title, portfolio_individu, status)
  values (v_hunt, v_class, v_owner, 'Portfolio', true, 'draft');

  assert char_length(v_link) = 2048 and char_length(v_file) = 512;
  assert to_regprocedure('public.qm_portfolio_review(uuid,uuid,uuid,uuid,text,int,text)') is null;
  assert not has_function_privilege('authenticated',
    'public.qm_portfolio_review(uuid,uuid,uuid,uuid,text,int,text,int)', 'execute');

  set local role service_role;
  assert (public.qm_portfolio_list(v_member, v_hunt, v_class) ->> 'can_submit')::boolean is false;
  begin
    perform public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Hantaran pertama', null, null);
    raise exception 'Aktiviti draf menerima hantaran pertama';
  exception when sqlstate 'PT423' then null;
  end;
  assert not exists (select 1 from public.qm_portfolio_submissions where hunt_id = v_hunt);

  reset role;
  update public.qm_hunts set status = 'active' where id = v_hunt;
  set local role service_role;
  assert (public.qm_portfolio_list(v_member, v_hunt, v_class) ->> 'can_submit')::boolean;
  v_old := public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Versi satu', v_link, v_file);
  v_old := public.qm_portfolio_review(v_owner, v_hunt, v_class, v_old.id, 'grade', 80, null, v_old.versi);
  assert v_old.status = 'graded' and v_old.score = 80;
  v_new := public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Versi dua', null, null);
  assert v_old.id = v_new.id and v_new.versi = 2 and v_new.status = 'in_review';

  begin
    perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_new.id, 'grade', 50, null, v_old.versi);
    raise exception 'Markah versi lama diterima';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.qm_portfolio_review(v_owner, v_hunt, v_class, v_new.id, 'revise', null, v_feedback || 'b', v_new.versi);
    raise exception 'Maklum balas melebihi had diterima';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.qm_portfolio_submit(v_member, v_hunt, v_class, null, v_link || 'b', null);
    raise exception 'Pautan melebihi had diterima';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.qm_portfolio_submit(v_member, v_hunt, v_class, null, null, v_file || 'b');
    raise exception 'Kod fail melebihi had diterima';
  exception when invalid_parameter_value then null;
  end;
  assert (select versi = 2 and status = 'in_review' and score is null
    from public.qm_portfolio_submissions where id = v_new.id);

  foreach v_status in array array['archived', 'draft'] loop
    reset role;
    update public.qm_hunts set status = v_status where id = v_hunt;
    set local role service_role;
    assert (public.qm_portfolio_list(v_member, v_hunt, v_class) ->> 'can_submit')::boolean is false;
    assert public.qm_portfolio_list(v_member, v_hunt, v_class) #>> '{submission,teks}' = 'Versi dua';
    begin
      perform public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Hantaran semula', null, null);
      raise exception 'Aktiviti % menerima hantaran semula', v_status;
    exception when sqlstate 'PT423' then null;
    end;
  end loop;
  assert (select versi = 2 from public.qm_portfolio_submissions where id = v_new.id);

  reset role;
  update public.qm_hunts set status = 'active' where id = v_hunt;
  update public.qm_classes set ended_at = clock_timestamp() where id = v_class;
  set local role service_role;
  assert not (public.qm_portfolio_list(v_member, v_hunt, v_class) ->> 'can_submit')::boolean;
  begin
    perform public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Kelas tamat', null, null);
    raise exception 'Kelas tamat menerima hantaran';
  exception when sqlstate 'PT423' then null;
  end;

  reset role;
  update public.qm_classes set ended_at = null, is_archived = true where id = v_class;
  set local role service_role;
  begin
    perform public.qm_portfolio_submit(v_member, v_hunt, v_class, 'Kelas diarkib', null, null);
    raise exception 'Kelas diarkib menerima hantaran';
  exception when sqlstate 'PT423' then null;
  end;
  v_new := public.qm_portfolio_review(v_owner, v_hunt, v_class, v_new.id, 'revise', null, v_feedback, v_new.versi);
  assert v_new.status = 'needs_revision' and char_length(v_new.feedback) = 5000;
  assert public.qm_portfolio_list(v_member, v_hunt, v_class) #>> '{submission,status}' = 'needs_revision';
  assert (select count(*) = 4 from public.qm_portfolio_submission_history where submission_id = v_new.id);
end $$;

rollback;
