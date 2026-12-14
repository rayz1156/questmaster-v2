BEGIN;
DO $$
DECLARE
  platform uuid;
  platform_lain uuid;
  pasukan uuid;
  biasa uuid := gen_random_uuid();
  tanpa_sah uuid := gen_random_uuid();
  akaun_asing uuid := gen_random_uuid();
  kelas uuid;
  kelas_lti uuid;
  kelas_manual uuid;
  admin uuid := gen_random_uuid();
  konteks_lti uuid;
  konteks_lain uuid;
  sumber uuid;
  sumber_lti uuid;
  sumber_lain uuid;
  sumber_sub_lain uuid;
  konteks uuid;
  pemilik uuid := gen_random_uuid();
  peserta uuid := gen_random_uuid();
  baharu uuid := gen_random_uuid();
  peserta_baharu uuid := gen_random_uuid();
  calon uuid := gen_random_uuid();
  peranan text;
  hasil jsonb;
  jadual text;
BEGIN
  INSERT INTO public.lti_platforms (issuer, client_id, deployment_ids)
    VALUES ('https://kz-c1.example.test', 'kuizen', ARRAY['d']) RETURNING id INTO platform;
  INSERT INTO public.lti_platforms (issuer, client_id, deployment_ids)
    VALUES ('https://kz-c1-lain.example.test', 'kuizen', ARRAY['d']) RETURNING id INTO platform_lain;
  INSERT INTO auth.users (id, email, email_confirmed_at)
    VALUES (pemilik, 'pemilik-c1@example.test', now()), (peserta, 'Peserta-C1@example.test', now()),
      (tanpa_sah, 'tanpa-sah-c1@example.test', NULL);
  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas C1') RETURNING id INTO kelas;
  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas sebelum pautan') RETURNING id INTO kelas_manual;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas_manual, peserta);
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id, class_id)
    VALUES (platform, 'd', 'kursus1', kelas) RETURNING id INTO konteks;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id) VALUES (platform, 'd', 'kursus2');

  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id) VALUES (platform, 'd2', 'kursus1')
    ON CONFLICT (platform_id, context_id) DO UPDATE SET deployment_id = excluded.deployment_id;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id)
    VALUES (platform_lain, 'd2', 'kursus1') RETURNING id INTO konteks_lain;
  IF NOT EXISTS (SELECT 1 FROM public.lti_contexts WHERE id = konteks AND class_id = kelas AND deployment_id = 'd2')
    OR (SELECT count(*) FROM public.lti_contexts WHERE context_id = 'kursus1') <> 2 THEN
    RAISE EXCEPTION 'T2: kursus mesti dikongsi antara deployment dan dipisahkan antara platform';
  END IF;

  FOREACH jadual IN ARRAY ARRAY['lti_user_links','lti_contexts','lti_resource_links','lti_launch_users','lti_asal_ahli_kelas','lti_padanan_menunggu','lti_penolakan_ahli_kelas']
  LOOP
    IF has_table_privilege('anon', 'public.' || jadual, 'SELECT,INSERT,UPDATE,DELETE')
      OR has_table_privilege('authenticated', 'public.' || jadual, 'SELECT,INSERT,UPDATE,DELETE')
      OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || jadual)::regclass) THEN
      RAISE EXCEPTION 'Sekatan jadual tidak lengkap: %', jadual;
    END IF;
  END LOOP;
  IF has_function_privilege('authenticated', 'public.lti_padan_pengguna(uuid,text,text,text,text[],uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.lti_padan_pengguna(uuid,text,text,text,text[],uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Padanan boleh dipanggil oleh klien';
  END IF;

  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'peserta', E' \nPESERTA-C1@EXAMPLE.TEST\t', 'Peserta', ARRAY['Learner'], konteks);
  IF hasil->>'keputusan' IS DISTINCT FROM 'emel' OR hasil->>'userId' IS DISTINCT FROM peserta::text THEN
    RAISE EXCEPTION 'Emel peserta tidak sepadan: %', hasil;
  END IF;
  hasil := public.lti_padan_pengguna(platform, 'peserta', NULL, NULL, ARRAY['Learner'], konteks);
  IF hasil->>'keputusan' IS DISTINCT FROM 'pautan' OR hasil->>'userId' IS DISTINCT FROM peserta::text THEN
    RAISE EXCEPTION 'Pautan sedia ada tidak digunakan: %', hasil;
  END IF;
  hasil := public.lti_padan_pengguna(platform, 'tanpa-sah', 'tanpa-sah-c1@example.test', NULL, ARRAY['Learner'], konteks);
  IF hasil IS DISTINCT FROM '{"keputusan":"menunggu"}'::jsonb THEN
    RAISE EXCEPTION 'Emel belum disahkan mesti menunggu: %', hasil;
  END IF;
  hasil := public.lti_padan_pengguna(platform, 'sub-lain', 'peserta-c1@example.test', NULL, ARRAY['Learner'], konteks);
  IF hasil IS DISTINCT FROM '{"keputusan":"menunggu"}'::jsonb THEN
    RAISE EXCEPTION 'Sub tambahan mesti menunggu: %', hasil;
  END IF;
  hasil := public.lti_padan_pengguna(platform_lain, 'peserta', 'peserta-c1@example.test', NULL, ARRAY['Learner'], NULL);
  IF hasil IS DISTINCT FROM '{"keputusan":"menunggu"}'::jsonb THEN
    RAISE EXCEPTION 'Platform tambahan mesti menunggu: %', hasil;
  END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.lti_user_links WHERE user_id = peserta) <> 1
    OR EXISTS (SELECT 1 FROM public.lti_user_links WHERE user_id = tanpa_sah)
    OR NOT EXISTS (SELECT 1 FROM public.lti_padanan_menunggu
      WHERE platform_id = platform AND lti_sub = 'peserta' AND status = 'diluluskan' AND calon_user_id = peserta) THEN
    RAISE EXCEPTION 'Pautan automatik atau rekod semakan tidak sah';
  END IF;

  IF has_function_privilege('authenticated', 'public.lti_daftar_ahli_kelas(uuid,uuid,uuid,text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.lti_semak_akaun(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Fungsi semakan atau pendaftaran dibuka kepada klien';
  END IF;
  BEGIN
    PERFORM public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta');
    RAISE EXCEPTION 'Pendaftaran tanpa service_role diterima';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (gen_random_uuid(), 'Bertindih-C1@example.test', now()),
    (gen_random_uuid(), 'bertindih-c1@example.test', now());
  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'bertindih', 'bertindih-c1@example.test', NULL, ARRAY['Learner'], konteks);
  IF hasil IS DISTINCT FROM '{"keputusan":"menunggu"}'::jsonb THEN
    RAISE EXCEPTION 'Emel bertindih mesti disemak';
  END IF;
  RESET ROLE;

  UPDATE public.qm_profiles SET suspended = true WHERE id = peserta;
  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'peserta', NULL, NULL, ARRAY['Learner'], konteks);
  IF hasil->>'keputusan' IS DISTINCT FROM 'akaun_disekat' THEN RAISE EXCEPTION 'Pautan akaun digantung diterima'; END IF;
  hasil := public.lti_padan_pengguna(platform, 'sekatan', 'peserta-c1@example.test', NULL, ARRAY['Learner'], konteks);
  IF hasil->>'keputusan' IS DISTINCT FROM 'akaun_disekat' THEN RAISE EXCEPTION 'Padanan akaun digantung diterima'; END IF;
  RESET ROLE;
  UPDATE public.qm_profiles SET suspended = false WHERE id = peserta;
  UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = peserta;
  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'peserta', NULL, NULL, ARRAY['Learner'], konteks);
  IF hasil->>'keputusan' IS DISTINCT FROM 'akaun_disekat'
    OR public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'akaun_disekat' THEN
    RAISE EXCEPTION 'Akaun dengan larangan GoTrue aktif diterima';
  END IF;
  RESET ROLE;
  UPDATE auth.users SET banned_until = now() - interval '1 day' WHERE id = peserta;

  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'daftar'
    OR public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'daftar' THEN
    RAISE EXCEPTION 'Gagal mendaftar atau mengulang pendaftaran peserta aktif';
  END IF;
  RESET ROLE;
  UPDATE public.qm_classes SET is_archived = true WHERE id = kelas;
  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'kelas_diarkib' THEN
    RAISE EXCEPTION 'Kelas diarkib masih menerima pendaftaran';
  END IF;
  RESET ROLE;
  UPDATE public.qm_classes SET is_archived = false, ended_at = now() WHERE id = kelas;
  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'kelas_tamat' THEN
    RAISE EXCEPTION 'Kelas tamat masih menerima pendaftaran';
  END IF;
  RESET ROLE;
  UPDATE public.qm_classes SET ended_at = NULL WHERE id = kelas;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pemilik)::text, true);
  SET LOCAL ROLE authenticated;
  DELETE FROM public.qm_class_members WHERE class_id = kelas AND user_id = peserta;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'peserta_dibuang'
    OR EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = kelas AND user_id = peserta) THEN
    RAISE EXCEPTION 'Peserta yang dibuang telah didaftar semula';
  END IF;
  RESET ROLE;

  -- F1 dan R6: pemilik tambah semula, pentadbir buang, pemilik tambah sekali lagi.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pemilik)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas, peserta);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'daftar' THEN
    RAISE EXCEPTION 'F1: peserta yang ditambah semula masih disekat';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lti_penolakan_ahli_kelas WHERE class_id = kelas AND user_id = peserta) THEN
    RAISE EXCEPTION 'F1: rekod penyingkiran tidak dipadam';
  END IF;
  RESET ROLE;
  INSERT INTO auth.users (id, email) VALUES (admin, 'admin-c1@example.test');
  UPDATE public.qm_profiles SET role = 'admin' WHERE id = admin;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', admin)::text, true);
  SET LOCAL ROLE authenticated;
  DELETE FROM public.qm_class_members WHERE class_id = kelas AND user_id = peserta;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'peserta_dibuang' THEN
    RAISE EXCEPTION 'R6: penyingkiran oleh admin tidak direkod';
  END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pemilik)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas, peserta);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  SET LOCAL ROLE service_role;
  DELETE FROM public.qm_class_members WHERE class_id = kelas AND user_id = peserta;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'peserta_dibuang' THEN
    RAISE EXCEPTION 'R6: penyingkiran oleh service_role tidak direkod';
  END IF;
  RESET ROLE;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas, peserta);

  -- F2: kekalkan ahli manual sebelum pautan dan ahli yang ditambah semula secara manual.
  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas LTI') RETURNING id INTO kelas_lti;
  UPDATE public.lti_contexts SET class_id = kelas_lti
    WHERE platform_id = platform AND context_id = 'kursus2' RETURNING id INTO konteks_lti;
  UPDATE public.lti_contexts SET class_id = kelas_manual WHERE id = konteks;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id) VALUES (konteks, 'sumber') RETURNING id INTO sumber;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id) VALUES (konteks_lti, 'sumber') RETURNING id INTO sumber_lti;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id) VALUES (konteks_lain, 'sumber') RETURNING id INTO sumber_lain;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id) VALUES (konteks, 'sub-lain') RETURNING id INTO sumber_sub_lain;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform_lain, 'peserta', peserta, 'lulus_manual'),
      (platform, 'sub-lain', peserta, 'lulus_manual'),
      (platform, 'akaun-lain', tanpa_sah, 'lulus_manual');
  SET LOCAL ROLE service_role;
  IF public.lti_daftar_ahli_kelas(kelas, peserta, platform, 'peserta') IS DISTINCT FROM 'daftar'
    OR public.lti_daftar_ahli_kelas(kelas_manual, peserta, platform, 'peserta') IS DISTINCT FROM 'daftar'
    OR public.lti_daftar_ahli_kelas(kelas_lti, peserta, platform, 'peserta') IS DISTINCT FROM 'daftar'
    OR public.lti_daftar_ahli_kelas(kelas_lti, tanpa_sah, platform, 'akaun-lain') IS DISTINCT FROM 'daftar' THEN
    RAISE EXCEPTION 'F2: gagal menyediakan keahlian ujian';
  END IF;
  INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub, lineitem_url)
    VALUES (peserta, sumber, 'peserta', 'https://example.test/markah'),
      (peserta, sumber_lti, 'peserta', NULL), (peserta, sumber_lain, 'peserta', NULL),
      (peserta, sumber_sub_lain, 'sub-lain', NULL), (tanpa_sah, sumber_lti, 'akaun-lain', NULL);
  UPDATE public.lti_padanan_menunggu SET status = 'ditolak' WHERE platform_id = platform AND lti_sub = 'peserta';
  IF EXISTS (SELECT 1 FROM public.lti_user_links WHERE platform_id = platform AND lti_sub = 'peserta')
    OR EXISTS (SELECT 1 FROM public.lti_launch_users WHERE user_id = peserta AND resource_link_id IN (sumber, sumber_lti))
    OR (SELECT count(*) FROM public.lti_launch_users WHERE user_id = peserta AND resource_link_id IN (sumber_lain, sumber_sub_lain)) <> 2
    OR EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = kelas_lti AND user_id = peserta)
    OR NOT EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = kelas AND user_id = peserta)
    OR NOT EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = kelas_manual AND user_id = peserta)
    OR NOT EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = kelas_lti AND user_id = tanpa_sah)
    OR NOT EXISTS (SELECT 1 FROM public.lti_launch_users WHERE user_id = tanpa_sah AND resource_link_id = sumber_lti)
    OR EXISTS (SELECT 1 FROM public.lti_penolakan_ahli_kelas WHERE class_id = kelas_lti AND user_id = peserta) THEN
    RAISE EXCEPTION 'F2: penolakan tidak membersihkan kesan pautan dengan tepat';
  END IF;
  IF public.lti_daftar_ahli_kelas(kelas_lti, peserta, platform, 'peserta') IS DISTINCT FROM 'akaun_disekat' THEN
    RAISE EXCEPTION 'F2: pautan ditolak masih boleh mencipta keahlian';
  END IF;
  BEGIN
    INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub) VALUES (peserta, sumber, 'peserta');
    RAISE EXCEPTION 'F2: pautan ditolak masih boleh merekod pelancaran';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  RESET ROLE;
  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'peserta', 'peserta-c1@example.test', NULL, ARRAY['Learner'], konteks);
  IF hasil IS DISTINCT FROM '{"keputusan":"sintetik"}'::jsonb THEN
    RAISE EXCEPTION 'Akaun berasingan tidak dipilih selepas penolakan';
  END IF;
  RESET ROLE;
  INSERT INTO auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
    VALUES (akaun_asing, 'lti-33333333333333333333333333333333@lti.kuizen.invalid', '{"lti_cipta":true}',
      jsonb_build_object('lti_asal', jsonb_build_object('platform', platform, 'sub', 'peserta')));
  SET CONSTRAINTS ALL IMMEDIATE;
  IF NOT EXISTS (SELECT 1 FROM public.lti_user_links WHERE platform_id = platform AND lti_sub = 'peserta'
        AND user_id = akaun_asing AND cara_padan = 'sintetik')
    OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = peserta AND email = 'Peserta-C1@example.test') THEN
    RAISE EXCEPTION 'Akaun sintetik peserta berasingan tidak lengkap';
  END IF;
  SET CONSTRAINTS ALL DEFERRED;

  INSERT INTO auth.users (id, email) VALUES (calon, 'calon-c1@example.test');
  FOREACH peranan IN ARRAY ARRAY['educator','admin','superadmin'] LOOP
    UPDATE public.qm_profiles SET role = peranan WHERE id = calon;
    SET LOCAL ROLE service_role;
    FOR ulangan IN 1..2 LOOP
      hasil := public.lti_padan_pengguna(platform, peranan, 'calon-c1@example.test', NULL, ARRAY['Learner'], konteks);
      IF hasil->>'keputusan' IS DISTINCT FROM 'menunggu' OR hasil->>'userId' IS NOT NULL THEN
        RAISE EXCEPTION 'Akaun berkeistimewaan dipautkan: %', peranan;
      END IF;
    END LOOP;
    RESET ROLE;
  END LOOP;
  IF (SELECT count(*) FROM public.lti_padanan_menunggu WHERE platform_id = platform AND status = 'menunggu' AND calon_user_id = calon) <> 3 THEN
    RAISE EXCEPTION 'Padanan menunggu berganda';
  END IF;
  UPDATE public.lti_padanan_menunggu SET status = 'ditolak' WHERE platform_id = platform AND lti_sub = 'educator';
  IF EXISTS (SELECT 1 FROM public.lti_user_links WHERE platform_id = platform AND lti_sub = 'educator') THEN
    RAISE EXCEPTION 'Penolakan tidak membuang pautan asal';
  END IF;
  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'educator', 'calon-c1@example.test', NULL, ARRAY['Instructor'], konteks);
  RESET ROLE;
  IF hasil->>'keputusan' IS DISTINCT FROM 'sintetik' THEN RAISE EXCEPTION 'Penolakan tidak kekal'; END IF;

  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
      VALUES (gen_random_uuid(), 'lti-11111111111111111111111111111111@lti.kuizen.invalid', '{"lti_cipta":true}');
    SET CONSTRAINTS ALL IMMEDIATE;
    RAISE EXCEPTION 'Penanda tidak dipercayai diterima';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (baharu, 'lti-22222222222222222222222222222222@lti.kuizen.invalid',
      '{"lti_cipta":true,"role":"educator","full_name":"Éli 李","display_name":"Éli 李"}');
  -- Ikut tertib GoTrue: app_metadata ditulis selepas INSERT.
  UPDATE auth.users SET raw_app_meta_data = jsonb_build_object('lti_asal', jsonb_build_object('platform', platform, 'sub', 'educator'))
    WHERE id = baharu;
  SET CONSTRAINTS ALL IMMEDIATE;
  IF NOT EXISTS (SELECT 1 FROM public.qm_profiles WHERE id = baharu AND role = 'educator' AND NOT approved)
    OR NOT EXISTS (SELECT 1 FROM public.lti_user_links WHERE platform_id = platform AND lti_sub = 'educator'
      AND user_id = baharu AND cara_padan = 'sintetik')
    OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = calon AND email = 'calon-c1@example.test') THEN
    RAISE EXCEPTION 'Akaun sintetik pendidik berasingan tidak lengkap';
  END IF;
  SET LOCAL ROLE service_role;
  hasil := public.lti_padan_pengguna(platform, 'asing', E'\nlti-22222222222222222222222222222222@LTI.KUIZEN.INVALID\t', NULL, ARRAY['Learner'], konteks);
  RESET ROLE;
  IF hasil->>'keputusan' IS DISTINCT FROM 'cipta' THEN RAISE EXCEPTION 'Emel sintetik dipadan'; END IF;

  SET CONSTRAINTS ALL DEFERRED;
  INSERT INTO public.qm_teams (class_id, name) VALUES (kelas, 'Pasukan C1') RETURNING id INTO pasukan;
  INSERT INTO public.qm_team_invites (class_id, team_id, email, invited_by)
    VALUES (kelas, pasukan, 'baharu-c1@example.test', pemilik), (kelas, pasukan, 'biasa-c1@example.test', pemilik);
  INSERT INTO auth.users (id, email) VALUES (biasa, 'biasa-c1@example.test');
  INSERT INTO auth.users (id, email, raw_user_meta_data, raw_app_meta_data) VALUES (
    peserta_baharu, 'baharu-c1@example.test', '{"lti_cipta":true}',
    jsonb_build_object('lti_asal', jsonb_build_object('platform', platform, 'sub', 'baharu')));
  SET CONSTRAINTS ALL IMMEDIATE;
  IF NOT EXISTS (SELECT 1 FROM public.qm_profiles WHERE id = peserta_baharu AND role = 'participant')
    OR NOT EXISTS (SELECT 1 FROM public.lti_user_links WHERE platform_id = platform AND lti_sub = 'baharu'
      AND user_id = peserta_baharu AND cara_padan = 'cipta') THEN
    RAISE EXCEPTION 'Cipta akaun peserta tidak menghasilkan profil dan pautan';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.qm_team_invites WHERE team_id = pasukan AND claimed_by = biasa)
    OR NOT EXISTS (SELECT 1 FROM public.qm_team_invites WHERE team_id = pasukan
      AND email = 'baharu-c1@example.test' AND claimed_at IS NULL AND claimed_by IS NULL)
    OR EXISTS (SELECT 1 FROM public.qm_class_members WHERE class_id = kelas AND user_id = peserta_baharu)
    OR EXISTS (SELECT 1 FROM public.qm_team_members WHERE team_id = pasukan AND user_id = peserta_baharu) THEN
    RAISE EXCEPTION 'Tuntutan jemputan bagi akaun biasa atau LTI tidak betul';
  END IF;
  -- K1b: uji geran RPC, semakan pemilik dan pengecualian service_role.
  IF has_function_privilege('authenticated', 'public.qm_claim_team_invites(uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.qm_claim_team_invites(uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.qm_tuntut_jemputan_pendaftaran(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'K1b: fungsi tuntutan jemputan masih dibuka kepada klien';
  END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', peserta_baharu)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.qm_claim_team_invites(peserta_baharu);
    RAISE EXCEPTION 'K1b: klien boleh memanggil RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  BEGIN
    PERFORM public.qm_claim_team_invites(biasa);
    RAISE EXCEPTION 'K1b: pemanggil bukan service_role boleh menuntut untuk pengguna lain';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF public.qm_claim_team_invites(peserta_baharu) IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'K1b: akaun LTI boleh menuntut jemputan sendiri';
  END IF;
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.qm_team_invites (class_id, team_id, email, invited_by)
    VALUES (kelas, pasukan, 'Peserta-C1@example.test', pemilik);
  SET LOCAL ROLE service_role;
  IF public.qm_claim_team_invites(peserta_baharu) IS DISTINCT FROM 0
    OR public.qm_claim_team_invites(peserta) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'K1b: sekatan LTI atau tuntutan biasa melalui service_role tidak betul';
  END IF;
  RESET ROLE;
  BEGIN
    UPDATE auth.users SET email_change = E'x@lti.kuizen.invalid\n\t' WHERE id = peserta;
    RAISE EXCEPTION 'Domain sintetik diterima dalam pertukaran e-mel';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan) VALUES (platform, 'peserta', baharu, 'cipta');
    RAISE EXCEPTION 'Pautan pendua diterima';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.qm_audit_log WHERE target_id = platform::text
        AND action = 'lti.padan.emel' AND meta->>'user_id' = peserta::text AND meta ? 'pautan_id')
    OR NOT EXISTS (SELECT 1 FROM public.qm_audit_log WHERE target_id = platform::text
        AND action = 'lti.padan.menunggu' AND meta->>'user_id' = tanpa_sah::text)
    OR EXISTS (SELECT 1 FROM public.qm_audit_log WHERE target_id = platform::text
        AND (action = 'lti.padan.pautan' OR meta::text LIKE '%@%')) THEN
    RAISE EXCEPTION 'Jejak audit tidak lengkap, berulang atau mengandungi alamat penuh';
  END IF;
END $$;
ROLLBACK;
