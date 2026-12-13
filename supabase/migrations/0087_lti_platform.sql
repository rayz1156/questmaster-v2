create table if not exists public.lti_platforms (
  id uuid primary key default gen_random_uuid(),
  issuer text not null,
  client_id text not null,
  deployment_ids text[] not null default '{}',
  auth_login_url text,
  auth_token_url text,
  jwks_url text,
  status text not null default 'menunggu',
  dicipta_pada timestamptz default now(),
  dikemas_pada timestamptz default now(),
  constraint lti_platforms_issuer_client_key unique (issuer, client_id),
  constraint lti_platforms_status_check check (status in ('menunggu', 'aktif', 'nyahaktif')),
  constraint lti_platforms_active_urls_check check (
    status <> 'aktif' or coalesce(
      auth_login_url ~ $url$^(https://([a-zA-Z0-9.-]+|\[[0-9a-fA-F:.]+\])|http://(localhost|host\.docker\.internal))(:[0-9]{1,5})?([/?#][^[:space:]\\]*)?$$url$
      and auth_token_url ~ $url$^(https://([a-zA-Z0-9.-]+|\[[0-9a-fA-F:.]+\])|http://(localhost|host\.docker\.internal))(:[0-9]{1,5})?([/?#][^[:space:]\\]*)?$$url$
      and jwks_url ~ $url$^(https://([a-zA-Z0-9.-]+|\[[0-9a-fA-F:.]+\])|http://(localhost|host\.docker\.internal))(:[0-9]{1,5})?([/?#][^[:space:]\\]*)?$$url$,
      false
    )
  )
);

alter table public.lti_platforms enable row level security;
revoke all on public.lti_platforms from public, anon, authenticated;
grant select, insert, update, delete on public.lti_platforms to service_role;

notify pgrst, 'reload schema';
