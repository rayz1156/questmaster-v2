CREATE TABLE public.lti_user_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id uuid NOT NULL REFERENCES public.lti_platforms ON DELETE CASCADE,
  lti_sub text NOT NULL, user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  cara_padan text NOT NULL CHECK (cara_padan IN ('pautan','emel','cipta','sintetik','lulus_manual')),
  emel_lti text, nama_lti text, dicipta_pada timestamptz NOT NULL DEFAULT now(),
  launch_terakhir timestamptz NOT NULL DEFAULT now(), UNIQUE (platform_id, lti_sub)
);
CREATE TABLE public.lti_contexts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id uuid NOT NULL REFERENCES public.lti_platforms ON DELETE CASCADE,
  deployment_id text NOT NULL, context_id text NOT NULL, tajuk text, label text,
  class_id uuid REFERENCES public.qm_classes ON DELETE SET NULL, nrps_url text,
  dicipta_pada timestamptz NOT NULL DEFAULT now(), UNIQUE (platform_id, context_id)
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

CREATE FUNCTION public.lti_padan_pengguna(p_platform uuid, p_sub text, p_emel text, p_nama text,
  p_peranan text[], p_konteks uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  pengguna uuid;
  calon_peranan text;
  cara text;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_platform, p_sub)::text, 0));
  p_emel := nullif(lower(regexp_replace(p_emel, '^[[:space:]]+|[[:space:]]+$', '', 'g')), '');
  IF p_emel ~ '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?$' THEN p_emel := NULL; END IF;

  UPDATE public.lti_user_links SET launch_terakhir = now()
    WHERE platform_id = p_platform AND lti_sub = p_sub RETURNING user_id INTO pengguna;
  IF FOUND THEN
    cara := 'pautan';
  ELSIF EXISTS (SELECT 1 FROM public.lti_padanan_menunggu
    WHERE platform_id = p_platform AND lti_sub = p_sub AND status = 'ditolak') THEN
    RETURN jsonb_build_object('keputusan', 'sintetik');
  ELSIF EXISTS (SELECT 1 FROM public.lti_padanan_menunggu
    WHERE platform_id = p_platform AND lti_sub = p_sub AND status = 'menunggu') THEN
    cara := 'menunggu';
  ELSIF p_emel IS NOT NULL THEN
    BEGIN
      SELECT u.id INTO STRICT pengguna FROM auth.users u
        WHERE lower(u.email) = p_emel AND u.deleted_at IS NULL FOR SHARE;
    EXCEPTION WHEN no_data_found THEN pengguna := NULL;
    END;
    IF pengguna IS NOT NULL THEN
      SELECT role INTO calon_peranan FROM public.qm_profiles WHERE id = pengguna FOR SHARE;
      IF calon_peranan = 'participant' THEN
        cara := 'emel';
        INSERT INTO public.lti_user_links (platform_id, lti_sub, user_id, cara_padan, emel_lti, nama_lti)
          VALUES (p_platform, p_sub, pengguna, cara, p_emel, p_nama);
      ELSE
        cara := 'menunggu';
        INSERT INTO public.lti_padanan_menunggu
          (platform_id, lti_sub, emel_lti, nama_lti, peranan_lti, calon_user_id, context_id)
          VALUES (p_platform, p_sub, p_emel, p_nama, p_peranan, pengguna, p_konteks);
        pengguna := NULL;
      END IF;
    END IF;
  END IF;
  IF cara IS NULL THEN RETURN jsonb_build_object('keputusan', 'cipta'); END IF;
  INSERT INTO public.qm_audit_log (action, target_type, target_id, meta)
    VALUES ('lti.padan.' || cara, 'lti_platform', p_platform::text,
      jsonb_build_object('domain', substring(p_emel FROM '@([^@]+)$')));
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
      NEW.raw_user_meta_data->>'full_name');
  INSERT INTO public.qm_audit_log (action, target_type, target_id, meta)
    VALUES ('lti.padan.' || cara, 'lti_platform', platform::text,
      jsonb_build_object('domain', substring(NEW.email FROM '@([^@]+)$')));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.lti_paut_akaun_baharu() FROM PUBLIC, anon, authenticated;
CREATE CONSTRAINT TRIGGER lti_paut_akaun_baharu AFTER INSERT ON auth.users DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.raw_user_meta_data->>'lti_cipta' = 'true')
  EXECUTE FUNCTION public.lti_paut_akaun_baharu();

CREATE FUNCTION public.lti_buang_pautan_ditolak()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.lti_user_links WHERE platform_id = NEW.platform_id
    AND lti_sub = NEW.lti_sub AND user_id = NEW.calon_user_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.lti_buang_pautan_ditolak() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lti_buang_pautan_ditolak AFTER UPDATE OF status ON public.lti_padanan_menunggu
  FOR EACH ROW WHEN (OLD.status = 'menunggu' AND NEW.status = 'ditolak')
  EXECUTE FUNCTION public.lti_buang_pautan_ditolak();
