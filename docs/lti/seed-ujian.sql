\set ON_ERROR_STOP on
BEGIN;

-- ID tetap untuk lekapan setempat dan larian semula.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'auth.users'::regclass AND tgfoid = 'public.qm_handle_new_user()'::regprocedure
      AND NOT tgisinternal AND tgenabled <> 'D'
  ) THEN
    CREATE TRIGGER kz_lti_i1_auth_user AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.qm_handle_new_user();
  END IF;
END;
$$;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email,
       extensions.crypt('Kuizen-Ujian-2026!', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('role', role, 'display_name', nama),
       now(), now(), '', '', '', ''
FROM (VALUES
  ('00000000-0000-4000-8000-000000000101', 'pendidik@kuizen.invalid', 'educator', 'Pendidik Ujian'),
  ('00000000-0000-4000-8000-000000000102', 'peserta1@kuizen.invalid', 'participant', 'Peserta Ujian 1'),
  ('00000000-0000-4000-8000-000000000103', 'peserta2@kuizen.invalid', 'participant', 'Peserta Ujian 2')
) AS pengguna(id,email,role,nama)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
SELECT id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now()
FROM auth.users
WHERE id IN ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102',
             '00000000-0000-4000-8000-000000000103')
ON CONFLICT (provider_id, provider) DO NOTHING;

UPDATE public.qm_profiles
SET approved = true, plan = 'pro', max_classes_owned = 3, max_classes_as_coeducator = 3,
    max_live_players = 40, max_quizzes_owned = 10
WHERE id = '00000000-0000-4000-8000-000000000101'
  AND (NOT approved OR plan <> 'pro');

INSERT INTO public.qm_classes (id, owner_id, name, join_code, scoring_mode) VALUES
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000101', 'Latihan ujian', 'LATIHAN1', 'individual'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000101', 'MC ujian', 'MCUJIAN1', 'individual')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.qm_class_members (class_id, user_id)
SELECT kelas.id, peserta.id
FROM (VALUES ('00000000-0000-4000-8000-000000000201'::uuid), ('00000000-0000-4000-8000-000000000202'::uuid)) kelas(id)
CROSS JOIN (VALUES ('00000000-0000-4000-8000-000000000102'::uuid), ('00000000-0000-4000-8000-000000000103'::uuid)) peserta(id)
ON CONFLICT (class_id, user_id) DO NOTHING;

INSERT INTO public.qm_live_quizzes (id, class_id, owner_id, title) VALUES
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000101', 'TEST-T01'),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000101', 'TEST-T02')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.qm_live_questions (id, quiz_id, order_idx, prompt, options, correct_key) VALUES
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000301', 0,
   'Berapa 2 + 2?', '[{"key":"A","text":"4"},{"key":"B","text":"5"}]', 'A'),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000302', 0,
   'Berapa 3 + 3?', '[{"key":"A","text":"5"},{"key":"B","text":"6"}]', 'B')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.qm_hunts (id, class_id, owner_id, title, status, invite_code) VALUES
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000101',
   'TEST-PF1', 'active', 'PFTEST')
ON CONFLICT (id) DO NOTHING;

-- Pagar D menggunakan identiti pendidik. Cawangan asas menggunakan tajuk sebagai label ujian.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'qm_live_quizzes' AND column_name = 'topic_code') THEN
    UPDATE public.qm_live_quizzes SET topic_code = title
    WHERE id IN ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000302')
      AND topic_code IS DISTINCT FROM title;
    UPDATE public.qm_hunts SET topic_code = title
    WHERE id = '00000000-0000-4000-8000-000000000501' AND topic_code IS DISTINCT FROM title;
  END IF;
END;
$$;

COMMIT;
