-- KZ-LTI-F: Deep Linking. Sesi pemilihan aktiviti dan pautan konteks pertama.

-- Permintaan Deep Linking tiada resource_link, jadi ia disimpan berasingan daripada serahan C2.
create table public.lti_deeplink_sesi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pautan_id uuid not null references public.lti_user_links(id) on delete cascade,
  lti_sub text not null,
  platform_id uuid not null references public.lti_platforms(id) on delete cascade,
  deployment_id text not null,
  context_id uuid not null references public.lti_contexts(id) on delete cascade,
  return_url text not null,
  data text,
  dicipta_pada timestamptz not null default statement_timestamp(),
  tamat_pada timestamptz not null default (statement_timestamp() + interval '30 minutes'),
  diguna_pada timestamptz
);
create index lti_deeplink_sesi_tamat_idx on public.lti_deeplink_sesi (tamat_pada);
alter table public.lti_deeplink_sesi enable row level security;
revoke all on public.lti_deeplink_sesi from public, anon, authenticated, service_role;
grant insert, delete on public.lti_deeplink_sesi to service_role;
grant select (id, tamat_pada) on public.lti_deeplink_sesi to service_role;

-- Satu serahan datang daripada pelancaran sumber ATAU sesi Deep Linking.
alter table public.lti_handoffs alter column resource_link_id drop not null;
alter table public.lti_handoffs
  add column deeplink_id uuid references public.lti_deeplink_sesi(id) on delete cascade;
create index lti_handoffs_deeplink_idx on public.lti_handoffs (deeplink_id);
alter table public.lti_handoffs
  add constraint lti_handoffs_satu_punca check (num_nonnulls(resource_link_id, deeplink_id) = 1);
alter table public.lti_handoffs drop constraint lti_handoffs_destinasi_check;
alter table public.lti_handoffs add constraint lti_handoffs_destinasi_check check (
  destinasi ~ '^/([-A-Za-z0-9_]+/)*[-A-Za-z0-9_]+$'
  or (deeplink_id is not null and destinasi = '/lti/pilih?sesi=' || deeplink_id::text)
);

-- Pendidik semasa: pemilik atau ko-pendidik diterima bagi kelas yang masih berjalan.
create function public.qm_lti_dl_pendidik(p_user uuid, p_kelas uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qm_classes c
    where c.id = p_kelas and not c.is_archived and c.ended_at is null
      and (c.owner_id = p_user or exists (
        select 1 from public.qm_class_educators e
        where e.class_id = c.id and e.educator_id = p_user and e.accepted_at is not null
      ))
  );
$$;
revoke all on function public.qm_lti_dl_pendidik(uuid, uuid) from public, anon, authenticated, service_role;

-- Sesi masih boleh digunakan: akaun, pautan identiti, platform dan deployment disemak semula.
create function public.qm_lti_dl_sah(p_sesi uuid, p_user uuid)
returns boolean
language sql volatile security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.lti_deeplink_sesi d
    join public.lti_user_links l on l.id = d.pautan_id and l.user_id = d.user_id
      and l.lti_sub = d.lti_sub and l.platform_id = d.platform_id
    join public.lti_platforms a on a.id = d.platform_id and a.status = 'aktif'
      and d.deployment_id = any(a.deployment_ids)
    join public.lti_contexts k on k.id = d.context_id and k.platform_id = d.platform_id
    join public.qm_profiles p on p.id = d.user_id and p.role = 'educator'
      and p.approved and not p.suspended
    join auth.users u on u.id = d.user_id and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= clock_timestamp())
    where d.id = p_sesi and d.user_id = p_user
      and d.diguna_pada is null and d.tamat_pada > clock_timestamp()
  );
$$;
revoke all on function public.qm_lti_dl_sah(uuid, uuid) from public, anon, authenticated, service_role;

create function public.lti_makan_serahan_dl(p_kod_hash text)
returns table (user_id uuid, emel text, destinasi text)
language sql security definer
set search_path = ''
as $$
  update public.lti_handoffs h set diguna_pada = clock_timestamp()
  from public.lti_deeplink_sesi d, auth.users u
  where h.kod_hash = p_kod_hash and h.diguna_pada is null and h.tamat_pada > clock_timestamp()
    and current_setting('role', true) = 'service_role'
    and d.id = h.deeplink_id and d.user_id = h.user_id and d.pautan_id = h.pautan_id
    and d.lti_sub = h.lti_sub and d.deployment_id = h.deployment_id and h.peranan = 'educator'
    and public.qm_lti_dl_sah(d.id, h.user_id)
    and u.id = h.user_id and u.email is not null
  returning h.user_id, u.email, h.destinasi;
$$;
revoke all on function public.lti_makan_serahan_dl(text) from public, anon, authenticated;
grant execute on function public.lti_makan_serahan_dl(text) to service_role;

-- Senarai pemilihan. NULL bermaksud sesi tidak sah.
-- Konteks dipautkan: kelas itu sahaja. Belum dipautkan: semua kelas pendidik ini.
create function public.qm_lti_dl_senarai(p_sesi uuid, p_user uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kelas uuid;
  v_senarai jsonb;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  if not public.qm_lti_dl_sah(p_sesi, p_user) then
    return null;
  end if;
  select k.class_id into v_kelas
  from public.lti_deeplink_sesi d join public.lti_contexts k on k.id = d.context_id
  where d.id = p_sesi;

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nama', c.name, 'item', (
      select coalesce(jsonb_agg(
        jsonb_build_object('jenis', i.jenis, 'id', i.id, 'tajuk', i.tajuk, 'kod', i.kod)
        order by i.kod, i.tajuk, i.id), '[]'::jsonb)
      from (
        select 'kuiz' as jenis, q.id, q.title as tajuk, q.topic_code as kod
        from public.qm_live_quizzes q where q.class_id = c.id and q.topic_code is not null
        union all
        select case when h.portfolio_individu then 'portfolio' else 'aktiviti' end, h.id, h.title, h.topic_code
        from public.qm_hunts h
        where h.class_id = c.id and h.topic_code is not null and h.status <> 'archived'
      ) i
    )) order by c.name, c.id), '[]'::jsonb)
  into v_senarai
  from public.qm_classes c
  where (v_kelas is null or c.id = v_kelas) and public.qm_lti_dl_pendidik(p_user, c.id);

  return jsonb_build_object('dipaut', v_kelas is not null, 'kelas', v_senarai);
end;
$$;
revoke all on function public.qm_lti_dl_senarai(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_dl_senarai(uuid, uuid) to service_role;

-- Sahkan pilihan, pautkan konteks kali pertama dan tutup sesi dalam satu transaksi.
create function public.qm_lti_dl_pilih(p_sesi uuid, p_user uuid, p_jenis text, p_item uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sesi record;
  v_kelas uuid;
  v_dipaut uuid;
  v_tajuk text;
  v_kod text;
  v_platform record;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;

  select d.context_id, d.platform_id, d.deployment_id, d.return_url, d.data into v_sesi
  from public.lti_deeplink_sesi d where d.id = p_sesi and d.user_id = p_user for update;
  if not found or not public.qm_lti_dl_sah(p_sesi, p_user) then
    return jsonb_build_object('keputusan', 'sesi_tamat');
  end if;

  if p_jenis = 'kuiz' then
    select q.class_id, q.title, q.topic_code into v_kelas, v_tajuk, v_kod
    from public.qm_live_quizzes q where q.id = p_item and q.topic_code is not null;
  elsif p_jenis = 'aktiviti' then
    select h.class_id, h.title, h.topic_code into v_kelas, v_tajuk, v_kod
    from public.qm_hunts h
    where h.id = p_item and h.topic_code is not null and h.status <> 'archived';
  end if;
  if v_kelas is null then
    return jsonb_build_object('keputusan', 'item_ditolak');
  end if;

  -- Kunci konteks supaya dua pilihan serentak tidak memautkan dua kelas.
  select k.class_id into v_dipaut from public.lti_contexts k where k.id = v_sesi.context_id for update;
  if v_dipaut is distinct from v_kelas and v_dipaut is not null then
    return jsonb_build_object('keputusan', 'item_ditolak');
  end if;
  if not public.qm_lti_dl_pendidik(p_user, v_kelas) then
    return jsonb_build_object('keputusan', 'item_ditolak');
  end if;

  if v_dipaut is null then
    update public.lti_contexts set class_id = v_kelas where id = v_sesi.context_id;
    insert into public.qm_audit_log (actor_id, action, target_type, target_id, meta)
      values (p_user, 'lti.konteks.paut', 'lti_context', v_sesi.context_id::text,
        jsonb_build_object('class_id', v_kelas));
  end if;
  update public.lti_deeplink_sesi set diguna_pada = clock_timestamp() where id = p_sesi;
  insert into public.qm_audit_log (actor_id, action, target_type, target_id, meta)
    values (p_user, 'lti.deeplink.pilih', 'lti_context', v_sesi.context_id::text,
      jsonb_build_object('jenis', p_jenis, 'item_id', p_item, 'topic_code', v_kod));

  select a.issuer, a.client_id into v_platform from public.lti_platforms a where a.id = v_sesi.platform_id;
  return jsonb_build_object(
    'keputusan', 'ok', 'tajuk', v_tajuk, 'kod', v_kod, 'return_url', v_sesi.return_url,
    'data', v_sesi.data, 'deployment_id', v_sesi.deployment_id,
    'issuer', v_platform.issuer, 'client_id', v_platform.client_id
  );
end;
$$;
revoke all on function public.qm_lti_dl_pilih(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_dl_pilih(uuid, uuid, text, uuid) to service_role;

notify pgrst, 'reload schema';
