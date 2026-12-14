-- Tetapan kelas mengatasi nilai umum bagi pencapaian daripada kelas itu.
create table public.lti_tempoh_kelas (
  class_id uuid not null references public.qm_classes(id) on delete cascade,
  topic_code text not null check (char_length(topic_code) <= 64 and topic_code ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'),
  tempoh_sah_hari int check (tempoh_sah_hari > 0),
  primary key (class_id, topic_code)
);
alter table public.lti_tempoh_kelas enable row level security;
revoke all on public.lti_tempoh_kelas from public, anon, authenticated, service_role;
grant select on public.lti_tempoh_kelas to service_role;

create or replace function public.qm_lti_pencapaian_sah(p_user uuid, p_topic text)
returns table (markah int, dicapai_pada timestamptz)
language sql stable set search_path = ''
as $$
  select a.markah_terbaik, a.dicapai_pada
  from public.topic_achievements a
  left join public.topic_code_settings g on g.topic_code = a.topic_code
  left join public.lti_tempoh_kelas k on k.topic_code = a.topic_code and k.class_id = a.sumber_kelas_id
  cross join lateral (
    select case when k.class_id is null then g.tempoh_sah_hari else k.tempoh_sah_hari end as hari
  ) t
  where a.kuizen_user_id = p_user and a.topic_code = p_topic
    and (t.hari is null or now() - a.dicapai_pada < make_interval(days => t.hari));
$$;
revoke all on function public.qm_lti_pencapaian_sah(uuid, text) from public, anon, authenticated;
grant execute on function public.qm_lti_pencapaian_sah(uuid, text) to service_role;

-- Hanya laluan pelayan yang telah menyemak semua URL boleh memanggil fungsi platform.
create function public.qm_lti_admin_platform(
  p_actor uuid, p_id uuid, p_data jsonb, p_versi timestamptz, p_deployments_semasa text[]
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_sebelum text;
  v_status text := p_data->>'status';
  v_action text;
  v_deployments text[] := array(select jsonb_array_elements_text(p_data->'deployment_ids'));
begin
  if not exists (select 1 from public.qm_profiles where id = p_actor
      and role in ('admin', 'superadmin') and not coalesce(suspended, false)) then
    raise insufficient_privilege;
  end if;
  if p_id is null then
    insert into public.lti_platforms
      (issuer, client_id, deployment_ids, auth_login_url, auth_token_url, jwks_url, status)
    values (p_data->>'issuer', p_data->>'client_id', v_deployments,
      p_data->>'auth_login_url', p_data->>'auth_token_url', p_data->>'jwks_url', 'menunggu')
    returning id into v_id;
    v_action := 'lti.admin.platform.create';
    v_status := 'menunggu';
  else
    select status into v_sebelum from public.lti_platforms
    where id = p_id and dikemas_pada is not distinct from p_versi
      and deployment_ids = p_deployments_semasa
    for update;
    if not found then raise serialization_failure; end if;
    if v_status is distinct from v_sebelum
      and not ((v_status = 'aktif' and v_sebelum = 'menunggu') or v_status = 'nyahaktif') then
      raise check_violation;
    end if;
    update public.lti_platforms set
      deployment_ids = v_deployments, auth_login_url = p_data->>'auth_login_url',
      auth_token_url = p_data->>'auth_token_url', jwks_url = p_data->>'jwks_url',
      status = v_status, dikemas_pada = clock_timestamp()
    where id = p_id returning id into v_id;
    v_action := case when v_status = v_sebelum then 'lti.admin.platform.edit'
      when v_status = 'aktif' then 'lti.admin.platform.approve'
      else 'lti.admin.platform.deactivate' end;
  end if;
  insert into public.qm_audit_log(actor_id, action, target_type, target_id, meta)
  values (p_actor, v_action, 'lti_platform', v_id::text,
    jsonb_build_object('before', jsonb_build_object('status', v_sebelum),
                       'after', jsonb_build_object('status', v_status)));
  return v_id;
end;
$$;
revoke all on function public.qm_lti_admin_platform(uuid, uuid, jsonb, timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.qm_lti_admin_platform(uuid, uuid, jsonb, timestamptz, text[]) to service_role;

create function public.qm_lti_admin_contexts(p_kelas uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_admin boolean := public.qm_admin_aktif();
begin
  if not v_admin and (p_kelas is null or not public.qm_lti_boleh_sunting_kod_topik(p_kelas)) then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'contexts', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.tajuk, 'label', x.label,
        'class_id', x.class_id, 'platform', l.issuer) order by x.tajuk, x.id)
      from public.lti_contexts x join public.lti_platforms l on l.id = x.platform_id
      where p_kelas is null or x.class_id = p_kelas
    ), '[]'::jsonb),
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name, c.id)
      from public.qm_classes c where v_admin or public.qm_lti_boleh_sunting_kod_topik(c.id)
    ), '[]'::jsonb)
  );
end;
$$;

create function public.qm_lti_admin_link(p_id uuid, p_asal uuid, p_kelas uuid, p_semak_asal boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_asal uuid;
  v_admin boolean := public.qm_admin_aktif();
begin
  select class_id into v_asal from public.lti_contexts where id = p_id for update;
  if not v_admin and (v_asal is null or not public.qm_lti_boleh_sunting_kod_topik(v_asal)
      or (p_kelas is not null and not public.qm_lti_boleh_sunting_kod_topik(p_kelas))) then
    raise insufficient_privilege;
  end if;
  if not found or (p_semak_asal and v_asal is distinct from p_asal) then raise serialization_failure; end if;
  if v_asal is not distinct from p_kelas then return; end if;
  update public.lti_contexts set class_id = p_kelas where id = p_id;
  insert into public.qm_audit_log(actor_id, action, target_type, target_id, meta)
  values (auth.uid(), 'lti.admin.context.link', 'lti_context', p_id::text,
    jsonb_build_object('before', jsonb_build_object('class_id', v_asal),
                       'after', jsonb_build_object('class_id', p_kelas)));
end;
$$;

create function public.qm_lti_admin_topics(p_kelas uuid)
returns table (topic_code text, tempoh_sah_hari int, ikut_umum boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.qm_admin_aktif() and (p_kelas is null or not public.qm_lti_boleh_sunting_kod_topik(p_kelas)) then
    raise insufficient_privilege;
  end if;
  return query
    with kod as (
      select q.topic_code from public.qm_live_quizzes q where p_kelas is null or q.class_id = p_kelas
      union select h.topic_code from public.qm_hunts h where p_kelas is null or h.class_id = p_kelas
      union select g.topic_code from public.topic_code_settings g where p_kelas is null
    )
    select kod.topic_code,
      case when k.class_id is null then g.tempoh_sah_hari else k.tempoh_sah_hari end,
      p_kelas is not null and k.class_id is null
    from kod
    left join public.topic_code_settings g on g.topic_code = kod.topic_code
    left join public.lti_tempoh_kelas k on k.topic_code = kod.topic_code and k.class_id = p_kelas
    where kod.topic_code is not null order by kod.topic_code;
end;
$$;

create function public.qm_lti_admin_tempoh(p_kelas uuid, p_topic text, p_hari int, p_ikut_umum boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.qm_admin_aktif() and (p_kelas is null or not public.qm_lti_boleh_sunting_kod_topik(p_kelas)) then
    raise insufficient_privilege;
  end if;
  if p_topic is null or char_length(p_topic) > 64 or p_topic !~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'
    or p_hari <= 0 or p_ikut_umum is null or (p_ikut_umum and (p_kelas is null or p_hari is not null)) then
    raise check_violation;
  end if;
  if p_kelas is null then
    insert into public.topic_code_settings(topic_code, tempoh_sah_hari, dikemas_oleh)
    values (p_topic, p_hari, auth.uid())
    on conflict (topic_code) do update
    set tempoh_sah_hari = excluded.tempoh_sah_hari, dikemas_oleh = excluded.dikemas_oleh, dikemas_pada = now();
  else
    if not exists (
      select 1 from public.qm_live_quizzes where class_id = p_kelas and topic_code = p_topic
      union all select 1 from public.qm_hunts where class_id = p_kelas and topic_code = p_topic
    ) then raise insufficient_privilege; end if;
    if p_ikut_umum then
      delete from public.lti_tempoh_kelas where class_id = p_kelas and topic_code = p_topic;
    else
      insert into public.lti_tempoh_kelas(class_id, topic_code, tempoh_sah_hari) values (p_kelas, p_topic, p_hari)
      on conflict (class_id, topic_code) do update set tempoh_sah_hari = excluded.tempoh_sah_hari;
    end if;
  end if;
  insert into public.qm_audit_log(actor_id, action, target_type, target_id, meta)
  values (auth.uid(), 'lti.admin.topic.validity', 'lti_topic', coalesce(p_kelas::text, p_topic),
    jsonb_build_object('topic_code', p_topic, 'after',
      jsonb_build_object('tempoh_sah_hari', p_hari, 'ikut_umum', p_ikut_umum)));
end;
$$;

revoke all on function public.qm_lti_admin_contexts(uuid), public.qm_lti_admin_link(uuid, uuid, uuid, boolean),
  public.qm_lti_admin_topics(uuid), public.qm_lti_admin_tempoh(uuid, text, int, boolean) from public, anon;
grant execute on function public.qm_lti_admin_contexts(uuid), public.qm_lti_admin_link(uuid, uuid, uuid, boolean),
  public.qm_lti_admin_topics(uuid), public.qm_lti_admin_tempoh(uuid, text, int, boolean) to authenticated;

notify pgrst, 'reload schema';
