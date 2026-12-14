-- Tempah domain ini pada peringkat Auth supaya pendaftaran terus turut disekat.
-- Laluan penciptaan akaun LTI C1 perlu menyediakan mekanisme dipercayai sendiri.
CREATE FUNCTION public.qm_sekat_domain_emel_lti()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF btrim(NEW.email) ~* '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?$'
      OR btrim(NEW.email_change) ~* '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?$' THEN
      RAISE EXCEPTION 'Email domain reserved for LTI accounts' USING ERRCODE = '23514';
    END IF;
  ELSIF (
    NEW.email IS DISTINCT FROM OLD.email
    AND btrim(NEW.email) ~* '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?$'
  ) OR (
    NEW.email_change IS DISTINCT FROM OLD.email_change
    AND btrim(NEW.email_change) ~* '@([^@[:space:]]+\.)?lti\.kuizen\.invalid\.?$'
  ) THEN
    RAISE EXCEPTION 'Email domain reserved for LTI accounts' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.qm_sekat_domain_emel_lti() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER qm_sekat_domain_emel_lti
BEFORE INSERT OR UPDATE OF email, email_change ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.qm_sekat_domain_emel_lti();
