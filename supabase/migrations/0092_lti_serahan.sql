CREATE TABLE public.lti_handoffs (
  kod_hash text PRIMARY KEY CHECK (kod_hash ~ '^[0-9a-f]{64}$'),
  launch_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  resource_link_id uuid NOT NULL,
  pautan_id uuid NOT NULL REFERENCES public.lti_user_links ON DELETE CASCADE,
  lti_sub text NOT NULL,
  deployment_id text NOT NULL,
  peranan text NOT NULL CHECK (peranan IN ('participant', 'educator')),
  destinasi text NOT NULL CHECK (destinasi ~ '^/([-A-Za-z0-9_]+/)*[-A-Za-z0-9_]+$'),
  dicipta_pada timestamptz NOT NULL DEFAULT statement_timestamp(),
  tamat_pada timestamptz NOT NULL DEFAULT (statement_timestamp() + interval '60 seconds'),
  diguna_pada timestamptz,
  CHECK (tamat_pada > dicipta_pada AND tamat_pada <= dicipta_pada + interval '60 seconds'),
  FOREIGN KEY (user_id, resource_link_id) REFERENCES public.lti_launch_users ON DELETE CASCADE
);

CREATE INDEX lti_handoffs_tamat_idx ON public.lti_handoffs (tamat_pada);
CREATE INDEX lti_handoffs_pautan_idx ON public.lti_handoffs (pautan_id);
CREATE INDEX lti_handoffs_pengguna_sumber_idx ON public.lti_handoffs (user_id, resource_link_id);

ALTER TABLE public.lti_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lti_handoffs FROM PUBLIC, anon, authenticated;
GRANT INSERT, DELETE ON public.lti_handoffs TO service_role;
GRANT SELECT (tamat_pada) ON public.lti_handoffs TO service_role;

CREATE FUNCTION public.lti_makan_serahan(p_kod_hash text)
RETURNS TABLE (user_id uuid, emel text, destinasi text)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.lti_handoffs h SET diguna_pada = clock_timestamp()
  FROM public.lti_user_links p, public.lti_launch_users l, public.lti_resource_links s,
    public.lti_contexts k, public.lti_platforms a, public.qm_profiles profil, auth.users u
  WHERE h.kod_hash = p_kod_hash AND h.diguna_pada IS NULL
    AND h.tamat_pada > clock_timestamp()
    AND current_setting('role', true) = 'service_role'
    AND p.id = h.pautan_id AND p.user_id = h.user_id AND p.lti_sub = h.lti_sub
    AND l.user_id = h.user_id AND l.resource_link_id = h.resource_link_id AND l.lti_sub = h.lti_sub
    AND s.id = l.resource_link_id AND k.id = s.context_id AND k.platform_id = p.platform_id
    AND a.id = p.platform_id AND a.status = 'aktif' AND h.deployment_id = ANY(a.deployment_ids)
    AND profil.id = h.user_id AND NOT profil.suspended AND profil.role = h.peranan
    AND u.id = h.user_id AND u.deleted_at IS NULL AND u.email IS NOT NULL
    AND (u.banned_until IS NULL OR u.banned_until <= clock_timestamp())
    AND (h.peranan <> 'educator' OR h.destinasi = '/pending-approval' OR profil.approved)
    AND (
      k.class_id IS NULL AND h.destinasi IN ('/lti/pilih', '/pending-approval')
      OR EXISTS (
        SELECT 1 FROM public.qm_classes c WHERE c.id = k.class_id
          AND NOT c.is_archived AND c.ended_at IS NULL
          AND (
            h.peranan = 'participant' AND EXISTS (
              SELECT 1 FROM public.qm_class_members m WHERE m.class_id = c.id AND m.user_id = h.user_id
            )
            OR h.peranan = 'educator' AND (
              h.destinasi = '/pending-approval' OR c.owner_id = h.user_id OR EXISTS (
                SELECT 1 FROM public.qm_class_educators e
                WHERE e.class_id = c.id AND e.educator_id = h.user_id AND e.accepted_at IS NOT NULL
              )
            )
          )
      )
    )
  RETURNING h.user_id, u.email, h.destinasi;
$$;
REVOKE ALL ON FUNCTION public.lti_makan_serahan(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lti_makan_serahan(text) TO service_role;

-- Akaun sintetik tidak boleh menetapkan kelayakan log masuk biasa melalui GoTrue.
CREATE FUNCTION public.lti_kunci_kelayakan_sintetik()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.email ~ '^lti-[0-9a-f]{32}@lti\.kuizen\.invalid$' AND (
    NEW.email IS DISTINCT FROM OLD.email
    OR (NULLIF(NEW.email_change, '') IS NOT NULL AND NEW.email_change IS DISTINCT FROM OLD.email_change)
    OR (NULLIF(NEW.encrypted_password, '') IS NOT NULL AND NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password)
    OR (NULLIF(to_jsonb(NEW)->>'phone', '') IS NOT NULL AND to_jsonb(NEW)->>'phone' IS DISTINCT FROM to_jsonb(OLD)->>'phone')
    OR (NULLIF(to_jsonb(NEW)->>'phone_change', '') IS NOT NULL AND to_jsonb(NEW)->>'phone_change' IS DISTINCT FROM to_jsonb(OLD)->>'phone_change')
  ) THEN
    RAISE check_violation USING MESSAGE = 'LTI synthetic accounts cannot add sign-in credentials';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.lti_kunci_kelayakan_sintetik() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lti_kunci_kelayakan_sintetik BEFORE UPDATE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.lti_kunci_kelayakan_sintetik();

-- Identiti e-mel asal diperlukan oleh GoTrue; pembekal lain tidak boleh dipautkan.
CREATE FUNCTION public.lti_kunci_identiti_sintetik()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.provider <> 'email' AND EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = NEW.user_id
      AND u.email ~ '^lti-[0-9a-f]{32}@lti\.kuizen\.invalid$'
  ) THEN
    RAISE check_violation USING MESSAGE = 'LTI synthetic accounts cannot add sign-in identities';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.lti_kunci_identiti_sintetik() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lti_kunci_identiti_sintetik BEFORE INSERT OR UPDATE OF provider, user_id ON auth.identities
  FOR EACH ROW EXECUTE FUNCTION public.lti_kunci_identiti_sintetik();

NOTIFY pgrst, 'reload schema';
