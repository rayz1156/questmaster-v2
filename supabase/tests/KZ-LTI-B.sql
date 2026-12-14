begin;

insert into public.lti_platforms
  (id, issuer, client_id, deployment_ids, auth_login_url, auth_token_url, jwks_url, status)
values (
  '42424242-4242-4242-4242-424242424242', 'https://platform.example', 'aktif', array['sah'],
  'https://platform.example/login', 'https://platform.example/token', 'https://platform.example/jwks', 'aktif'
);
insert into public.lti_oidc_states
  (state_hash, nonce_hash, platform_id, target_link_uri, deployment_id, tamat_pada)
values
  (repeat('a', 64), repeat('b', 64), '42424242-4242-4242-4242-424242424242',
   'https://kuizen.fun/lti/launch', 'sah', now() + interval '10 minutes'),
  (repeat('c', 64), repeat('d', 64), '42424242-4242-4242-4242-424242424242',
   'https://kuizen.fun/lti/launch', 'sah', now() - interval '1 second');

set local role service_role;
do $$
declare n integer;
begin
  if exists (select from public.lti_oidc_makan_state(repeat('a', 64), repeat('d', 64), 'sah'))
    or exists (select from public.lti_oidc_makan_state(repeat('a', 64), repeat('b', 64), 'asing'))
    or exists (select from public.lti_oidc_makan_state(repeat('c', 64), repeat('d', 64), 'sah')) then
    raise exception 'State luput, deployment atau nonce salah diterima';
  end if;
  select count(*) into n from public.lti_oidc_makan_state(repeat('a', 64), repeat('b', 64), 'sah');
  if n <> 1 then raise exception 'State sah gagal dimakan'; end if;
  if exists (select from public.lti_oidc_makan_state(repeat('a', 64), repeat('b', 64), 'sah')) then
    raise exception 'State berjaya dimakan kali kedua';
  end if;

  perform public.lti_oidc_daftar_calon('https://platform.example', 'aktif', 'belum');
  perform public.lti_oidc_daftar_calon('https://platform.example', 'aktif', 'belum');
  if not exists (select from public.lti_deployment_pending where deployment_ids = array['belum'])
    or not exists (select from public.lti_platforms where client_id = 'aktif' and status = 'aktif'
                   and deployment_ids = array['sah']) then
    raise exception 'Calon deployment bercampur dengan deployment aktif atau berganda';
  end if;

  for i in 1..21 loop
    perform public.lti_oidc_daftar_calon('https://platform.example', 'calon' || i, 'baru');
  end loop;
  perform public.lti_oidc_daftar_calon('https://platform.example', 'calon1', 'baru');
  perform public.lti_oidc_daftar_calon('https://platform.example', 'calon1', 'kedua');
  select count(*) into n from public.lti_platforms where issuer = 'https://platform.example' and status = 'menunggu';
  if n <> 19 or not exists (select from public.lti_platforms
    where client_id = 'calon1' and deployment_ids = array['baru', 'kedua']) then
    raise exception 'Had atau penyahduaan calon tidak berfungsi';
  end if;
end;
$$;
reset role;

do $$
begin
  if has_table_privilege('anon', 'public.lti_oidc_states', 'SELECT')
    or has_table_privilege('authenticated', 'public.lti_deployment_pending', 'SELECT')
    or has_function_privilege('anon', 'public.lti_oidc_makan_state(text,text,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.lti_oidc_daftar_calon(text,text,text)', 'EXECUTE') then
    raise exception 'Peranan awam mempunyai akses LTI OIDC';
  end if;
end;
$$;

rollback;
