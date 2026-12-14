create table public.lti_oidc_states (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique check (state_hash ~ '^[a-f0-9]{64}$'),
  nonce_hash text not null unique check (nonce_hash ~ '^[a-f0-9]{64}$'),
  platform_id uuid not null references public.lti_platforms(id) on delete cascade,
  target_link_uri text not null,
  deployment_id text,
  tamat_pada timestamptz not null default (now() + interval '10 minutes'),
  diguna_pada timestamptz,
  dicipta_pada timestamptz not null default now()
);
create index lti_oidc_states_tamat_idx on public.lti_oidc_states (tamat_pada);

-- Calon untuk klien aktif disimpan berasingan supaya kelulusan sedia ada kekal.
create table public.lti_deployment_pending (
  platform_id uuid primary key references public.lti_platforms(id) on delete cascade,
  deployment_ids text[] not null,
  status text not null default 'menunggu' check (status = 'menunggu')
);

alter table public.lti_oidc_states enable row level security;
alter table public.lti_deployment_pending enable row level security;
revoke all on public.lti_oidc_states, public.lti_deployment_pending from public, anon, authenticated;
grant select, insert, update, delete on public.lti_oidc_states, public.lti_deployment_pending to service_role;

create function public.lti_oidc_makan_state(p_state_hash text, p_nonce_hash text, p_deployment text)
returns setof public.lti_oidc_states
language sql set search_path = ''
as $$
  update public.lti_oidc_states s
  set diguna_pada = now()
  from public.lti_platforms p
  where s.state_hash = p_state_hash and s.nonce_hash = p_nonce_hash
    and s.diguna_pada is null and s.tamat_pada > now()
    and p.id = s.platform_id and p.status = 'aktif'
    and p_deployment = any(p.deployment_ids)
    and (s.deployment_id is null or s.deployment_id = p_deployment)
  returning s.*;
$$;

create function public.lti_oidc_daftar_calon(p_issuer text, p_client text, p_deployment text)
returns boolean
language plpgsql set search_path = ''
as $$
declare
  platform public.lti_platforms;
  jumlah bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_issuer, 0));
  select * into platform from public.lti_platforms
    where issuer = p_issuer and client_id = p_client for update;
  if platform.status = 'nyahaktif' then return false; end if;
  if platform.status = 'aktif' and
    (p_deployment is null or p_deployment = any(platform.deployment_ids)) then
    return false;
  end if;

  if platform.status = 'menunggu' then
    update public.lti_platforms set deployment_ids = array_append(deployment_ids, p_deployment)
    where id = platform.id and p_deployment is not null
      and not (p_deployment = any(deployment_ids)) and cardinality(deployment_ids) < 20;
    return true;
  end if;

  select (select count(*) from public.lti_platforms where issuer = p_issuer and status = 'menunggu')
    + (select count(*) from public.lti_deployment_pending c
       join public.lti_platforms p on p.id = c.platform_id where p.issuer = p_issuer)
    into jumlah;
  if platform.status = 'aktif' then
    update public.lti_deployment_pending set deployment_ids = array_append(deployment_ids, p_deployment)
    where platform_id = platform.id and not (p_deployment = any(deployment_ids))
      and cardinality(deployment_ids) < 20;
    if found or exists (select from public.lti_deployment_pending where platform_id = platform.id
      and p_deployment = any(deployment_ids)) then return true; end if;
    if jumlah < 20 then
      insert into public.lti_deployment_pending(platform_id, deployment_ids)
      values (platform.id, array[p_deployment]) on conflict do nothing;
      return found;
    end if;
  elsif jumlah < 20 then
    insert into public.lti_platforms(issuer, client_id, deployment_ids)
    values (p_issuer, p_client, array_remove(array[p_deployment], null))
    on conflict (issuer, client_id) do nothing;
    return found;
  end if;
  return false;
end;
$$;

revoke all on function public.lti_oidc_makan_state(text, text, text),
  public.lti_oidc_daftar_calon(text, text, text) from public, anon, authenticated;
grant execute on function public.lti_oidc_makan_state(text, text, text),
  public.lti_oidc_daftar_calon(text, text, text) to service_role;
notify pgrst, 'reload schema';
