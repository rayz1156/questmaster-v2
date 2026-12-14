-- KZ-LTI-F: Deep Linking. Jalankan pada skema ujian selepas semua migrasi LTI.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;

DO $$
DECLARE
  pemilik uuid := gen_random_uuid();
  ko uuid := gen_random_uuid();
  dijemput uuid := gen_random_uuid();
  lain uuid := gen_random_uuid();
  baharu uuid := gen_random_uuid();
  platform uuid;
  kelas uuid;
  kelas_dua uuid;
  kelas_lain uuid;
  konteks uuid;
  kuiz uuid;
  kuiz_dua uuid;
  kuiz_lain uuid;
  hunt uuid := gen_random_uuid();
  pautan uuid;
  pautan_ko uuid;
  pautan_baharu uuid;
  sesi uuid;
  sesi_ko uuid;
  sesi_baharu uuid;
  d jsonb;
  t record;
BEGIN
  INSERT INTO auth.users (id, email)
  SELECT u, 'f-' || u || '@example.test' FROM unnest(ARRAY[pemilik, ko, dijemput, lain, baharu]) AS x(u);
  UPDATE public.qm_profiles SET role = 'educator', approved = true, plan = 'pro'
    WHERE id IN (pemilik, ko, dijemput, lain);
  UPDATE public.qm_profiles SET role = 'educator', approved = false WHERE id = baharu;

  -- Kelas dan kod topik dicipta atas nama pemiliknya (pencetus D menyemak auth.uid()).
  PERFORM set_config('request.jwt.claim.sub', lain::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', lain)::text, true);
  INSERT INTO public.qm_classes (owner_id, name) VALUES (lain, 'Kelas lain') RETURNING id INTO kelas_lain;
  INSERT INTO public.qm_live_quizzes (class_id, owner_id, title, topic_code)
    VALUES (kelas_lain, lain, 'Kuiz orang lain', 'F-LAIN') RETURNING id INTO kuiz_lain;

  PERFORM set_config('request.jwt.claim.sub', pemilik::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pemilik)::text, true);
  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas F') RETURNING id INTO kelas;
  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas F dua') RETURNING id INTO kelas_dua;
  INSERT INTO public.qm_class_educators (class_id, educator_id, role, accepted_at)
    VALUES (kelas, ko, 'co_creator', now()), (kelas, dijemput, 'co_creator', NULL),
      (kelas, baharu, 'co_creator', now());
  INSERT INTO public.qm_live_quizzes (class_id, owner_id, title, topic_code)
    VALUES (kelas, pemilik, 'Kuiz F', 'TEST-Q1') RETURNING id INTO kuiz;
  INSERT INTO public.qm_live_quizzes (class_id, owner_id, title, topic_code)
    VALUES (kelas_dua, pemilik, 'Kuiz F dua', 'TEST-Q2') RETURNING id INTO kuiz_dua;
  INSERT INTO public.qm_live_quizzes (class_id, owner_id, title) VALUES (kelas, pemilik, 'Tanpa kod');
  INSERT INTO public.qm_hunts (id, class_id, owner_id, title, portfolio_individu, status, topic_code)
    VALUES (hunt, kelas, pemilik, 'Portfolio F', true, 'active', 'TEST-P1');

  INSERT INTO public.lti_platforms (issuer, client_id, deployment_ids, status, auth_login_url, auth_token_url, jwks_url)
    VALUES ('https://kz-f.example.test', 'kuizen-f', ARRAY['d'], 'aktif',
      'https://kz-f.example.test/auth', 'https://kz-f.example.test/token', 'https://kz-f.example.test/jwks')
    RETURNING id INTO platform;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id)
    VALUES (platform, 'd', 'f') RETURNING id INTO konteks;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'pemilik', pemilik, 'lulus_manual') RETURNING id INTO pautan;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'ko', ko, 'lulus_manual') RETURNING id INTO pautan_ko;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'baharu', baharu, 'cipta') RETURNING id INTO pautan_baharu;

  -- Klien tidak boleh menyentuh sesi atau fungsi.
  ASSERT NOT has_table_privilege('authenticated', 'public.lti_deeplink_sesi', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT NOT has_table_privilege('anon', 'public.lti_deeplink_sesi', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.lti_deeplink_sesi'::regclass);
  ASSERT (SELECT bool_and(NOT has_function_privilege(r, f, 'EXECUTE'))
    FROM unnest(ARRAY['anon', 'authenticated']) AS r, unnest(ARRAY[
      'public.qm_lti_dl_pendidik(uuid,uuid)', 'public.qm_lti_dl_sah(uuid,uuid)',
      'public.lti_makan_serahan_dl(text)', 'public.qm_lti_dl_senarai(uuid,uuid)',
      'public.qm_lti_dl_pilih(uuid,uuid,text,uuid)']) AS f);

  SET LOCAL ROLE service_role;
  sesi := gen_random_uuid();
  sesi_ko := gen_random_uuid();
  sesi_baharu := gen_random_uuid();
  INSERT INTO public.lti_deeplink_sesi
    (id, user_id, pautan_id, lti_sub, platform_id, deployment_id, context_id, return_url, data)
  VALUES
    (sesi, pemilik, pautan, 'pemilik', platform, 'd', konteks, 'https://kz-f.example.test/balik', 'DATA<&>'),
    (sesi_ko, ko, pautan_ko, 'ko', platform, 'd', konteks, 'https://kz-f.example.test/balik', NULL),
    (sesi_baharu, baharu, pautan_baharu, 'baharu', platform, 'd', konteks, 'https://kz-f.example.test/balik', NULL);

  -- Serahan: sekali guna, hanya melalui fungsi Deep Linking.
  INSERT INTO public.lti_handoffs (kod_hash, user_id, deeplink_id, pautan_id, lti_sub, deployment_id, peranan, destinasi)
    VALUES (repeat('a', 64), pemilik, sesi, pautan, 'pemilik', 'd', 'educator', '/lti/pilih?sesi=' || sesi);
  ASSERT NOT EXISTS (SELECT FROM public.lti_makan_serahan(repeat('a', 64)));
  SELECT * INTO t FROM public.lti_makan_serahan_dl(repeat('a', 64));
  ASSERT t.user_id = pemilik AND t.destinasi = '/lti/pilih?sesi=' || sesi;
  ASSERT NOT EXISTS (SELECT FROM public.lti_makan_serahan_dl(repeat('a', 64)));
  -- Destinasi berparameter hanya untuk sesi serahan itu sendiri.
  BEGIN
    INSERT INTO public.lti_handoffs (kod_hash, user_id, deeplink_id, pautan_id, lti_sub, deployment_id, peranan, destinasi)
      VALUES (repeat('b', 64), pemilik, sesi, pautan, 'pemilik', 'd', 'educator', '/lti/pilih?sesi=' || sesi_ko);
    ASSERT false, 'destinasi sesi lain diterima';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.lti_handoffs (kod_hash, user_id, pautan_id, lti_sub, deployment_id, peranan, destinasi)
      VALUES (repeat('c', 64), pemilik, pautan, 'pemilik', 'd', 'educator', '/lti/pilih');
    ASSERT false, 'serahan tanpa punca diterima';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Kriteria 2: pendidik belum diluluskan tidak mendapat apa-apa.
  ASSERT public.qm_lti_dl_senarai(sesi_baharu, baharu) IS NULL;
  ASSERT public.qm_lti_dl_pilih(sesi_baharu, baharu, 'kuiz', kuiz) ->> 'keputusan' = 'sesi_tamat';
  -- Sesi orang lain tidak boleh digunakan.
  ASSERT public.qm_lti_dl_senarai(sesi, lain) IS NULL;
  ASSERT public.qm_lti_dl_pilih(sesi, lain, 'kuiz', kuiz_lain) ->> 'keputusan' = 'sesi_tamat';

  -- Belum dipautkan: kelas milik sendiri sahaja, item berkod topik sahaja.
  d := public.qm_lti_dl_senarai(sesi, pemilik);
  ASSERT d ->> 'dipaut' = 'false' AND jsonb_array_length(d -> 'kelas') = 2;
  ASSERT d #>> '{kelas,0,nama}' = 'Kelas F' AND jsonb_array_length(d #> '{kelas,0,item}') = 2;
  ASSERT d #>> '{kelas,0,item,0,jenis}' = 'portfolio' AND d #>> '{kelas,0,item,1,kod}' = 'TEST-Q1';
  ASSERT position('F-LAIN' IN d::text) = 0 AND position('Tanpa kod' IN d::text) = 0;

  -- Kriteria 3: item kelas bukan miliknya ditolak; konteks kekal tidak dipautkan.
  ASSERT public.qm_lti_dl_pilih(sesi, pemilik, 'kuiz', kuiz_lain) ->> 'keputusan' = 'item_ditolak';
  ASSERT public.qm_lti_dl_pilih(sesi, pemilik, 'aktiviti', kuiz) ->> 'keputusan' = 'item_ditolak';
  ASSERT public.qm_lti_dl_pilih(sesi, pemilik, 'lain', kuiz) ->> 'keputusan' = 'item_ditolak';
  RESET ROLE;
  ASSERT (SELECT class_id IS NULL FROM public.lti_contexts WHERE id = konteks);

  -- Kriteria 7: pilihan pertama memautkan konteks.
  SET LOCAL ROLE service_role;
  d := public.qm_lti_dl_pilih(sesi, pemilik, 'kuiz', kuiz);
  ASSERT d ->> 'keputusan' = 'ok' AND d ->> 'kod' = 'TEST-Q1' AND d ->> 'data' = 'DATA<&>';
  ASSERT d ->> 'client_id' = 'kuizen-f' AND d ->> 'issuer' = 'https://kz-f.example.test'
    AND d ->> 'deployment_id' = 'd';
  ASSERT public.qm_lti_dl_pilih(sesi, pemilik, 'kuiz', kuiz) ->> 'keputusan' = 'sesi_tamat';
  RESET ROLE;
  ASSERT (SELECT class_id = kelas FROM public.lti_contexts WHERE id = konteks);
  ASSERT (SELECT count(*) = 1 FROM public.qm_audit_log WHERE action = 'lti.konteks.paut' AND actor_id = pemilik);

  -- Percubaan kedua ke kelas lain tidak mengubah pautan; ko-pendidik diterima melihat kelas itu sahaja.
  SET LOCAL ROLE service_role;
  d := public.qm_lti_dl_senarai(sesi_ko, ko);
  ASSERT d ->> 'dipaut' = 'true' AND jsonb_array_length(d -> 'kelas') = 1;
  ASSERT public.qm_lti_dl_pilih(sesi_ko, ko, 'kuiz', kuiz_dua) ->> 'keputusan' = 'item_ditolak';
  RESET ROLE;
  ASSERT (SELECT class_id = kelas FROM public.lti_contexts WHERE id = konteks);

  -- Ditarik balik selepas sesi dibuat: jemputan, kelas tamat, platform.
  UPDATE public.qm_class_educators SET accepted_at = NULL WHERE class_id = kelas AND educator_id = ko;
  SET LOCAL ROLE service_role;
  ASSERT jsonb_array_length(public.qm_lti_dl_senarai(sesi_ko, ko) -> 'kelas') = 0;
  ASSERT public.qm_lti_dl_pilih(sesi_ko, ko, 'kuiz', kuiz) ->> 'keputusan' = 'item_ditolak';
  RESET ROLE;
  UPDATE public.qm_class_educators SET accepted_at = now() WHERE class_id = kelas AND educator_id = ko;
  UPDATE public.qm_classes SET ended_at = now() WHERE id = kelas;
  SET LOCAL ROLE service_role;
  ASSERT public.qm_lti_dl_pilih(sesi_ko, ko, 'kuiz', kuiz) ->> 'keputusan' = 'item_ditolak';
  RESET ROLE;
  UPDATE public.qm_classes SET ended_at = NULL WHERE id = kelas;
  UPDATE public.lti_platforms SET status = 'nyahaktif' WHERE id = platform;
  SET LOCAL ROLE service_role;
  ASSERT public.qm_lti_dl_pilih(sesi_ko, ko, 'kuiz', kuiz) ->> 'keputusan' = 'sesi_tamat';
  RESET ROLE;
  UPDATE public.lti_platforms SET status = 'aktif' WHERE id = platform;
  UPDATE public.lti_deeplink_sesi SET tamat_pada = now() - interval '1 second' WHERE id = sesi_ko;
  SET LOCAL ROLE service_role;
  ASSERT public.qm_lti_dl_pilih(sesi_ko, ko, 'kuiz', kuiz) ->> 'keputusan' = 'sesi_tamat';
  RESET ROLE;
END $$;

ROLLBACK;
