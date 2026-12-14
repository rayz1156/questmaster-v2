BEGIN;

DO $ujian$
DECLARE
  v_admin uuid := gen_random_uuid();
  v_pemilik uuid := gen_random_uuid();
  v_pendidik uuid := gen_random_uuid();
  v_jemput uuid := gen_random_uuid();
  v_peserta uuid := gen_random_uuid();
  v_lain uuid := gen_random_uuid();
  v_kelas uuid := gen_random_uuid();
  v_kelas_lain uuid := gen_random_uuid();
  v_platform uuid;
  v_konteks uuid := gen_random_uuid();
  v_belum uuid := gen_random_uuid();
  v_versi timestamptz;
  v_urls jsonb := '{"issuer":"https://g1-moodle.example.test","client_id":"g1","deployment_ids":["d"],
    "auth_login_url":"https://g1-moodle.example.test/login","auth_token_url":"https://g1-moodle.example.test/token",
    "jwks_url":"https://g1-moodle.example.test/jwks","status":"aktif"}';
BEGIN
  INSERT INTO auth.users(id, email)
  SELECT id, id::text || '@g1.example.test'
  FROM unnest(ARRAY[v_admin, v_pemilik, v_pendidik, v_jemput, v_peserta, v_lain]) id;
  UPDATE public.qm_profiles SET role = 'educator', approved = true
    WHERE id IN (v_pemilik, v_pendidik, v_jemput, v_lain);
  UPDATE public.qm_profiles SET role = 'admin', approved = true WHERE id = v_admin;

  INSERT INTO public.qm_classes(id, owner_id, name)
  VALUES (v_kelas, v_pemilik, 'G1 kelas'), (v_kelas_lain, v_lain, 'G1 kelas lain');
  INSERT INTO public.qm_class_educators(class_id, educator_id, role, accepted_at)
  VALUES (v_kelas, v_pendidik, 'co_creator', now()), (v_kelas, v_jemput, 'co_creator', NULL);

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin)::text, true);
  INSERT INTO public.qm_live_quizzes(class_id, owner_id, title, topic_code)
  VALUES (v_kelas, v_pemilik, 'G1', 'TEST-Q1'), (v_kelas_lain, v_lain, 'G1 lain', 'TEST-Q1');

  SET LOCAL ROLE service_role;
  BEGIN
    PERFORM public.qm_lti_admin_platform(v_peserta, NULL, v_urls, NULL, NULL);
    RAISE EXCEPTION 'Peranan perkhidmatan tidak boleh menamakan peserta sebagai pentadbir';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  v_platform := public.qm_lti_admin_platform(v_admin, NULL, v_urls, NULL, NULL);
  ASSERT (SELECT status = 'menunggu' FROM public.lti_platforms WHERE id = v_platform);
  SELECT dikemas_pada INTO v_versi FROM public.lti_platforms WHERE id = v_platform;
  PERFORM public.qm_lti_admin_platform(v_admin, v_platform, v_urls, v_versi, ARRAY['d']);
  ASSERT (SELECT status = 'aktif' FROM public.lti_platforms WHERE id = v_platform);
  BEGIN
    PERFORM public.qm_lti_admin_platform(v_admin, v_platform, v_urls, v_versi, ARRAY['d']);
    RAISE EXCEPTION 'Kemas kini lapuk mesti ditolak';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  INSERT INTO public.lti_contexts(id, platform_id, deployment_id, context_id, tajuk, label)
    VALUES (v_konteks, v_platform, 'd', 'test-kelas', 'Kursus G1', 'G1'),
      (v_belum, v_platform, 'd', 'test-belum', 'Belum dipaut', 'G1B');
  RESET ROLE;

  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.qm_lti_admin_contexts(NULL);
    RAISE EXCEPTION 'Tanpa identiti boleh menyenaraikan konteks';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  SET LOCAL ROLE authenticated;
  PERFORM public.qm_lti_admin_link(v_konteks, NULL, v_kelas);
  RESET ROLE;
  SET LOCAL ROLE service_role;
  INSERT INTO public.lti_user_links(platform_id, lti_sub, user_id, cara_padan)
    VALUES (v_platform, 'test-peserta', v_peserta, 'pautan');
  ASSERT (SELECT class_id = v_kelas FROM public.lti_contexts WHERE id = v_konteks);
  ASSERT public.lti_daftar_ahli_kelas((SELECT class_id FROM public.lti_contexts WHERE id = v_konteks),
    v_peserta, v_platform, 'test-peserta') = 'daftar';
  RESET ROLE;
  ASSERT EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = v_kelas AND user_id = v_peserta);
  SET LOCAL ROLE authenticated;
  PERFORM public.qm_lti_admin_tempoh(NULL, 'TEST-Q1', 30, false);
  ASSERT (SELECT tempoh_sah_hari = 30 FROM public.qm_lti_admin_topics(NULL) WHERE topic_code = 'TEST-Q1');
  BEGIN
    PERFORM public.qm_lti_admin_platform(v_admin, NULL, v_urls, NULL, NULL);
    RAISE EXCEPTION 'Fungsi platform ditawarkan terus kepada klien';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  INSERT INTO public.topic_achievements(kuizen_user_id, topic_code, markah_terbaik, sumber_kelas_id, dicapai_pada)
    VALUES (v_peserta, 'TEST-Q1', 85, v_kelas, now() - interval '31 days'),
      (v_lain, 'TEST-Q1', 90, v_kelas_lain, now() - interval '31 days');
  ASSERT NOT EXISTS (SELECT 1 FROM public.qm_lti_pencapaian_sah(v_peserta, 'TEST-Q1'));

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_peserta)::text, true);
  BEGIN
    PERFORM public.qm_lti_admin_contexts(v_kelas);
    RAISE EXCEPTION 'Peserta boleh melihat kursus';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_jemput)::text, true);
  BEGIN
    PERFORM public.qm_lti_admin_topics(v_kelas);
    RAISE EXCEPTION 'Jemputan belum diterima boleh membaca tempoh';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_pemilik)::text, true);
  ASSERT jsonb_array_length(public.qm_lti_admin_contexts(v_kelas)->'contexts') = 1;
  ASSERT jsonb_array_length(public.qm_lti_admin_contexts(v_kelas)->'classes') = 1;
  BEGIN
    PERFORM public.qm_lti_admin_link(v_konteks, v_kelas, v_kelas_lain);
    RAISE EXCEPTION 'Pemilik boleh memindah ke kelas asing';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.qm_lti_admin_link(v_belum, NULL, v_kelas);
    RAISE EXCEPTION 'Pemilik boleh menuntut konteks tanpa kelas';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_pendidik)::text, true);
  ASSERT (SELECT ikut_umum FROM public.qm_lti_admin_topics(v_kelas) WHERE topic_code = 'TEST-Q1');
  BEGIN
    PERFORM public.qm_lti_admin_tempoh(v_kelas_lain, 'TEST-Q1', 60, false);
    RAISE EXCEPTION 'Pendidik mengubah tempoh kelas asing';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.qm_lti_admin_tempoh(NULL, 'TEST-Q1', 60, false);
    RAISE EXCEPTION 'Pendidik mengubah tempoh umum';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.qm_lti_admin_tempoh(v_kelas, 'TEST-Q1', NULL, false);
  ASSERT (SELECT NOT ikut_umum AND tempoh_sah_hari IS NULL
    FROM public.qm_lti_admin_topics(v_kelas) WHERE topic_code = 'TEST-Q1');
  RESET ROLE;

  ASSERT (SELECT markah = 85 FROM public.qm_lti_pencapaian_sah(v_peserta, 'TEST-Q1'));
  ASSERT NOT EXISTS (SELECT 1 FROM public.qm_lti_pencapaian_sah(v_lain, 'TEST-Q1'));

  SET LOCAL ROLE authenticated;
  PERFORM public.qm_lti_admin_tempoh(v_kelas, 'TEST-Q1', NULL, true);
  PERFORM public.qm_lti_admin_link(v_konteks, v_kelas, NULL);
  ASSERT jsonb_array_length(public.qm_lti_admin_contexts(v_kelas)->'contexts') = 0;
  RESET ROLE;

  ASSERT NOT EXISTS (SELECT 1 FROM public.qm_lti_pencapaian_sah(v_peserta, 'TEST-Q1'));
  SET LOCAL ROLE service_role;
  SELECT dikemas_pada INTO v_versi FROM public.lti_platforms WHERE id = v_platform;
  PERFORM public.qm_lti_admin_platform(v_admin, v_platform, v_urls, v_versi, ARRAY['d']);
  SELECT dikemas_pada INTO v_versi FROM public.lti_platforms WHERE id = v_platform;
  PERFORM public.qm_lti_admin_platform(v_admin, v_platform, v_urls || '{"status":"nyahaktif"}', v_versi, ARRAY['d']);
  ASSERT (SELECT status = 'nyahaktif' FROM public.lti_platforms WHERE id = v_platform);
  RESET ROLE;
  ASSERT (SELECT count(DISTINCT action) = 4 FROM public.qm_audit_log
    WHERE actor_id = v_admin AND action LIKE 'lti.admin.platform.%');
  ASSERT (SELECT count(*) = 2 FROM public.qm_audit_log WHERE target_id = v_konteks::text AND action = 'lti.admin.context.link');
  ASSERT (SELECT count(*) = 2 FROM public.qm_audit_log WHERE actor_id = v_pendidik AND action = 'lti.admin.topic.validity');
END;
$ujian$;

ROLLBACK;
