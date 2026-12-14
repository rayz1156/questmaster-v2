-- KZ-LTI susulan D: pencapaian kuiz luput diganti percubaan sah terbaharu; yang sah ikut markah terbaik.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;

DO $$
DECLARE
  peserta uuid := gen_random_uuid();
  kelas uuid := gen_random_uuid();
  kuiz_a uuid := gen_random_uuid();
  kuiz_b uuid := gen_random_uuid();
  porto uuid := gen_random_uuid();
  a public.topic_achievements;
  lama timestamptz;

BEGIN
  INSERT INTO auth.users (id, email) VALUES (peserta, 'd2-' || peserta || '@example.test');
  INSERT INTO public.topic_code_settings (topic_code, tempoh_sah_hari) VALUES ('D2-LUPUT', 30), ('D2-CAMPUR', 30), ('D2-PORTO', 30);

  -- Kes 1: luput, markah sama menggantikan.
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-LUPUT', 90, kelas, kuiz_a, 'quiz');
  UPDATE public.topic_achievement_sources SET dicapai_pada = now() - interval '40 days' WHERE kuizen_user_id = peserta;
  UPDATE public.topic_achievements SET dicapai_pada = now() - interval '40 days' WHERE kuizen_user_id = peserta;
  ASSERT NOT EXISTS (SELECT FROM public.qm_lti_pencapaian_sah(peserta, 'D2-LUPUT'));
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-LUPUT', 90, kelas, kuiz_a, 'quiz');
  ASSERT (SELECT markah = 90 FROM public.qm_lti_pencapaian_sah(peserta, 'D2-LUPUT')), 'luput: markah sama';

  -- Kes 1b: luput, markah lebih rendah menggantikan.
  UPDATE public.topic_achievement_sources SET dicapai_pada = now() - interval '40 days' WHERE kuizen_user_id = peserta;
  UPDATE public.topic_achievements SET dicapai_pada = now() - interval '40 days' WHERE kuizen_user_id = peserta;
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-LUPUT', 60, kelas, kuiz_a, 'quiz');
  ASSERT (SELECT markah = 60 FROM public.qm_lti_pencapaian_sah(peserta, 'D2-LUPUT')), 'luput: markah rendah';

  -- Kes 2: masih sah, kekal ikut markah terbaik.
  SELECT * INTO a FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'D2-LUPUT';
  UPDATE public.topic_achievement_sources SET dicapai_pada = now() - interval '10 days' WHERE kuizen_user_id = peserta;
  UPDATE public.topic_achievements SET dicapai_pada = now() - interval '10 days' WHERE kuizen_user_id = peserta;
  lama := now() - interval '10 days';
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-LUPUT', 40, kelas, kuiz_a, 'quiz');
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-LUPUT', 60, kelas, kuiz_a, 'quiz');
  SELECT * INTO a FROM public.topic_achievements WHERE kuizen_user_id = peserta AND topic_code = 'D2-LUPUT';
  ASSERT a.markah_terbaik = 60 AND a.dicapai_pada = lama, 'sah: tidak patut berubah';
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-LUPUT', 70, kelas, kuiz_a, 'quiz');
  ASSERT (SELECT markah_terbaik = 70 FROM public.topic_achievements
    WHERE kuizen_user_id = peserta AND topic_code = 'D2-LUPUT'), 'sah: markah lebih tinggi';

  -- Rekod lama yang sudah luput tidak menimpa yang masih sah.
  PERFORM public.qm_lti_simpan_sumber(peserta, 'D2-LUPUT', 99, kelas, kuiz_a, 'quiz', now() - interval '60 days');
  ASSERT (SELECT markah = 70 FROM public.qm_lti_pencapaian_sah(peserta, 'D2-LUPUT')), 'isi lama menimpa';

  -- Kod tanpa tempoh sah tidak berubah.
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-KEKAL', 90, kelas, kuiz_a, 'quiz');
  UPDATE public.topic_achievement_sources SET dicapai_pada = now() - interval '900 days' WHERE topic_code = 'D2-KEKAL';
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-KEKAL', 10, kelas, kuiz_a, 'quiz');
  ASSERT (SELECT markah = 90 FROM public.qm_lti_pencapaian_sah(peserta, 'D2-KEKAL')), 'tanpa tempoh';

  -- Sumber lain: kuiz A luput 90, percubaan sah kuiz B 50 dipilih.
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-CAMPUR', 90, kelas, kuiz_a, 'quiz');
  UPDATE public.topic_achievement_sources SET dicapai_pada = now() - interval '40 days' WHERE topic_code = 'D2-CAMPUR';
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-CAMPUR', 50, kelas, kuiz_b, 'quiz');
  ASSERT (SELECT markah = 50 FROM public.qm_lti_pencapaian_sah(peserta, 'D2-CAMPUR')), 'sumber lain';

  -- P1 tidak berubah: penilaian portfolio terkini menggantikan sumbernya walaupun lebih rendah,
  -- dan sumber portfolio tidak diturunkan kedudukan kerana umur.
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-PORTO', 80, kelas, porto, 'portfolio', now() - interval '40 days');
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-PORTO', 50, kelas, kuiz_a, 'quiz');
  ASSERT (SELECT markah_terbaik = 80 AND sumber_jenis = 'portfolio' FROM public.topic_achievements
    WHERE kuizen_user_id = peserta AND topic_code = 'D2-PORTO'), 'portfolio: kedudukan';
  PERFORM public.qm_lti_kemas_pencapaian(peserta, 'D2-PORTO', 30, kelas, porto, 'portfolio', now());
  ASSERT (SELECT markah = 50 FROM public.qm_lti_pencapaian_sah(peserta, 'D2-PORTO')), 'portfolio: dinilai semula';
END $$;

ROLLBACK;
