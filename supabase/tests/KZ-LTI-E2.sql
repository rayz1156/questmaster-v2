-- KZ-LTI-E2: baris gilir skor. Jalankan pada skema ujian selepas semua migrasi LTI.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;

DO $$
DECLARE
  pemilik uuid := gen_random_uuid();
  peserta uuid := gen_random_uuid();
  tanpa uuid := gen_random_uuid();
  platform uuid;
  kelas uuid;
  konteks uuid;
  p_kuiz uuid;
  p_porto uuid;
  p_luput uuid;
  p_betul uuid;
  kuiz uuid;
  porto uuid := gen_random_uuid();
  betul uuid := gen_random_uuid();
  hantaran public.qm_portfolio_submissions;
  k public.lti_score_jobs;
  t record;
  t2 record;
  d jsonb;
  soalan uuid[] := array(SELECT gen_random_uuid() FROM generate_series(1, 10));
  larian uuid;
BEGIN
  INSERT INTO auth.users (id, email)
  SELECT u, 'e2-' || u || '@example.test' FROM unnest(ARRAY[pemilik, peserta, tanpa]) AS x(u);
  UPDATE public.qm_profiles SET role = 'educator', approved = true, plan = 'pro' WHERE id = pemilik;
  UPDATE public.qm_profiles SET role = 'participant', approved = true WHERE id IN (peserta, tanpa);
  PERFORM set_config('request.jwt.claim.sub', pemilik::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pemilik)::text, true);

  INSERT INTO public.qm_classes (owner_id, name) VALUES (pemilik, 'Kelas E2') RETURNING id INTO kelas;
  INSERT INTO public.qm_class_members (class_id, user_id) VALUES (kelas, peserta), (kelas, tanpa);
  INSERT INTO public.qm_live_quizzes (class_id, owner_id, title, topic_code)
    VALUES (kelas, pemilik, 'Kuiz E2', 'E2-KUIZ') RETURNING id INTO kuiz;
  INSERT INTO public.qm_hunts (id, class_id, owner_id, title, portfolio_individu, status, topic_code) VALUES
    (porto, kelas, pemilik, 'Portfolio E2', true, 'active', 'E2-PORTO'),
    (betul, kelas, pemilik, 'Pembetulan E2', true, 'active', 'E2-BETUL');

  INSERT INTO public.lti_platforms (issuer, client_id, deployment_ids, status, auth_login_url, auth_token_url, jwks_url)
    VALUES ('https://kz-e2.example.test', 'kuizen', ARRAY['d'], 'aktif',
      'https://kz-e2.example.test/auth', 'https://kz-e2.example.test/token', 'https://kz-e2.example.test/jwks')
    RETURNING id INTO platform;
  INSERT INTO public.lti_contexts (platform_id, deployment_id, context_id, class_id)
    VALUES (platform, 'd', 'e2', kelas) RETURNING id INTO konteks;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks, 'kuiz', 'E2-KUIZ') RETURNING id INTO p_kuiz;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks, 'porto', 'E2-PORTO') RETURNING id INTO p_porto;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks, 'luput', 'E2-LUPUT') RETURNING id INTO p_luput;
  INSERT INTO public.lti_resource_links (context_id, resource_link_id, topic_code)
    VALUES (konteks, 'betul', 'E2-BETUL') RETURNING id INTO p_betul;
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan)
    VALUES (platform, 'sub-peserta', peserta, 'emel');
  INSERT INTO public.lti_launch_users (user_id, resource_link_id, lti_sub, lineitem_url)
  SELECT peserta, x, 'sub-peserta', 'https://kz-e2.example.test/li/' || x
  FROM unnest(ARRAY[p_kuiz, p_porto, p_luput, p_betul]) AS x;

  -- Akses: klien tidak boleh mengarang markah atau membaca baris gilir.
  ASSERT NOT has_table_privilege('authenticated', 'public.lti_score_jobs', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT NOT has_table_privilege('anon', 'public.lti_score_log', 'SELECT,INSERT,UPDATE,DELETE');
  ASSERT (SELECT bool_and(relrowsecurity) FROM pg_class
    WHERE oid IN ('public.lti_score_jobs'::regclass, 'public.lti_score_log'::regclass));
  ASSERT (SELECT bool_and(NOT has_function_privilege(r, f, 'EXECUTE'))
    FROM unnest(ARRAY['anon', 'authenticated']) AS r, unnest(ARRAY[
      'public.qm_lti_beratur_skor(uuid,text,int,text,text)',
      'public.qm_lti_ambil_skor(int)',
      'public.qm_lti_mula_skor(uuid,uuid)',
      'public.qm_lti_siap_skor(uuid,uuid,int,text,int,timestamptz,int,jsonb,text)']) AS f);

  -- Kriteria 1: kuiz 80 selepas pelancaran, satu kerja FullyGraded 80.
  INSERT INTO public.qm_solo_runs (quiz_id, user_id, nickname, token_hash, question_ids, correct)
    VALUES (kuiz, peserta, 'p', 'x', soalan, 8) RETURNING id INTO larian;
  UPDATE public.qm_solo_runs SET status = 'finished', finished_at = now() WHERE id = larian;
  ASSERT (SELECT count(*) = 1 FROM public.lti_score_jobs WHERE user_id = peserta), 'kriteria 1: bilangan';
  SELECT * INTO k FROM public.lti_score_jobs WHERE resource_link_id = p_kuiz;
  ASSERT k.score_given = 80 AND k.grading_progress = 'FullyGraded' AND k.sumber = 'kuiz'
    AND k.status = 'menunggu', 'kriteria 1: isi';

  -- Pekerja: ambil sekali sahaja, kemudian berjaya.
  SET LOCAL ROLE service_role;
  SELECT * INTO t FROM public.qm_lti_ambil_skor(20);
  ASSERT t.kerja_id = k.id;
  ASSERT NOT EXISTS (SELECT FROM public.qm_lti_ambil_skor(20)), 'kerja diambil dua kali';
  d := public.qm_lti_mula_skor(t.kerja_id, t.kerja_tuntutan);
  ASSERT (d ->> 'markah')::int = 80 AND d ->> 'sub' = 'sub-peserta' AND d -> 'platform' ->> 'client_id' = 'kuizen';
  ASSERT public.qm_lti_mula_skor(t.kerja_id, gen_random_uuid()) IS NULL;
  PERFORM public.qm_lti_siap_skor(t.kerja_id, t.kerja_tuntutan, 1, 'berjaya', 0, NULL, 200, '{"scoreGiven":80}', NULL);
  RESET ROLE;
  ASSERT (SELECT status = 'berjaya' FROM public.lti_score_jobs WHERE id = k.id);

  -- Kriteria 2: ulang 70 tiada kerja baharu; 90 kerja 90.
  INSERT INTO public.qm_solo_runs (quiz_id, user_id, nickname, token_hash, question_ids, correct)
    VALUES (kuiz, peserta, 'p', 'x', soalan, 7) RETURNING id INTO larian;
  UPDATE public.qm_solo_runs SET status = 'finished', finished_at = now() WHERE id = larian;
  ASSERT (SELECT count(*) = 1 FROM public.lti_score_jobs WHERE resource_link_id = p_kuiz), 'kriteria 2: 70';
  -- Peristiwa sama (pelancaran semula) juga tidak diganda.
  ASSERT public.qm_lti_beratur_skor(peserta, 'E2-KUIZ', 80, 'FullyGraded', 'lama') = 0, 'pendua selepas berjaya';
  INSERT INTO public.qm_solo_runs (quiz_id, user_id, nickname, token_hash, question_ids, correct)
    VALUES (kuiz, peserta, 'p', 'x', soalan, 9) RETURNING id INTO larian;
  UPDATE public.qm_solo_runs SET status = 'finished', finished_at = now() WHERE id = larian;
  ASSERT (SELECT count(*) = 2 FROM public.lti_score_jobs WHERE resource_link_id = p_kuiz), 'kriteria 2: 90';
  ASSERT (SELECT score_given = 90 FROM public.lti_score_jobs WHERE resource_link_id = p_kuiz AND status = 'menunggu');

  -- Gabung kerja menunggu; skor yang berubah semasa dihantar tidak hilang.
  ASSERT public.qm_lti_beratur_skor(peserta, 'E2-KUIZ', 90, 'FullyGraded', 'lama') = 0;
  SET LOCAL ROLE service_role;
  SELECT * INTO t FROM public.qm_lti_ambil_skor(20);
  d := public.qm_lti_mula_skor(t.kerja_id, t.kerja_tuntutan);
  RESET ROLE;
  ASSERT public.qm_lti_beratur_skor(peserta, 'E2-KUIZ', 95, 'FullyGraded', 'kuiz') = 1;
  SET LOCAL ROLE service_role;
  PERFORM public.qm_lti_siap_skor(t.kerja_id, t.kerja_tuntutan, (d ->> 'versi')::int,
    'berjaya', 0, NULL, 200, '{}', NULL);
  RESET ROLE;
  SELECT * INTO k FROM public.lti_score_jobs WHERE id = t.kerja_id;
  ASSERT k.status = 'menunggu' AND k.score_given = 95 AND k.cubaan = 0, 'skor baharu hilang';

  -- Cubaan semula: belum tiba masanya, tidak diambil. Pekerja mati: dilepaskan selepas 5 minit.
  SET LOCAL ROLE service_role;
  SELECT * INTO t FROM public.qm_lti_ambil_skor(20);
  PERFORM public.qm_lti_siap_skor(t.kerja_id, t.kerja_tuntutan, k.versi,
    'menunggu', 1, now() + interval '1 minute', 503, '{}', 'HTTP 503');
  ASSERT NOT EXISTS (SELECT FROM public.qm_lti_ambil_skor(20)), 'diambil sebelum masa cubaan';
  RESET ROLE;
  UPDATE public.lti_score_jobs SET cuba_selepas = now() WHERE id = k.id;
  SET LOCAL ROLE service_role;
  SELECT * INTO t FROM public.qm_lti_ambil_skor(20);
  RESET ROLE;
  UPDATE public.lti_score_jobs SET dikemas_pada = now() - interval '6 minutes' WHERE id = k.id;
  SET LOCAL ROLE service_role;
  SELECT * INTO t2 FROM public.qm_lti_ambil_skor(20);
  ASSERT t2.kerja_id = t.kerja_id AND t2.kerja_tuntutan <> t.kerja_tuntutan, 'pegangan basi tidak dilepaskan';
  ASSERT public.qm_lti_mula_skor(t.kerja_id, t.kerja_tuntutan) IS NULL, 'pegangan lama masih sah';
  -- Pekerja lama melapor lewat: direkod dalam log sahaja.
  PERFORM public.qm_lti_siap_skor(t.kerja_id, t.kerja_tuntutan, k.versi, 'berjaya', 0, NULL, 200, '{}', NULL);
  ASSERT (SELECT status = 'berjalan' AND cubaan = 2 FROM public.lti_score_jobs WHERE id = k.id);
  PERFORM public.qm_lti_siap_skor(t2.kerja_id, t2.kerja_tuntutan, k.versi, 'gagal', 5, NULL, 503, '{}', 'HTTP 503');
  ASSERT (SELECT status = 'gagal' AND cubaan = 5 FROM public.lti_score_jobs WHERE id = k.id);
  RESET ROLE;
  -- Selepas gagal, pelancaran seterusnya boleh mencuba semula.
  ASSERT public.qm_lti_beratur_skor(peserta, 'E2-KUIZ', 95, 'FullyGraded', 'lama') = 1;
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE user_id = peserta AND status = 'menunggu';

  -- Kriteria 3: portfolio dihantar, PendingManual tanpa markah; digred 75, FullyGraded 75.
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_submit(peserta, porto, kelas, 'Versi satu', NULL, NULL);
  RESET ROLE;
  SELECT * INTO k FROM public.lti_score_jobs WHERE resource_link_id = p_porto;
  ASSERT k.grading_progress = 'PendingManual' AND k.score_given IS NULL AND k.sumber = 'portfolio', 'kriteria 3: hantar';
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE id = k.id;
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_review(pemilik, porto, kelas, hantaran.id, 'grade', 75, NULL, hantaran.versi);
  RESET ROLE;
  ASSERT (SELECT count(*) = 2 FROM public.lti_score_jobs WHERE resource_link_id = p_porto), 'kriteria 3: bilangan';
  SELECT * INTO k FROM public.lti_score_jobs WHERE resource_link_id = p_porto AND status = 'menunggu';
  ASSERT k.grading_progress = 'FullyGraded' AND k.score_given = 75, 'kriteria 3: gred';

  -- Regresi R2 (P2): selepas FullyGraded, pembetulan dan hantaran semula tidak menghantar PendingManual.
  -- Kerja 75 masih menunggu, jadi ia juga tidak boleh ditimpa.
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_review(pemilik, porto, kelas, hantaran.id, 'revise', NULL, 'Baiki', hantaran.versi);
  hantaran := public.qm_portfolio_submit(peserta, porto, kelas, 'Versi dua', NULL, NULL);
  RESET ROLE;
  ASSERT (SELECT count(*) = 2 AND count(*) FILTER (WHERE status = 'menunggu'
      AND grading_progress = 'FullyGraded' AND score_given = 75) = 1
    FROM public.lti_score_jobs WHERE resource_link_id = p_porto), 'R2: menunggu ditimpa';
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE id = k.id;
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_review(pemilik, porto, kelas, hantaran.id, 'revise', NULL, 'Baiki lagi', hantaran.versi);
  hantaran := public.qm_portfolio_submit(peserta, porto, kelas, 'Versi tiga', NULL, NULL);
  RESET ROLE;
  ASSERT (SELECT count(*) = 2 FROM public.lti_score_jobs WHERE resource_link_id = p_porto), 'R2: PendingManual dihantar';

  -- S3: penilaian semula yang lebih rendah dihantar apa adanya.
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_review(pemilik, porto, kelas, hantaran.id, 'grade', 40, NULL, hantaran.versi);
  RESET ROLE;
  ASSERT (SELECT count(*) = 3 AND count(*) FILTER (WHERE status = 'menunggu' AND score_given = 40) = 1
    FROM public.lti_score_jobs WHERE resource_link_id = p_porto), 'S3: markah turun';

  -- Belum pernah FullyGraded: permintaan pembetulan dan hantaran semula menghantar PendingManual semula.
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_submit(peserta, betul, kelas, 'Satu', NULL, NULL);
  RESET ROLE;
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE resource_link_id = p_betul;
  SET LOCAL ROLE service_role;
  -- Hantar semula tanpa permintaan pembetulan: bukan peristiwa PendingManual baharu.
  hantaran := public.qm_portfolio_submit(peserta, betul, kelas, 'Satu dibaiki', NULL, NULL);
  RESET ROLE;
  ASSERT (SELECT count(*) = 1 FROM public.lti_score_jobs WHERE resource_link_id = p_betul);
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_review(pemilik, betul, kelas, hantaran.id, 'revise', NULL, 'Baiki', hantaran.versi);
  RESET ROLE;
  ASSERT (SELECT count(*) = 2 FROM public.lti_score_jobs WHERE resource_link_id = p_betul), 'pembetulan';
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE resource_link_id = p_betul;
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_submit(peserta, betul, kelas, 'Dua', NULL, NULL);
  RESET ROLE;
  ASSERT (SELECT count(*) = 3 AND bool_and(grading_progress = 'PendingManual' AND score_given IS NULL)
    FROM public.lti_score_jobs WHERE resource_link_id = p_betul), 'selepas pembetulan';

  -- Kriteria 5: pencapaian luput tidak dimasukkan ke baris gilir.
  INSERT INTO public.topic_code_settings (topic_code, tempoh_sah_hari) VALUES ('E2-LUPUT', 1);
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'E2-LUPUT', 85, kelas, porto, 'portfolio', now() - interval '2 days');
  ASSERT EXISTS (SELECT FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'E2-LUPUT');
  ASSERT NOT EXISTS (SELECT FROM public.qm_lti_pencapaian_sah(peserta, 'E2-LUPUT'));
  ASSERT NOT EXISTS (SELECT FROM public.lti_score_jobs WHERE resource_link_id = p_luput), 'kriteria 5';

  -- Kriteria 9: peserta tanpa pelancaran LTI tiada kerja.
  INSERT INTO public.qm_solo_runs (quiz_id, user_id, nickname, token_hash, question_ids, correct)
    VALUES (kuiz, tanpa, 't', 'x', soalan, 10) RETURNING id INTO larian;
  UPDATE public.qm_solo_runs SET status = 'finished', finished_at = now() WHERE id = larian;
  ASSERT EXISTS (SELECT FROM public.topic_achievements WHERE kuizen_user_id = tanpa);
  ASSERT NOT EXISTS (SELECT FROM public.lti_score_jobs WHERE user_id = tanpa), 'kriteria 9';

  -- Kriteria 7: ralat baris gilir tidak menggagalkan penggredan.
  ALTER TABLE public.lti_score_jobs ADD CONSTRAINT e2_rosak CHECK (false) NOT VALID;
  INSERT INTO public.qm_solo_runs (quiz_id, user_id, nickname, token_hash, question_ids, correct)
    VALUES (kuiz, peserta, 'p', 'x', soalan, 10) RETURNING id INTO larian;
  UPDATE public.qm_solo_runs SET status = 'finished', finished_at = now() WHERE id = larian;
  ASSERT (SELECT markah_terbaik = 100 FROM public.topic_achievements
    WHERE kuizen_user_id = peserta AND topic_code = 'E2-KUIZ'), 'kriteria 7: pencapaian';
  SET LOCAL ROLE service_role;
  hantaran := public.qm_portfolio_review(pemilik, betul, kelas, hantaran.id, 'grade', 66, NULL, hantaran.versi);
  RESET ROLE;
  ASSERT (SELECT status = 'graded' AND score = 66 FROM public.qm_portfolio_submissions WHERE id = hantaran.id),
    'kriteria 7: gred portfolio';
  ALTER TABLE public.lti_score_jobs DROP CONSTRAINT e2_rosak;

  -- Platform dinyahaktifkan selepas beratur: tidak dihantar, direkod gagal.
  ASSERT public.qm_lti_beratur_skor(peserta, 'E2-KUIZ', 100, 'FullyGraded', 'kuiz') = 1;
  UPDATE public.lti_score_jobs SET status = 'berjaya' WHERE user_id = peserta AND resource_link_id <> p_kuiz;
  UPDATE public.lti_platforms SET status = 'nyahaktif' WHERE id = platform;
  SET LOCAL ROLE service_role;
  SELECT * INTO t FROM public.qm_lti_ambil_skor(20);
  ASSERT public.qm_lti_mula_skor(t.kerja_id, t.kerja_tuntutan) IS NULL;
  ASSERT (SELECT status = 'gagal' FROM public.lti_score_jobs WHERE id = t.kerja_id);
  ASSERT (SELECT count(*) = 1 FROM public.lti_score_log WHERE job_id = t.kerja_id AND ralat IS NOT NULL);
  RESET ROLE;
END $$;

ROLLBACK;
