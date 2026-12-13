begin;

do $$
declare
  platform_id uuid;
  platform_issuer text := 'https://platform-' || gen_random_uuid() || '.contoh.invalid';
  keadaan text;
  url_tidak_sah text;
begin
  insert into public.lti_platforms (issuer, client_id)
  values (platform_issuer, 'ujian-lti')
  returning id, status into platform_id, keadaan;

  if keadaan <> 'menunggu' then
    raise exception 'Status lalai sepatutnya menunggu';
  end if;

  begin
    update public.lti_platforms set status = 'aktif' where id = platform_id;
    raise exception 'Platform aktif tanpa URL diterima';
  exception when check_violation then
    null;
  end;

  foreach url_tidak_sah in array array[
    'http://contoh.com',
    'http://localhost.contoh.com',
    'http://localhost@contoh.com',
    'http://host.docker.internal.contoh.com',
    'https://'
  ] loop
    begin
      update public.lti_platforms
      set status = 'aktif',
          auth_login_url = 'https://contoh.com/login',
          auth_token_url = 'https://contoh.com/token',
          jwks_url = url_tidak_sah
      where id = platform_id;
      raise exception 'URL tidak sah diterima: %', url_tidak_sah;
    exception when check_violation then
      null;
    end;
  end loop;

  update public.lti_platforms
  set status = 'aktif',
      auth_login_url = 'http://localhost:8000/login',
      auth_token_url = 'http://host.docker.internal:8000/token',
      jwks_url = 'https://contoh.com/jwks'
  where id = platform_id;

  begin
    insert into public.lti_platforms (issuer, client_id)
    values (platform_issuer, 'ujian-lti');
    raise exception 'Pendua issuer dan client_id diterima';
  exception when unique_violation then
    null;
  end;
end
$$;

set local role authenticated;

do $$
begin
  perform 1 from public.lti_platforms;
  raise exception 'Peranan authenticated dapat membaca platform LTI';
exception when insufficient_privilege then
  null;
end
$$;

rollback;
