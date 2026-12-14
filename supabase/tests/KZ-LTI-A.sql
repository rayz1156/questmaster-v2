begin;

set local role service_role;

do $$
declare
  platform_id uuid;
  platform_issuer text := 'https://platform-' || gen_random_uuid() || '.contoh.invalid';
  keadaan text;
  lajur text;
  url_tidak_sah text;
  kekangan text;
begin
  insert into public.lti_platforms (issuer, client_id)
  values (platform_issuer, 'ujian-lti')
  returning id, status into platform_id, keadaan;

  if keadaan is distinct from 'menunggu' then
    raise exception 'Status lalai sepatutnya menunggu';
  end if;

  begin
    update public.lti_platforms set status = 'aktif' where id = platform_id;
    raise exception 'Platform aktif tanpa URL diterima';
  exception when check_violation then
    null;
  end;

  update public.lti_platforms
  set status = 'aktif',
      auth_login_url = 'http://localhost:8000/login',
      auth_token_url = 'http://host.docker.internal:8000/token',
      jwks_url = 'https://contoh.com/jwks'
  where id = platform_id;

  select status into keadaan from public.lti_platforms where id = platform_id;
  if keadaan is distinct from 'aktif' then
    raise exception 'service_role gagal mengaktifkan atau membaca platform';
  end if;

  foreach lajur in array array['auth_login_url', 'auth_token_url', 'jwks_url'] loop
    foreach url_tidak_sah in array array[
      null,
      'http://contoh.com',
      'http://localhost.contoh.com',
      'http://localhost@contoh.com',
      'http://host.docker.internal.contoh.com',
      'https://'
    ] loop
      begin
        execute format('update public.lti_platforms set %I = $1 where id = $2', lajur)
          using url_tidak_sah, platform_id;
        raise exception 'URL tidak sah diterima pada %: %', lajur, url_tidak_sah;
      exception when check_violation then
        get stacked diagnostics kekangan = constraint_name;
        if kekangan is distinct from 'lti_platforms_active_urls_check' then
          raise;
        end if;
      end;
    end loop;
  end loop;

  begin
    insert into public.lti_platforms (issuer, client_id)
    values (platform_issuer, 'ujian-lti');
    raise exception 'Pendua issuer dan client_id diterima';
  exception when unique_violation then
    null;
  end;

  delete from public.lti_platforms where id = platform_id;
  if not found then
    raise exception 'service_role gagal memadam platform';
  end if;
end
$$;

reset role;

do $$
declare
  peranan text;
  arahan text;
begin
  foreach peranan in array array['anon', 'authenticated'] loop
    execute format('set local role %I', peranan);
    foreach arahan in array array[
      'select 1 from public.lti_platforms',
      $sql$insert into public.lti_platforms (issuer, client_id)
        values ('https://platform-' || gen_random_uuid() || '.contoh.invalid', 'ujian-peranan')$sql$,
      $sql$update public.lti_platforms set status = 'nyahaktif' where false$sql$,
      'delete from public.lti_platforms where false'
    ] loop
      begin
        execute arahan;
        raise exception 'Peranan % dibenarkan menjalankan %', peranan, arahan;
      exception when insufficient_privilege then
        null;
      end;
    end loop;
    reset role;
  end loop;
end
$$;

rollback;
