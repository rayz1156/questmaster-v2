-- KZ-LTI-G2: skor tertunda (R1), sekatan PendingManual (R2), halaman urus dan PDPA.
-- Jalankan pada skema ujian selepas semua migrasi LTI.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;

DO $$
DECLARE
  pentadbir uuid := gen_random_uuid();
  pemilik uuid := gen_random_uuid();
  lain uuid := gen_random_uuid();
  peserta uuid := gen_random_uuid();
  calon uuid := gen_random_uuid();
  sintetik uuid := gen_random_uuid();
  platform uuid;
  kelas_a uuid;
  kelas_b uuid;
  konteks_a uuid;
  konteks_b uuid;
  p_a uuid;
  p_b uuid;
  p_porto uuid;
  porto uuid := gen_random_uuid();
  hantaran public.qm_portfolio_submissions;
  pautan uuid;
  pautan_sintetik uuid;
  padanan uuid;
  kerja public.lti_score_jobs;
  tertunda public.lti_skor_tertunda;
  d jsonb;
  i int;
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at)
  SELECT u, 'g2-' || u || '@example.test', now() FROM unnest(ARRAY[pentadbir, pemilik, lain, peserta, calon]) AS x(u);
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    VALUES (sintetik, 'lti-' || replace(sintetik::text, '-', '') || '@lti.kuizen.invalid', now(), '{"lti_cipta":true}');
  UPDATE public.qm_profiles SET role = 'admin', approved = true WHERE id = pentadbir;
  UPDATE public.qm_profiles SET role = 'educator', approved = true, plan = 'pro' WHERE id IN (pemilik, lain);
  UPDATE public.qm_profiles SET role = 'participant', approved = true WHERE id IN (peserta, calon, sintetik);
  PERFORM set_config('request.jwt.claim.sub', pemilik::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pemilik)::text, true);

  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas A G2') RETURNING id INTO kelas_a;
  INSERT INTO public.qm_classes (owner_id, name) VALUES (lain, 'Kelas B G2') RETURNING id INTO kelas_b;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas_a, peserta);
  INSERT INTO public.qm_hunts (id, class_id, owner_id, title, portfolio_individu, status, topic_code)
    VALUES (porto, kelas_a, pemilik, 'Portfolio G2', true, 'active', 'G2-PORTO');

  INSERT INTO public.lti_platforms (issuer, client_id, deployment_ids, status, auth_login_url, auth_token_url, jwks_url)
    VALUES ('https://kz-g2.example.test', 'kuizen', ARRAY['d'], 'aktif',
      'https://kz-g2.example.test/auth', 'https://kz-g2.example.test/token', 'https://kz-g2.example.test/jwks')
    RETURNING id INTO platform;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id, class_id)
    VALUES (platform, 'd', 'g2a', kelas_a) RETURNING id INTO konteks_a;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id, class_id)
    VALUES (platform, 'd', 'g2b', kelas_b) RETURNING id INTO konteks_b;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks_a, 'a', 'G2-KOD') RETURNING id INTO p_a;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks_b, 'b', 'G2-LAIN') RETURNING id INTO p_b;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks_a, 'porto', 'G2-PORTO') RETURNING id INTO p_porto;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan, emel_lti, nama_lti)
    VALUES (platform, 'sub-peserta', peserta, 'emel', 'peserta@example.test', 'Peserta G2') RETURNING id INTO pautan;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'sub-sintetik', sintetik, 'sintetik') RETURNING id INTO pautan_sintetik;
  INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub, lineitem_url)
  SELECT peserta, x, 'sub-peserta', 'https://kz-g2.example.test/li/' || x FROM unnest(ARRAY[p_a, p_porto]) AS x;

  -- Akses: klien tidak boleh membaca skor tertunda atau memanggil fungsi urus.
  ASSERT NOT has_table_privilege('authenticated', 'public.lti_skor_tertunda', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT NOT has_table_privilege('anon', 'public.lti_skor_tertunda', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.lti_skor_tertunda'::regclass);
  ASSERT (SELECT bool_and(NOT has_function_privilege(r, f, 'EXECUTE'))
    FROM unnest(ARRAY['anon', 'authenticated']) AS r, unnest(ARRAY[
      'public.qm_lti_tunda_skor(uuid,text,text,text,text)',
      'public.qm_lti_cuba_tertunda(int)',
      'public.qm_lti_urus_senarai(text,uuid[],text,boolean)',
      'public.qm_lti_urus_sasaran(text,uuid)',
      'public.qm_lti_urus_nyahpaut(uuid,uuid)',
      'public.qm_lti_urus_padanan(uuid,uuid,text)',
      'public.qm_lti_urus_hantar_semula(uuid,uuid)',
      'public.qm_lti_urus_padam_data(uuid,uuid,boolean)',
      'public.qm_lti_bersih_data(int)',
      'public.qm_lti_beratur_skor(uuid,text,int,text,text)']) AS f);

  -- R1: kegagalan beratur daripada pencetus direkod, penggredan tidak gagal.
  ALTER TABLE public.lti_score_jobs ADD CONSTRAINT g2_rosak CHECK (false) NOT VALID;
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'G2-KOD', 40, kelas_a, porto, 'portfolio', now());
  ASSERT EXISTS (SELECT FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'G2-KOD');
  SELECT * INTO tertunda FROM public.lti_skor_tertunda WHERE user_id = peserta AND topic_code = 'G2-KOD';
  ASSERT tertunda.grading_progress = 'FullyGraded' AND tertunda.cubaan = 1, 'R1: tidak direkod';
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_submit(peserta, porto, kelas_a, 'Satu', NULL, NULL);
  RESET ROLE;
  ASSERT (SELECT grading_progress = 'PendingManual' FROM public.lti_skor_tertunda
    WHERE user_id = peserta AND topic_code = 'G2-PORTO'), 'R1: portfolio';
  -- Pengguna tanpa pautan Moodle untuk kod itu tidak direkod.
  PERFORM public.qm_lti_tunda_skor(calon, 'G2-KOD', 'FullyGraded', 'kuiz', 'x');
  ASSERT NOT EXISTS (SELECT FROM public.lti_skor_tertunda WHERE user_id = calon);

  -- Cubaan semula yang gagal menambah cubaan; berhenti pada 5.
  FOR i IN 1..6 LOOP
    UPDATE public.lti_skor_tertunda SET cuba_selepas = now() WHERE user_id = peserta;
    SET LOCAL ROLE service_role;
    PERFORM public.qm_lti_cuba_tertunda(20);
    RESET ROLE;
  END LOOP;
  ASSERT (SELECT bool_and(cubaan = 5) AND count(*) = 2 FROM public.lti_skor_tertunda WHERE user_id = peserta), 'R1: had 5';
  ALTER TABLE public.lti_score_jobs DROP CONSTRAINT g2_rosak;

  -- Senarai skor gagal memaparkan rekod tertunda mengikut skop kelas.
  SET LOCAL ROLE service_role;
  d := public.qm_lti_urus_senarai('skor', ARRAY[kelas_a], NULL);
  ASSERT jsonb_array_length(d) = 2 AND d -> 0 ->> 'jenis' = 'tertunda', 'R1: senarai';
  ASSERT public.qm_lti_urus_senarai('skor', ARRAY[kelas_b], NULL) = '[]'::jsonb, 'skop skor';
  ASSERT public.qm_lti_urus_sasaran('skor', tertunda.id) -> 'kelas' = jsonb_build_array(kelas_a);
  -- Hantar semula rekod tertunda membuka semula cubaannya.
  ASSERT public.qm_lti_urus_hantar_semula(pemilik, tertunda.id) = 'ok';
  ASSERT public.qm_lti_cuba_tertunda(20) = 1;
  RESET ROLE;
  SELECT * INTO kerja FROM public.lti_score_jobs WHERE resource_link_id = p_a;
  ASSERT kerja.score_given = 40 AND kerja.status = 'menunggu', 'R1: tidak beratur semula';
  ASSERT NOT EXISTS (SELECT FROM public.lti_skor_tertunda WHERE id = tertunda.id);

  -- Kriteria 6: kerja gagal dihantar semula dengan markah sah terkini.
  UPDATE public.lti_score_jobs SET status = 'gagal', cubaan = 5, ralat_terakhir = 'HTTP 503' WHERE id = kerja.id;
  INSERT INTO public.lti_score_log (job_id, status_http, ralat) VALUES (kerja.id, 503, 'HTTP 503');
  SET LOCAL ROLE service_role;
  d := public.qm_lti_urus_senarai('skor', ARRAY[kelas_a], 'g2-kod');
  ASSERT jsonb_array_length(d) = 1 AND (d -> 0 -> 'log' ->> 'status_http')::int = 503, 'senarai gagal';
  ASSERT public.qm_lti_urus_hantar_semula(pemilik, kerja.id) = 'ok';
  ASSERT public.qm_lti_urus_hantar_semula(pemilik, kerja.id) = 'bukan_gagal';
  ASSERT EXISTS (SELECT FROM public.qm_lti_ambil_skor(20) a WHERE a.kerja_id = kerja.id), 'pekerja tidak mengambil';
  RESET ROLE;
  -- Markah luput tidak boleh dihantar semula (T14).
  UPDATE public.lti_score_jobs SET status = 'gagal' WHERE id = kerja.id;
  INSERT INTO public.topic_code_settings (topic_code, tempoh_sah_hari) VALUES ('G2-KOD', 1);
  UPDATE public.topic_achievements SET dicapai_pada = now() - interval '3 days'
    WHERE kuizen_user_id = peserta AND topic_code = 'G2-KOD';
  SET LOCAL ROLE service_role;
  ASSERT public.qm_lti_urus_hantar_semula(pemilik, kerja.id) = 'luput';
  RESET ROLE;
  DELETE FROM public.topic_code_settings WHERE topic_code = 'G2-KOD';
  -- Rekod tertunda bagi markah luput dibuang oleh pekerja.
  PERFORM public.qm_lti_tunda_skor(peserta, 'G2-KOD', 'FullyGraded', 'kuiz', 'x');
  DELETE FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'G2-KOD';
  UPDATE public.lti_skor_tertunda SET cuba_selepas = now() WHERE user_id = peserta AND topic_code = 'G2-KOD';
  SET LOCAL ROLE service_role;
  PERFORM public.qm_lti_cuba_tertunda(20);
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT FROM public.lti_skor_tertunda WHERE user_id = peserta AND topic_code = 'G2-KOD');

  -- R2: FullyGraded yang gagal tidak menyekat PendingManual.
  DELETE FROM public.lti_skor_tertunda WHERE user_id = peserta;
  ASSERT public.qm_lti_beratur_skor(peserta, 'G2-PORTO', 70, 'FullyGraded', 'portfolio') = 1;
  UPDATE public.lti_score_jobs SET status = 'gagal' WHERE resource_link_id = p_porto;
  ASSERT public.qm_lti_beratur_skor(peserta, 'G2-PORTO', NULL, 'PendingManual', 'portfolio') = 1, 'R2: gagal menyekat';
  -- Moodle pernah menerima FullyGraded (log 2xx) walaupun kerja kemudian diganti.
  SELECT * INTO kerja FROM public.lti_score_jobs WHERE resource_link_id = p_porto AND status = 'menunggu';
  INSERT INTO public.lti_score_log (job_id, status_http, badan)
    VALUES (kerja.id, 200, '{"gradingProgress":"FullyGraded"}');
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE id = kerja.id;
  ASSERT public.qm_lti_beratur_skor(peserta, 'G2-PORTO', NULL, 'PendingManual', 'portfolio') = 0, 'R2: log diabaikan';
  -- Lineitem baharu belum pernah menerima FullyGraded, walaupun ada sejarah digred di kelas lain.
  UPDATE public.lti_launch_users SET lineitem_url = 'https://kz-g2.example.test/li/baharu'
    WHERE user_id = peserta AND resource_link_id = p_porto;
  ASSERT public.qm_lti_beratur_skor(peserta, 'G2-PORTO', NULL, 'PendingManual', 'portfolio') = 1, 'R2: lineitem baharu';

  -- Senarai pautan: skop kelas, carian dan sasaran.
  SET LOCAL ROLE service_role;
  d := public.qm_lti_urus_senarai('pautan', ARRAY[kelas_a], NULL);
  ASSERT jsonb_array_length(d) = 1 AND d -> 0 ->> 'id' = pautan::text AND d -> 0 ->> 'emel' LIKE 'g2-%', 'pautan A';
  ASSERT public.qm_lti_urus_senarai('pautan', ARRAY[kelas_b], NULL) = '[]'::jsonb, 'pautan B';
  ASSERT public.qm_lti_urus_senarai('pautan', '{}'::uuid[], NULL) = '[]'::jsonb, 'tanpa kelas';
  ASSERT jsonb_array_length(public.qm_lti_urus_senarai('pautan', NULL, 'peserta g2')) = 1, 'carian';
  ASSERT public.qm_lti_urus_senarai('pautan', ARRAY[kelas_a], '@example.test') = '[]'::jsonb, 'carian e-mel pendidik';
  ASSERT jsonb_array_length(public.qm_lti_urus_senarai('pautan', NULL, '@example.test', true)) = 1, 'carian e-mel pentadbir';
  ASSERT public.qm_lti_urus_sasaran('pautan', pautan) -> 'kelas' = jsonb_build_array(kelas_a);
  ASSERT public.qm_lti_urus_sasaran('pautan', gen_random_uuid()) IS NULL;

  -- Kriteria 4: lulus padanan, pelancaran seterusnya terus masuk.
  RESET ROLE;
  INSERT INTO public.lti_padanan_menunggu (platform_id, lti_sub, emel_lti, nama_lti, peranan_lti, calon_user_id, context_id)
    VALUES (platform, 'sub-calon', 'calon@example.test', 'Calon G2', ARRAY['Learner'], calon, konteks_a)
    RETURNING id INTO padanan;
  SET LOCAL ROLE service_role;
  ASSERT jsonb_array_length(public.qm_lti_urus_senarai('padanan', ARRAY[kelas_a], NULL)) = 1;
  ASSERT public.qm_lti_urus_senarai('padanan', ARRAY[kelas_b], NULL) = '[]'::jsonb;
  ASSERT public.qm_lti_urus_padanan(pemilik, padanan, 'lulus') = 'ok';
  ASSERT public.qm_lti_urus_padanan(pemilik, padanan, 'lulus') = 'sudah_diputus';
  d := public.lti_padan_pengguna(platform, 'sub-calon', 'calon@example.test', 'Calon G2', ARRAY['Learner'], konteks_a);
  ASSERT d ->> 'keputusan' = 'pautan' AND d ->> 'userId' = calon::text, 'kriteria 4';

  -- S1: tolak selepas lulus membuang pautan; pelancaran seterusnya akaun baharu, tiada baris menunggu baharu.
  ASSERT public.qm_lti_urus_padanan(pemilik, padanan, 'tolak') = 'ok';
  d := public.lti_padan_pengguna(platform, 'sub-calon', 'calon@example.test', 'Calon G2', ARRAY['Learner'], konteks_a);
  ASSERT d ->> 'keputusan' = 'sintetik', 'S1';
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT FROM public.lti_user_links WHERE lti_sub = 'sub-calon');
  ASSERT (SELECT count(*) = 1 FROM public.lti_padanan_menunggu WHERE lti_sub = 'sub-calon');

  -- Nyahpaut: akaun, keahlian dan markah kekal.
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'G2-KOD', 88, kelas_a, porto, 'portfolio', now());
  SET LOCAL ROLE service_role;
  ASSERT public.qm_lti_urus_nyahpaut(pemilik, pautan) = 'ok';
  ASSERT public.qm_lti_urus_nyahpaut(pemilik, pautan) = 'tiada';
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT FROM public.lti_launch_users WHERE user_id = peserta);
  ASSERT EXISTS (SELECT FROM public.qm_class_members WHERE user_id = peserta AND class_id = kelas_a);
  ASSERT EXISTS (SELECT FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'G2-KOD');

  -- Kriteria 7: PDPA, tiada baris LTI tinggal, markah Kuizen kekal.
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan, emel_lti, nama_lti)
    VALUES (platform, 'sub-peserta', peserta, 'emel', 'peserta@example.test', 'Peserta G2') RETURNING id INTO pautan;
  INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub, lineitem_url)
    VALUES (peserta, p_a, 'sub-peserta', 'https://kz-g2.example.test/li/' || p_a);
  INSERT INTO public.lti_padanan_menunggu (platform_id, lti_sub, emel_lti, nama_lti, peranan_lti, calon_user_id, status)
    VALUES (platform, 'sub-peserta', 'peserta@example.test', 'Peserta G2', ARRAY['Learner'], peserta, 'diluluskan');
  PERFORM public.qm_lti_tunda_skor(peserta, 'G2-KOD', 'FullyGraded', 'kuiz', 'x');
  SET LOCAL ROLE service_role;
  d := public.qm_lti_urus_padam_data(pentadbir, pautan, false);
  ASSERT NOT (d ->> 'akaun_kosong')::boolean, 'e-mel sebenar bukan akaun kosong';
  RESET ROLE;
  ASSERT EXISTS (SELECT FROM public.lti_user_links WHERE id = pautan), 'semakan memadam';
  SET LOCAL ROLE service_role;
  PERFORM public.qm_lti_urus_padam_data(pentadbir, pautan, true);
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT FROM public.lti_user_links WHERE user_id = peserta);
  ASSERT NOT EXISTS (SELECT FROM public.lti_launch_users WHERE user_id = peserta);
  ASSERT NOT EXISTS (SELECT FROM public.lti_score_jobs WHERE user_id = peserta);
  ASSERT NOT EXISTS (SELECT FROM public.lti_score_log);
  ASSERT NOT EXISTS (SELECT FROM public.lti_skor_tertunda WHERE user_id = peserta);
  ASSERT NOT EXISTS (SELECT FROM public.lti_padanan_menunggu WHERE lti_sub = 'sub-peserta');
  ASSERT EXISTS (SELECT FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'G2-KOD');

  SET LOCAL ROLE service_role;
  d := public.qm_lti_urus_padam_data(pentadbir, pautan_sintetik, false);
  ASSERT (d ->> 'akaun_kosong')::boolean, 'akaun sintetik kosong';
  RESET ROLE;
  PERFORM public.qm_lti_kemas_pencapaian(sintetik, 'G2-KOD', 50, kelas_a, porto, 'portfolio', now());
  SET LOCAL ROLE service_role;
  d := public.qm_lti_urus_padam_data(pentadbir, pautan_sintetik, false);
  ASSERT NOT (d ->> 'akaun_kosong')::boolean, 'akaun sintetik ada markah';
  RESET ROLE;

  -- Tempoh simpanan 12 bulan.
  INSERT INTO public.lti_score_jobs (user_id, resource_link_id, topic_code, lineitem_url, lti_sub, score_given,
      grading_progress, sumber, status)
    VALUES (calon, p_a, 'G2-KOD', 'https://kz-g2.example.test/li/x', 's', 1, 'FullyGraded', 'kuiz', 'berjaya')
    RETURNING * INTO kerja;
  INSERT INTO public.lti_score_log (job_id, status_http, pada) VALUES
    (kerja.id, 200, now() - interval '13 months'), (kerja.id, 200, now() - interval '11 months');
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'sub-lama-berakaun', calon, 'cipta');
  INSERT INTO public.lti_padanan_menunggu
    (platform_id, lti_sub, emel_lti, nama_lti, peranan_lti, calon_user_id, status, diputus_pada)
  VALUES
    (platform, 'sub-lama-berakaun', 'a@example.test', 'A', ARRAY['Learner'], calon, 'ditolak', now() - interval '13 months'),
    (platform, 'sub-lama', 'b@example.test', 'B', ARRAY['Learner'], calon, 'ditolak', now() - interval '13 months');
  SET LOCAL ROLE service_role;
  d := public.qm_lti_bersih_data(12);
  ASSERT (d ->> 'log')::int = 1 AND (d ->> 'padanan')::int = 1 AND (d ->> 'nyahnama')::int = 1, 'bersih: ' || d::text;
  ASSERT (public.qm_lti_bersih_data() ->> 'nyahnama')::int = 0, 'bersih berulang';
  d := public.lti_padan_pengguna(platform, 'sub-lama', 'b@example.test', 'B', ARRAY['Learner'], konteks_a);
  ASSERT d ->> 'keputusan' = 'sintetik', 'S1 selepas pembersihan';
  RESET ROLE;
  ASSERT (SELECT emel_lti IS NULL AND nama_lti IS NULL AND calon_user_id IS NULL
    FROM public.lti_padanan_menunggu WHERE lti_sub = 'sub-lama');
  ASSERT EXISTS (SELECT FROM public.lti_padanan_menunggu WHERE lti_sub = 'sub-calon'), 'baris baharu dipadam';

  -- Semua tindakan direkod dalam audit.
  ASSERT (SELECT count(DISTINCT action) = 5 FROM public.qm_audit_log WHERE action LIKE 'lti.urus.%'), 'audit';
END $$;

ROLLBACK;
