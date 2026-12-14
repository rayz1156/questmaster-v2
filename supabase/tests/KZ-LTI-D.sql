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

  perform set_config('request.jwt.claim.sub', v_pendidik::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_pendidik)::text, true);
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
  begin
    update public.qm_live_quizzes set topic_code = 'A-' || repeat('B', 63) where id = v_kuiz_kosong;
    raise exception 'Kod 65 aksara diterima';
  exception when check_violation then null;
  end;

  insert into public.qm_solo_runs (id, quiz_id, user_id, nickname, token_hash, question_ids, correct)
  values (v_run, v_kuiz_latihan, v_pelajar, 'Pelajar', v_run::text, v_soalan, 8);
  set local role service_role;
  update public.qm_solo_runs set status = 'finished', finished_at = now() where id = v_run;
  assert (select markah = 80 from public.qm_lti_pencapaian_sah(v_pelajar, v_topik)),
    'service_role mesti boleh menamatkan larian dan membaca markah';
  reset role;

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

  update public.qm_live_quizzes set topic_code = null where id = v_kuiz_latihan;
  assert (select topic_code is null from public.qm_live_quizzes where id = v_kuiz_latihan);
  update public.qm_live_quizzes set topic_code = v_topik where id = v_kuiz_kosong;
  update public.qm_hunts set topic_code = null where id = v_aktiviti_latihan;
  assert (select topic_code is null from public.qm_hunts where id = v_aktiviti_latihan);
end;
$$;

do $$
declare
  v_peranan text;
  v_jadual text;
  v_hak text;
  v_fungsi text;
begin
  foreach v_peranan in array array['anon', 'authenticated', 'service_role'] loop
    foreach v_jadual in array array['public.topic_achievements', 'public.topic_code_settings'] loop
      foreach v_hak in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
        assert has_table_privilege(v_peranan, v_jadual, v_hak) = (
          v_peranan = 'service_role' and (v_hak = 'SELECT'
            or (v_jadual = 'public.topic_code_settings' and v_hak in ('INSERT', 'UPDATE', 'DELETE')))
        ), format('Hak jadual salah: %s %s %s', v_peranan, v_jadual, v_hak);
      end loop;
    end loop;
    foreach v_fungsi in array array[
      'public.qm_lti_boleh_sunting_kod_topik(uuid)', 'public.qm_lti_pagar_kod_topik()',
      'public.qm_lti_kemas_pencapaian(uuid,text,integer,uuid,uuid,text)',
      'public.qm_lti_pencapaian_sah(uuid,text)', 'public.qm_lti_rekod_solo_selesai()',
      'public.qm_lti_isi_pencapaian_lama()'
    ] loop
      assert has_function_privilege(v_peranan, v_fungsi, 'EXECUTE') = (
        (v_peranan = 'service_role' and v_fungsi in (
          'public.qm_lti_kemas_pencapaian(uuid,text,integer,uuid,uuid,text)', 'public.qm_lti_pencapaian_sah(uuid,text)'
        )) or (v_peranan = 'authenticated' and v_fungsi = 'public.qm_lti_boleh_sunting_kod_topik(uuid)')
      ), format('Hak fungsi salah: %s %s', v_peranan, v_fungsi);
    end loop;
  end loop;

  set local role anon;
  begin
    perform * from public.topic_achievements;
    raise exception 'anon dapat membaca pencapaian';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$$;

do $$
declare
  v_pemilik uuid := gen_random_uuid();
  v_ko uuid := gen_random_uuid();
  v_peserta uuid := gen_random_uuid();
  v_belum_lulus uuid := gen_random_uuid();
  v_kelas uuid := gen_random_uuid();
  v_kelas_peserta uuid := gen_random_uuid();
  v_kuiz uuid := gen_random_uuid();
  v_kuiz_peserta uuid := gen_random_uuid();
  v_kuiz_tarikh_lama uuid := gen_random_uuid();
  v_hunt uuid := gen_random_uuid();
  v_run_peserta uuid := gen_random_uuid();
  v_run_kelas uuid := gen_random_uuid();
  v_run_kuiz uuid := gen_random_uuid();
  v_run_pemilik_tidak_lulus uuid := gen_random_uuid();
  v_soalan uuid[] := array[gen_random_uuid()];
  v_pengguna uuid;
  v_jadual text;
  v_id uuid;
  v_kod text;
begin
  insert into auth.users (id, email)
  select id, 'kz-lti-d-' || id || '@example.invalid'
  from unnest(array[v_pemilik, v_ko, v_peserta, v_belum_lulus]) as u(id);
  insert into public.qm_profiles (id, role, approved, plan, max_classes_owned, max_classes_as_coeducator,
    max_live_players, max_quizzes_owned)
  values
    (v_pemilik, 'educator', true, 'pro', 1000000, 1000000, 1000000, 1000000),
    (v_ko, 'educator', true, 'pro', 1000000, 1000000, 1000000, 1000000),
    (v_peserta, 'participant', true, 'free', 1000000, 1000000, 1000000, 1000000),
    (v_belum_lulus, 'educator', false, 'free', 1000000, 1000000, 1000000, 1000000)
  on conflict (id) do update set role = excluded.role, approved = excluded.approved;
  insert into public.qm_classes (id, owner_id, name) values
    (v_kelas, v_pemilik, 'Kelas disahkan'), (v_kelas_peserta, v_peserta, 'Kelas peserta');
  insert into public.qm_class_educators (class_id, educator_id, role, accepted_at)
  values
    (v_kelas, v_ko, 'co_creator', now()),
    (v_kelas, v_belum_lulus, 'co_creator', now());

  foreach v_pengguna in array array[v_peserta, v_belum_lulus] loop
    perform set_config('request.jwt.claim.sub', v_pengguna::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_pengguna)::text, true);
    set local role authenticated;
    assert not public.qm_lti_boleh_sunting_kod_topik(v_kelas);
    assert not public.qm_lti_boleh_sunting_kod_topik(v_kelas_peserta);
    begin
      insert into public.qm_live_quizzes (class_id, owner_id, title, topic_code)
      values (v_kelas, v_pengguna, 'Kuiz tanpa kebenaran', 'UJIAN-100');
      raise exception 'Pengguna tanpa kebenaran boleh menetapkan kod';
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  perform set_config('request.jwt.claim.sub', v_peserta::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_peserta)::text, true);
  set local role authenticated;
  begin
    insert into public.qm_live_quizzes (owner_id, title, topic_code)
    values (v_peserta, 'Kuiz peribadi', 'UJIAN-100');
    raise exception 'Kod pada kuiz peribadi diterima';
  exception when check_violation then null;
  end;
  begin
    insert into public.qm_hunts (class_id, owner_id, title, topic_code)
    values (v_kelas_peserta, v_peserta, 'Aktiviti peserta', 'UJIAN-100');
    raise exception 'Peserta boleh menetapkan kod aktiviti dalam kelas sendiri';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.qm_lti_kemas_pencapaian(v_peserta, 'UJIAN-100', 100, v_kelas_peserta, v_kuiz_peserta, 'quiz');
    raise exception 'Peserta boleh menulis markah 100 terus';
  exception when insufficient_privilege then null;
  end;
  insert into public.qm_live_quizzes (id, class_id, owner_id, title)
  values (v_kuiz_peserta, v_kelas_peserta, v_peserta, 'Kuiz peserta tanpa kod');
  reset role;

  perform set_config('request.jwt.claim.sub', v_ko::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_ko)::text, true);
  set local role authenticated;
  assert public.qm_lti_boleh_sunting_kod_topik(v_kelas);
  insert into public.qm_live_quizzes (id, class_id, owner_id, title, topic_code)
  values (v_kuiz, v_kelas, v_ko, 'Kuiz ko-pendidik', 'UJIAN-100');
  insert into public.qm_hunts (id, class_id, owner_id, title, topic_code)
  values (v_hunt, v_kelas, v_ko, 'Aktiviti ko-pendidik', 'UJIAN-100');
  reset role;

  delete from public.qm_class_educators where class_id = v_kelas and educator_id = v_ko;
  set local role authenticated;
  assert not public.qm_lti_boleh_sunting_kod_topik(v_kelas);
  for v_jadual, v_id in select * from (values ('qm_live_quizzes', v_kuiz), ('qm_hunts', v_hunt)) as t(jadual, id)
  loop
    foreach v_kod in array array['UJIAN-BARU', null] loop
      begin
        execute format('update public.%I set topic_code = $1 where id = $2', v_jadual) using v_kod, v_id;
        raise exception 'Bekas ko-pendidik boleh mengubah atau mengosongkan kod dalam %', v_jadual;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end loop;
  reset role;

  -- Kod lama daripada kelas yang pemiliknya kehilangan kelulusan turut ditapis.
  perform set_config('request.jwt.claim.sub', v_pemilik::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_pemilik)::text, true);
  insert into public.qm_live_quizzes (id, class_id, owner_id, title, topic_code)
  values (v_kuiz_tarikh_lama, v_kelas, v_pemilik, 'Kuiz penapis', 'UJIAN-LAMA');
  insert into public.qm_solo_runs (id, quiz_id, user_id, nickname, token_hash, question_ids, correct)
  values
    (v_run_peserta, v_kuiz_peserta, v_peserta, 'Peserta', v_run_peserta::text, v_soalan, 1),
    (v_run_kelas, v_kuiz, v_pemilik, 'Pemilik kelas', v_run_kelas::text, v_soalan, 1),
    (v_run_kuiz, v_kuiz, v_ko, 'Pemilik kuiz', v_run_kuiz::text, v_soalan, 1),
    (v_run_pemilik_tidak_lulus, v_kuiz_tarikh_lama, v_peserta, 'Peserta', v_run_pemilik_tidak_lulus::text, v_soalan, 1);
  update public.qm_solo_runs set status = 'finished'
  where id in (v_run_peserta, v_run_kelas, v_run_kuiz);
  perform public.qm_lti_isi_pencapaian_lama();
  assert not exists (
    select 1 from public.topic_achievements where kuizen_user_id in (v_peserta, v_pemilik, v_ko)
  ), 'Pemilik kelas atau kuiz tidak boleh memperoleh markah daripada kuiz sendiri';
  update public.qm_profiles set approved = false where id = v_pemilik;
  update public.qm_solo_runs set status = 'finished'
  where id = v_run_pemilik_tidak_lulus;
  assert not exists (
    select 1 from public.topic_achievements where kuizen_user_id in (v_peserta, v_pemilik, v_ko)
  ), 'Pencetus tidak boleh merekodkan markah 100 daripada sumber tidak layak';
  perform public.qm_lti_isi_pencapaian_lama();
  assert not exists (
    select 1 from public.topic_achievements where kuizen_user_id in (v_peserta, v_pemilik, v_ko)
  ), 'Pengisian lama tidak boleh merekodkan markah 100 daripada sumber tidak layak';
end;
$$;

rollback;
