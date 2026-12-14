CREATE OR REPLACE FUNCTION public.qm_handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_meta_role text;
  v_role      text;
  v_approved  boolean;
BEGIN
  v_meta_role := lower(nullif(btrim(NEW.raw_user_meta_data->>'role'), ''));

  -- Hanya 'educator' diterima daripada metadata pendaftaran. Peranan
  -- pentadbir tidak boleh datang daripada borang yang diisi pengguna.
  IF v_meta_role = 'educator' THEN
    v_role := 'educator';
    v_approved := false;
  ELSE
    v_role := 'participant';
    v_approved := true;
  END IF;

  INSERT INTO public.qm_profiles (id, role, display_name, approved, suspended, created_at)
  VALUES (NEW.id, v_role,
          COALESCE(NEW.raw_user_meta_data->>'display_name',
                   NEW.raw_user_meta_data->>'name',
                   split_part(NEW.email, '@', 1)),
          v_approved, false, NOW())
  ON CONFLICT (id) DO NOTHING;

  -- Tuntut jemputan kumpulan yang menunggu emel ini. Gagal tidak boleh
  -- menggagalkan pendaftaran, jadi ralat ditelan dengan amaran sahaja.
  IF NEW.raw_user_meta_data->>'lti_cipta' = 'true' THEN
    RETURN NEW;
  END IF;
  BEGIN
    PERFORM public.qm_claim_team_invites(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'qm_claim_team_invites failed for %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'qm_handle_new_user failed for %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$fn$;

CREATE TABLE public.lti_user_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id uuid NOT NULL REFERENCES public.lti_platforms ON DELETE CASCADE,
  lti_sub text NOT NULL, user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  cara_padan text NOT NULL CHECK (cara_padan IN ('pautan','emel','cipta','sintetik','lulus_manual')),
  emel_lti text, nama_lti text, dicipta_pada timestamptz NOT NULL DEFAULT now(),
  launch_terakhir timestamptz NOT NULL DEFAULT now(), UNIQUE (platform_id, lti_sub)
);
CREATE INDEX lti_user_links_user_id_idx ON public.lti_user_links (user_id);

CREATE TABLE public.lti_contexts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id uuid NOT NULL REFERENCES public.lti_platforms ON DELETE CASCADE,
  deployment_id text NOT NULL, context_id text NOT NULL, tajuk text, label text,
  class_id uuid REFERENCES public.qm_classes ON DELETE SET NULL, nrps_url text,
  dicipta_pada timestamptz NOT NULL DEFAULT now(), UNIQUE (platform_id, deployment_id, context_id)
);
CREATE TABLE public.lti_resource_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  context_id uuid NOT NULL REFERENCES public.lti_contexts ON DELETE CASCADE,
  resource_link_id text NOT NULL, tajuk text, topic_code text, lineitem_url text,
  dikemas_pada timestamptz NOT NULL DEFAULT now(), UNIQUE (context_id, resource_link_id)
);
CREATE TABLE public.lti_launch_users (
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  resource_link_id uuid NOT NULL REFERENCES public.lti_resource_links ON DELETE CASCADE,
  lineitem_url text, lti_sub text NOT NULL, launch_terakhir timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_link_id)
);
CREATE TABLE public.lti_padanan_menunggu (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id uuid NOT NULL REFERENCES public.lti_platforms ON DELETE CASCADE,
  lti_sub text NOT NULL, emel_lti text, nama_lti text, peranan_lti text[] NOT NULL,
  calon_user_id uuid REFERENCES auth.users ON DELETE CASCADE,
  context_id uuid REFERENCES public.lti_contexts ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu','diluluskan','ditolak')),
  diputus_oleh uuid REFERENCES auth.users ON DELETE SET NULL, diputus_pada timestamptz,
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX lti_satu_padanan_menunggu ON public.lti_padanan_menunggu (platform_id, lti_sub)
  WHERE status = 'menunggu';

DO $$
DECLARE jadual text;
BEGIN
  FOREACH jadual IN ARRAY ARRAY['lti_user_links','lti_contexts','lti_resource_links','lti_launch_users','lti_padanan_menunggu']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', jadual);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', jadual);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', jadual);
  END LOOP;
END $$;

CREATE TABLE public.lti_penolakan_ahli_kelas (
  class_id uuid NOT NULL REFERENCES public.qm_classes ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.qm_profiles ON DELETE CASCADE,
  dibuang_pada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, user_id)
);
ALTER TABLE public.lti_penolakan_ahli_kelas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lti_penolakan_ahli_kelas FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.lti_penolakan_ahli_kelas TO service_role;

CREATE FUNCTION public.lti_rekod_ahli_dibuang()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Pemadaman oleh pemilik atau pendidik direkod walaupun kelas belum dipautkan.
  IF auth.uid() IS NOT NULL AND auth.uid() <> OLD.user_id AND EXISTS (
    SELECT 1 FROM public.qm_classes WHERE id = OLD.class_id AND owner_id = auth.uid()
    UNION ALL
    SELECT 1 FROM public.qm_class_educators
      WHERE class_id = OLD.class_id AND educator_id = auth.uid() AND accepted_at IS NOT NULL
  ) AND EXISTS (SELECT 1 FROM public.qm_profiles WHERE id = OLD.user_id) THEN
    INSERT INTO public.lti_penolakan_ahli_kelas (class_id, user_id)
      VALUES (OLD.class_id, OLD.user_id)
      ON CONFLICT (class_id, user_id) DO UPDATE SET dibuang_pada = excluded.dibuang_pada;
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.lti_rekod_ahli_dibuang() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lti_rekod_ahli_dibuang AFTER DELETE ON public.qm_class_members
  FOR EACH ROW EXECUTE FUNCTION public.lti_rekod_ahli_dibuang();

CREATE FUNCTION public.lti_semak_akaun(p_user uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT current_setting('role', true) = 'service_role' AND EXISTS (
    SELECT 1 FROM auth.users u JOIN public.qm_profiles p ON p.id = u.id
    WHERE u.id = p_user AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now()) AND NOT p.suspended
  );
$$;
REVOKE ALL ON FUNCTION public.lti_semak_akaun(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lti_semak_akaun(uuid) TO service_role;

CREATE FUNCTION public.lti_daftar_ahli_kelas(p_class uuid, p_user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  kelas public.qm_classes%ROWTYPE;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO kelas FROM public.qm_classes WHERE id = p_class FOR SHARE;
  IF NOT FOUND THEN RETURN 'kelas_tiada'; END IF;
  IF kelas.is_archived THEN RETURN 'kelas_diarkib'; END IF;
  IF kelas.ended_at IS NOT NULL THEN RETURN 'kelas_tamat'; END IF;
  IF NOT public.lti_semak_akaun(p_user) THEN RETURN 'akaun_disekat'; END IF;

  -- Jika pemadaman sedang berjalan, tunggu sebelum membaca rekod penyingkiran.
  PERFORM 1 FROM public.qm_class_members WHERE class_id = p_class AND user_id = p_user FOR KEY SHARE;
  IF EXISTS (SELECT 1 FROM public.lti_penolakan_ahli_kelas WHERE class_id = p_class AND user_id = p_user) THEN
    RETURN 'peserta_dibuang';
  END IF;
  INSERT INTO public.qm_class_members (class_id, user_id)
    VALUES (p_class, p_user) ON CONFLICT (class_id, user_id) DO NOTHING;
  -- Semak semula jika INSERT menunggu pemadaman ahli yang baru diwujudkan.
  IF FOUND AND EXISTS (
    SELECT 1 FROM public.lti_penolakan_ahli_kelas WHERE class_id = p_class AND user_id = p_user
  ) THEN
    DELETE FROM public.qm_class_members WHERE class_id = p_class AND user_id = p_user;
    RETURN 'peserta_dibuang';
  END IF;
  RETURN 'daftar';
END $$;
REVOKE ALL ON FUNCTION public.lti_daftar_ahli_kelas(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lti_daftar_ahli_kelas(uuid,uuid) TO service_role;

CREATE FUNCTION public.lti_padan_pengguna(p_platform uuid, p_sub text, p_emel text, p_nama text,
  p_peranan text[], p_konteks uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  pengguna uuid;
  calon_peranan text;
  emel_disahkan boolean;
  emel_bertindih boolean := false;
  pautan uuid;
  cara text;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_platform, p_sub)::text, 0));
  p_emel := nullif(lower(regexp_replace(p_emel, '^[[:space:]]+|[[:space:]]+$', '', 'g')), '');
  IF p_emel ~ '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?$' THEN p_emel := NULL; END IF;

  SELECT user_id INTO pengguna FROM public.lti_user_links WHERE platform_id = p_platform AND lti_sub = p_sub;
  IF FOUND THEN
    IF NOT public.lti_semak_akaun(pengguna) THEN RETURN jsonb_build_object('keputusan', 'akaun_disekat'); END IF;
    UPDATE public.lti_user_links SET launch_terakhir = now() WHERE platform_id = p_platform AND lti_sub = p_sub;
    RETURN jsonb_build_object('keputusan', 'pautan', 'userId', pengguna);
  END IF;
  IF EXISTS (SELECT 1 FROM public.lti_padanan_menunggu
    WHERE platform_id = p_platform AND lti_sub = p_sub AND status = 'ditolak') THEN
    RETURN jsonb_build_object('keputusan', 'sintetik');
  END IF;
  IF EXISTS (SELECT 1 FROM public.lti_padanan_menunggu
    WHERE platform_id = p_platform AND lti_sub = p_sub AND status = 'menunggu') THEN
    RETURN jsonb_build_object('keputusan', 'menunggu');
  END IF;

  IF p_emel IS NULL THEN RETURN jsonb_build_object('keputusan', 'cipta'); END IF;
  BEGIN
    -- Kunci akaun sasaran agar dua sub tidak boleh memautnya serentak.
    SELECT u.id, u.email_confirmed_at IS NOT NULL INTO STRICT pengguna, emel_disahkan
      FROM auth.users u WHERE lower(u.email) = p_emel AND u.deleted_at IS NULL FOR NO KEY UPDATE;
  EXCEPTION
    WHEN no_data_found THEN RETURN jsonb_build_object('keputusan', 'cipta');
    WHEN too_many_rows THEN
      pengguna := NULL;
      emel_bertindih := true;
  END;

  SELECT role INTO calon_peranan FROM public.qm_profiles WHERE id = pengguna FOR SHARE;
  IF calon_peranan IS NOT NULL AND NOT public.lti_semak_akaun(pengguna) THEN
    RETURN jsonb_build_object('keputusan', 'akaun_disekat');
  END IF;
  IF NOT emel_bertindih AND calon_peranan = 'participant' AND emel_disahkan AND NOT EXISTS (
    SELECT 1 FROM public.lti_user_links WHERE user_id = pengguna
      AND (platform_id, lti_sub) <> (p_platform, p_sub)
  ) THEN
    cara := 'emel';
    INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan, emel_lti, nama_lti)
      VALUES (p_platform, p_sub, pengguna, cara, p_emel, p_nama) RETURNING id INTO pautan;
  ELSE
    cara := 'menunggu';
  END IF;
  INSERT INTO public.lti_padanan_menunggu
    (platform_id, lti_sub, emel_lti, nama_lti, peranan_lti, calon_user_id, context_id, status, diputus_pada)
    VALUES (p_platform, p_sub, p_emel, p_nama, p_peranan, pengguna, p_konteks,
      CASE WHEN cara = 'emel' THEN 'diluluskan' ELSE 'menunggu' END,
      CASE WHEN cara = 'emel' THEN now() END);
  INSERT INTO public.qm_audit_log (action, target_type, target_id, meta)
    VALUES ('lti.padan.' || cara, 'lti_platform', p_platform::text,
      jsonb_strip_nulls(jsonb_build_object('domain', substring(p_emel FROM '@([^@]+)$'),
        'user_id', pengguna, 'pautan_id', pautan)));
  IF cara = 'menunggu' THEN RETURN jsonb_build_object('keputusan', cara); END IF;
  RETURN jsonb_build_object('keputusan', cara, 'userId', pengguna);
END $$;
REVOKE ALL ON FUNCTION public.lti_padan_pengguna(uuid,text,text,text,text[],uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lti_padan_pengguna(uuid,text,text,text,text[],uuid) TO service_role;

-- GoTrue menyimpan app_metadata selepas INSERT. Pencetus tertunda memeriksanya sebelum komit.
CREATE OR REPLACE FUNCTION public.qm_sekat_domain_emel_lti()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE corak constant text := '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?[[:space:]]*$';
BEGIN
  IF (TG_OP = 'INSERT' AND (
      (NEW.email ~* corak AND NOT (NEW.email ~ '^lti-[0-9a-f]{32}@lti\.kuizen\.invalid$'
        AND coalesce(NEW.raw_user_meta_data->>'lti_cipta', '') = 'true')) OR NEW.email_change ~* corak
    )) OR (TG_OP = 'UPDATE' AND (
      (NEW.email IS DISTINCT FROM OLD.email AND NEW.email ~* corak) OR
      (NEW.email_change IS DISTINCT FROM OLD.email_change AND NEW.email_change ~* corak)
    )) THEN
    RAISE EXCEPTION 'Email domain reserved for LTI accounts' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.lti_paut_akaun_baharu()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  asal jsonb;
  platform uuid;
  subjek text;
  cara text;
  pautan uuid;
BEGIN
  SELECT raw_app_meta_data->'lti_asal' INTO asal FROM auth.users WHERE id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF asal IS NULL THEN
    IF NEW.email ~ '@lti\.kuizen\.invalid$' THEN
      RAISE EXCEPTION 'Email domain reserved for LTI accounts' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
  END IF;

  platform := (asal->>'platform')::uuid;
  subjek := asal->>'sub';
  cara := CASE WHEN NEW.email ~ '@lti\.kuizen\.invalid$' THEN 'sintetik' ELSE 'cipta' END;
  IF NOT EXISTS (SELECT 1 FROM public.qm_profiles WHERE id = NEW.id AND
    CASE WHEN NEW.raw_user_meta_data->>'role' = 'educator'
      THEN role = 'educator' AND NOT approved ELSE role = 'participant' END) THEN
    RAISE EXCEPTION 'LTI account profile could not be created';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(platform, subjek)::text, 0));
  INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan, emel_lti, nama_lti)
    VALUES (platform, subjek, NEW.id, cara, CASE WHEN cara = 'cipta' THEN NEW.email END,
      NEW.raw_user_meta_data->>'full_name') RETURNING id INTO pautan;
  INSERT INTO public.qm_audit_log (action, target_type, target_id, meta)
    VALUES ('lti.padan.' || cara, 'lti_platform', platform::text,
      jsonb_build_object('domain', substring(NEW.email FROM '@([^@]+)$'), 'user_id', NEW.id, 'pautan_id', pautan));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.lti_paut_akaun_baharu() FROM PUBLIC, anon, authenticated;
CREATE CONSTRAINT TRIGGER lti_paut_akaun_baharu AFTER INSERT ON auth.users DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.raw_user_meta_data->>'lti_cipta' = 'true')
  EXECUTE FUNCTION public.lti_paut_akaun_baharu();

CREATE FUNCTION public.lti_buang_pautan_ditolak()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(NEW.platform_id, NEW.lti_sub)::text, 0));
  DELETE FROM public.lti_user_links WHERE platform_id = NEW.platform_id
    AND lti_sub = NEW.lti_sub AND user_id = OLD.calon_user_id
    AND cara_padan IN ('emel', 'lulus_manual');
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.lti_buang_pautan_ditolak() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lti_buang_pautan_ditolak AFTER UPDATE OF status ON public.lti_padanan_menunggu
  FOR EACH ROW WHEN (OLD.status IN ('menunggu', 'diluluskan') AND NEW.status = 'ditolak')
  EXECUTE FUNCTION public.lti_buang_pautan_ditolak();
