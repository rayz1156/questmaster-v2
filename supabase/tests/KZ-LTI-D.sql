-- Jalankan sebagai pemilik migrasi pada skema ujian yang sudah mempunyai 0088.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  v_pendidik uuid := gen_random_uuid();
  v_pelajar uuid := gen_random_uuid();
  v_ujian uuid := gen_random_uuid();
  v_lama uuid := gen_random_uuid();
  v_latihan uuid := gen_random_uuid();
  v_mc uuid := gen_random_uuid();
  v_kuiz_latihan uuid := gen_random_uuid();
  v_kuiz_mc uuid := gen_random_uuid();
  v_kuiz_kosong uuid := gen_random_uuid();
  v_aktiviti_latihan uuid := gen_random_uuid();
  v_aktiviti_mc uuid := gen_random_uuid();
  v_run uuid := gen_random_uuid();
  v_soalan uuid[] := array(select gen_random_uuid() from generate_series(1, 10));
  v_topik text := 'TEST-T01-' || upper(replace(gen_random_uuid()::text, '-', ''));
  v_tarikh_lama timestamptz := now() - interval '31 days';
  v_rekod public.topic_achievements%rowtype;
  v_bilangan bigint;
begin
  insert into auth.users (id, email)
  select pengguna, 'kz-lti-d-' || pengguna || '@example.invalid'
  from unnest(array[v_pendidik, v_pelajar, v_ujian, v_lama]) as u(pengguna);

  insert into public.qm_profiles (
    id, role, approved, plan, max_classes_owned, max_classes_as_coeducator,
    max_live_players, max_quizzes_owned
  )
  values (v_pendidik, 'educator', true, 'pro', 1000000, 1000000, 1000000, 1000000)
  on conflict (id) do update set role = excluded.role, approved = excluded.approved,
    plan = excluded.plan, max_classes_owned = excluded.max_classes_owned,
    max_classes_as_coeducator = excluded.max_classes_as_coeducator,
    max_live_players = excluded.max_live_players, max_quizzes_owned = excluded.max_quizzes_owned;

  insert into public.qm_classes (id, owner_id, name) values
    (v_latihan, v_pendidik, 'Latihan KZ-LTI-D'), (v_mc, v_pendidik, 'MC KZ-LTI-D');
  insert into public.qm_live_quizzes (id, class_id, owner_id, title, topic_code) values
    (v_kuiz_latihan, v_latihan, v_pendidik, 'Kuiz latihan', v_topik),
    (v_kuiz_mc, v_mc, v_pendidik, 'Kuiz MC', v_topik),
    (v_kuiz_kosong, v_latihan, v_pendidik, 'Kuiz tanpa topik', null);
  insert into public.qm_hunts (id, class_id, owner_id, title, topic_code) values
    (v_aktiviti_latihan, v_latihan, v_pendidik, 'Aktiviti latihan', v_topik),
    (v_aktiviti_mc, v_mc, v_pendidik, 'Aktiviti MC', v_topik);

  begin
    update public.qm_live_quizzes set topic_code = v_topik where id = v_kuiz_kosong;
    raise exception 'Pendua kod kuiz dalam satu kelas diterima';
  exception when unique_violation then null;
  end;
  begin
    update public.qm_hunts set class_id = v_latihan where id = v_aktiviti_mc;
    raise exception 'Pendua kod aktiviti dalam satu kelas diterima';
  exception when unique_violation then null;
  end;
  begin
    update public.qm_live_quizzes set topic_code = 'abc' where id = v_kuiz_kosong;
    raise exception 'Kod kuiz abc diterima';
  exception when check_violation then null;
  end;
  begin
    update public.qm_hunts set topic_code = 'T01' where id = v_aktiviti_mc;
    raise exception 'Kod aktiviti T01 diterima';
  exception when check_violation then null;
  end;

  insert into public.qm_solo_runs (id, quiz_id, user_id, nickname, token_hash, question_ids, correct)
  values (v_run, v_kuiz_latihan, v_pelajar, 'Pelajar', v_run::text, v_soalan, 8);
  update public.qm_solo_runs set status = 'finished', finished_at = now() where id = v_run;

  select * into v_rekod from public.topic_achievements
  where kuizen_user_id = v_pelajar and topic_code = v_topik;
  assert found and v_rekod.markah_terbaik = 80 and v_rekod.sumber_jenis = 'quiz'
    and v_rekod.sumber_aktiviti_id = v_kuiz_latihan, '8/10 mesti menghasilkan 80';

  v_run := gen_random_uuid();
  insert into public.qm_solo_runs (id, quiz_id, user_id, nickname, token_hash, question_ids, correct)
  values (v_run, v_kuiz_mc, v_pelajar, 'Pelajar', v_run::text, v_soalan, 6);
  update public.qm_solo_runs set status = 'finished', finished_at = now() where id = v_run;

  select * into v_rekod from public.topic_achievements
  where kuizen_user_id = v_pelajar and topic_code = v_topik;
  assert found and v_rekod.markah_terbaik = 80 and v_rekod.sumber_kelas_id = v_latihan,
    'Markah lebih rendah tidak menggantikan rekod atau sumber asal';

  v_run := gen_random_uuid();
  insert into public.qm_solo_runs (id, quiz_id, user_id, nickname, token_hash, question_ids, correct)
  values (v_run, v_kuiz_mc, v_pelajar, 'Pelajar', v_run::text, v_soalan, 9);
  update public.qm_solo_runs set status = 'finished', finished_at = now() where id = v_run;
  update public.qm_solo_runs set status = 'finished', correct = 10 where id = v_run;
  update public.qm_solo_runs set correct = 9 where id = v_run;

  select * into v_rekod from public.topic_achievements
  where kuizen_user_id = v_pelajar and topic_code = v_topik;
  assert found and v_rekod.markah_terbaik = 90 and v_rekod.sumber_kelas_id = v_mc,
    '9/10 di kelas MC mesti mengemas rekod tunggal; kemas kini status sama diabaikan';

  perform public.qm_lti_kemas_pencapaian(v_pelajar, v_topik, 90, v_latihan, v_aktiviti_latihan, 'portfolio');
  assert (select sumber_jenis = 'quiz' and sumber_kelas_id = v_mc
    from public.topic_achievements where kuizen_user_id = v_pelajar and topic_code = v_topik),
    'Markah seri tidak menggantikan rekod';

  with baharu as (
    insert into public.qm_solo_runs (
      quiz_id, user_id, nickname, token_hash, question_ids, correct, test_mode, measure_point
    ) values
      (v_kuiz_latihan, null, 'Tetamu', gen_random_uuid()::text, v_soalan, 10, false, null),
      (v_kuiz_latihan, v_ujian, 'Mod ujian', gen_random_uuid()::text, v_soalan, 10, true, 'T3'),
      (v_kuiz_kosong, v_ujian, 'Tanpa kod', gen_random_uuid()::text, v_soalan, 10, false, null),
      (v_kuiz_mc, v_ujian, 'Skor rosak', gen_random_uuid()::text, v_soalan, 11, false, null)
    returning id
  )
  select array_agg(id) into v_soalan from baharu;
  update public.qm_solo_runs set status = 'finished', finished_at = now() where id = any(v_soalan);
  get diagnostics v_bilangan = row_count;
  assert v_bilangan = 4, 'Kegagalan pencapaian tidak menyekat penamatan larian';
  assert (select count(*) = 1 from public.topic_achievements where topic_code = v_topik)
    and not exists (select 1 from public.topic_achievements where kuizen_user_id = v_ujian),
    'Tetamu, mod ujian, kuiz tanpa kod dan skor rosak tidak menghasilkan rekod';

  v_soalan := array(select gen_random_uuid() from generate_series(1, 10));
  insert into public.qm_solo_runs (
    quiz_id, user_id, nickname, token_hash, question_ids, correct, status, finished_at
  ) values
    (v_kuiz_latihan, v_lama, 'Larian lama', gen_random_uuid()::text, v_soalan, 7, 'finished', v_tarikh_lama),
    (v_kuiz_mc, v_lama, 'Markah rendah', gen_random_uuid()::text, v_soalan, 5, 'finished', now());
  assert not exists (select 1 from public.topic_achievements where kuizen_user_id = v_lama),
    'Sisipan larian selesai tidak menghidupkan pencetus kemas kini';

  perform public.qm_lti_isi_pencapaian_lama();
  assert (select count(*) = 2 from public.topic_achievements where topic_code = v_topik),
    'Pengisian lama mesti menyimpan satu rekod setiap pengguna dan topik';
  assert not exists (select 1 from public.topic_achievements where kuizen_user_id = v_ujian),
    'Pengisian lama mesti mengecualikan mod ujian, kuiz tanpa kod dan markah rosak';
  assert (select markah = 70 and dicapai_pada = v_tarikh_lama
    from public.qm_lti_pencapaian_sah(v_lama, v_topik)),
    'Tiada tetapan tempoh bermakna pencapaian lama masih sah pada tarikh asal';

  insert into public.topic_code_settings (topic_code, tempoh_sah_hari, dikemas_oleh)
  values (v_topik, 30, v_pendidik);
  assert not exists (select 1 from public.qm_lti_pencapaian_sah(v_lama, v_topik)),
    'Rekod berusia 31 hari mesti luput selepas 30 hari';
  assert (select markah = 90 from public.qm_lti_pencapaian_sah(v_pelajar, v_topik)),
    'Rekod baharu mesti masih sah';
  update public.topic_code_settings set tempoh_sah_hari = null where topic_code = v_topik;
  assert (select markah = 70 from public.qm_lti_pencapaian_sah(v_lama, v_topik)),
    'Tetapan NULL juga bermakna tiada had';

  perform public.qm_lti_isi_pencapaian_lama();
  assert (select count(*) = 2 from public.topic_achievements where topic_code = v_topik)
    and (select markah = 70 and dicapai_pada = v_tarikh_lama
      from public.qm_lti_pencapaian_sah(v_lama, v_topik)),
    'Pengisian kali kedua tidak mengubah kiraan atau tarikh';

  assert not has_table_privilege('authenticated', 'public.topic_achievements', 'INSERT, UPDATE')
    and not has_table_privilege('anon', 'public.topic_code_settings', 'SELECT')
    and not has_function_privilege('authenticated',
      'public.qm_lti_kemas_pencapaian(uuid,text,integer,uuid,uuid,text)', 'EXECUTE')
    and has_function_privilege('service_role',
      'public.qm_lti_kemas_pencapaian(uuid,text,integer,uuid,uuid,text)', 'EXECUTE'),
    'Jadual dan fungsi dalaman mesti berpagar';
end;
$$;

rollback;
