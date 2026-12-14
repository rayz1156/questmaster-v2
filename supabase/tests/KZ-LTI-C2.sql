BEGIN;
DO $$
DECLARE
  pemilik uuid := gen_random_uuid();
  peserta uuid := gen_random_uuid();
  sintetik uuid := gen_random_uuid();
  platform uuid;
  kelas uuid;
  konteks uuid;
  sumber uuid;
  pautan uuid;
  token text;
  emel_sintetik text := 'lti-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@lti.kuizen.invalid';
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (pemilik, 'pemilik-c2@example.test'), (peserta, 'peserta-c2@example.test');
  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas C2') RETURNING id INTO kelas;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas, peserta);
  INSERT INTO public.lti_platforms (issuer, client_id, deployment_ids, status, auth_login_url, auth_token_url, jwks_url)
    VALUES ('https://kz-c2.example.test', 'kuizen', ARRAY['d'], 'aktif',
      'https://kz-c2.example.test/auth', 'https://kz-c2.example.test/token', 'https://kz-c2.example.test/jwks')
    RETURNING id INTO platform;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id, class_id)
    VALUES (platform, 'd', 'c2', kelas) RETURNING id INTO konteks;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id)
    VALUES (konteks, 'kuiz') RETURNING id INTO sumber;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'peserta', peserta, 'emel') RETURNING id INTO pautan;
  INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub)
    VALUES (peserta, sumber, 'peserta');

  IF has_table_privilege('anon', 'public.lti_handoffs', 'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated', 'public.lti_handoffs', 'SELECT,INSERT,UPDATE,DELETE')
    OR has_function_privilege('authenticated', 'public.lti_makan_serahan(text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.lti_makan_serahan(text)', 'EXECUTE')
    OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.lti_handoffs'::regclass) THEN
    RAISE EXCEPTION 'Akses klien tidak dikunci';
  END IF;

  SET LOCAL ROLE service_role;
  INSERT INTO public.lti_handoffs (kod_hash, user_id, resource_link_id, pautan_id, lti_sub, deployment_id, peranan, destinasi)
    SELECT repeat(k, 64), peserta, sumber, pautan, 'peserta', 'd', 'participant', '/solo/ABC123'
    FROM unnest(ARRAY['a','b','c','d','e','f','1']) AS k;
  RESET ROLE;
  UPDATE public.lti_handoffs
     SET dicipta_pada = statement_timestamp() - interval '60 seconds', tamat_pada = statement_timestamp()
     WHERE kod_hash = repeat('b', 64);

  SET LOCAL ROLE service_role;
  SELECT s.destinasi INTO token FROM public.lti_makan_serahan(repeat('a', 64)) s WHERE s.user_id = peserta;
  IF token IS DISTINCT FROM '/solo/ABC123' OR EXISTS (SELECT FROM public.lti_makan_serahan(repeat('a', 64))) THEN
    RAISE EXCEPTION 'Kod mesti berjaya tepat sekali';
  END IF;
  IF EXISTS (SELECT FROM public.lti_makan_serahan(repeat('b', 64))) THEN
    RAISE EXCEPTION 'Kod tamat masih boleh digunakan';
  END IF;
  RESET ROLE;

  UPDATE public.qm_profiles SET role = 'educator' WHERE id = peserta;
  SET LOCAL ROLE service_role;
  IF EXISTS (SELECT FROM public.lti_makan_serahan(repeat('c', 64))) THEN
    RAISE EXCEPTION 'Pendidik menerima sesi peserta selepas perubahan peranan';
  END IF;
  RESET ROLE;
  UPDATE public.qm_profiles SET role = 'participant' WHERE id = peserta;
  UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = peserta;
  SET LOCAL ROLE service_role;
  IF EXISTS (SELECT FROM public.lti_makan_serahan(repeat('d', 64))) THEN
    RAISE EXCEPTION 'Akaun digantung menerima sesi';
  END IF;
  RESET ROLE;
  UPDATE auth.users SET banned_until = NULL WHERE id = peserta;

  UPDATE public.lti_platforms SET status = 'nyahaktif' WHERE id = platform;
  SET LOCAL ROLE service_role;
  IF EXISTS (SELECT FROM public.lti_makan_serahan(repeat('e', 64))) THEN
    RAISE EXCEPTION 'Platform nyahaktif menawarkan sesi';
  END IF;
  RESET ROLE;
  UPDATE public.lti_platforms SET status = 'aktif' WHERE id = platform;

  UPDATE public.lti_platforms SET deployment_ids = ARRAY['d2'] WHERE id = platform;
  UPDATE public.lti_contexts SET deployment_id = 'd2' WHERE id = konteks;
  SET LOCAL ROLE service_role;
  IF EXISTS (SELECT FROM public.lti_makan_serahan(repeat('1', 64))) THEN
    RAISE EXCEPTION 'Deployment pelancaran yang ditarik balik masih menawarkan sesi';
  END IF;
  RESET ROLE;

  UPDATE public.lti_platforms SET deployment_ids = ARRAY['d'] WHERE id = platform;
  UPDATE public.lti_contexts SET deployment_id = 'd' WHERE id = konteks;
  DELETE FROM public.lti_user_links WHERE id = pautan;
  SET LOCAL ROLE service_role;
  IF EXISTS (SELECT FROM public.lti_makan_serahan(repeat('f', 64))) THEN
    RAISE EXCEPTION 'Pautan dibuang masih menawarkan sesi';
  END IF;
  RESET ROLE;

  -- GoTrue menjana kata laluan rawak, mencipta identiti e-mel dan mengesahkan akaun.
  INSERT INTO auth.users (id, email, encrypted_password, aud, role, raw_user_meta_data, raw_app_meta_data)
    VALUES (sintetik, emel_sintetik, 'hash-rawak-ujian', 'authenticated', 'authenticated', '{"lti_cipta":true}', jsonb_build_object('lti_asal',
      jsonb_build_object('platform', platform, 'sub', 'sintetik')));
  INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
    VALUES (sintetik, 'email', sintetik::text, jsonb_build_object('sub', sintetik, 'email', emel_sintetik));
  UPDATE auth.users SET email_confirmed_at = now(), confirmation_token = '', updated_at = now(),
    raw_app_meta_data = raw_app_meta_data || '{"provider":"email","providers":["email"]}'::jsonb WHERE id = sintetik;

  SET CONSTRAINTS ALL IMMEDIATE;
  SELECT id INTO STRICT pautan FROM public.lti_user_links
    WHERE platform_id = platform AND lti_sub = 'sintetik' AND user_id = sintetik AND cara_padan = 'sintetik';
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas, sintetik);
  INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub) VALUES (sintetik, sumber, 'sintetik');
  SET LOCAL ROLE service_role;
  INSERT INTO public.lti_handoffs (kod_hash, user_id, resource_link_id, pautan_id, lti_sub, deployment_id, peranan, destinasi)
    VALUES (repeat('2', 64), sintetik, sumber, pautan, 'sintetik', 'd', 'participant', '/solo/ABC123');
  IF NOT EXISTS (SELECT FROM public.lti_makan_serahan(repeat('2', 64)) s
      WHERE s.user_id = sintetik AND s.emel = emel_sintetik AND s.destinasi = '/solo/ABC123') THEN
    RAISE EXCEPTION 'Akaun sintetik gagal menebus serahan';
  END IF;
  RESET ROLE;
  -- generateLink menyimpan token dan verifyOtp mengosongkannya serta merekod log masuk.
  UPDATE auth.users SET recovery_token = 'token-ujian', recovery_sent_at = now(), updated_at = now() WHERE id = sintetik;
  UPDATE auth.users SET recovery_token = '', last_sign_in_at = now(), updated_at = now() WHERE id = sintetik;
  BEGIN
    UPDATE auth.users SET encrypted_password = 'rekaan' WHERE id = sintetik;
    RAISE EXCEPTION 'Akaun sintetik boleh menambah kata laluan';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE auth.users SET email_change = 'lain-c2@example.test' WHERE id = sintetik;
    RAISE EXCEPTION 'Akaun sintetik boleh memulakan pertukaran e-mel';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE auth.users SET phone_change = '60123450000' WHERE id = sintetik;
    RAISE EXCEPTION 'Akaun sintetik boleh memulakan penambahan telefon';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE auth.users SET phone = '60123450000' WHERE id = sintetik;
    RAISE EXCEPTION 'Akaun sintetik boleh menambah telefon';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE auth.users SET email = 'lain-c2@example.test' WHERE id = sintetik;
    RAISE EXCEPTION 'Akaun sintetik boleh mengganti e-mel';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
      VALUES (sintetik, 'google', 'rekaan', '{}'::jsonb);
    RAISE EXCEPTION 'Akaun sintetik boleh menambah identiti pembekal';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SET CONSTRAINTS ALL IMMEDIATE;
END $$;
ROLLBACK;
