BEGIN;

DO $$
DECLARE
  id_ujian uuid := 'e67ee9a5-67ae-46c8-898e-09993c6d0da8';
  emel text;
BEGIN
  FOREACH emel IN ARRAY ARRAY['x@lti.kuizen.invalid', 'x@SUB.LTI.KUIZEN.INVALID'] LOOP
    BEGIN
      INSERT INTO auth.users (id, email) VALUES (id_ujian, emel);
      RAISE EXCEPTION 'Pendaftaran domain LTI diterima: %', emel;
    EXCEPTION WHEN check_violation THEN
      IF SQLERRM <> 'Email domain reserved for LTI accounts' THEN RAISE; END IF;
    END;
  END LOOP;

  INSERT INTO auth.users (id, email) VALUES (id_ujian, 'ujian-kz-lti-m@lti.kuizen.invalid.example');
  BEGIN
    UPDATE auth.users SET email_change = 'x@sub.lti.kuizen.invalid' WHERE id = id_ujian;
    RAISE EXCEPTION 'Permintaan pertukaran domain LTI diterima';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM <> 'Email domain reserved for LTI accounts' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE auth.users SET email = 'x@LTI.KUIZEN.INVALID' WHERE id = id_ujian;
    RAISE EXCEPTION 'Pertukaran domain LTI diterima';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM <> 'Email domain reserved for LTI accounts' THEN RAISE; END IF;
  END;
  UPDATE auth.users SET email_change = 'ujian-kz-lti-m@example.test' WHERE id = id_ujian;
END;
$$;

ROLLBACK;
