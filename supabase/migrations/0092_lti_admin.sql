-- Hanya laluan pelayan yang telah menyemak semua URL boleh memanggil fungsi platform.
create function public.qm_lti_admin_platform(
  p_actor uuid, p_id uuid, p_data jsonb, p_versi timestamptz, p_deployments_semasa text[]
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_lama public.lti_platforms%rowtype;
  v_baru public.lti_platforms%rowtype;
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
    returning * into v_baru;
    v_action := 'lti.admin.platform.create';
  else
    select * into v_lama from public.lti_platforms
    where id = p_id and dikemas_pada is not distinct from p_versi
      and deployment_ids = p_deployments_semasa
    for update;
    if not found then raise serialization_failure; end if;
    if v_status is distinct from v_lama.status
      and not ((v_status = 'aktif' and v_lama.status = 'menunggu') or v_status = 'nyahaktif') then
      raise check_violation;
    end if;
    update public.lti_platforms set
      deployment_ids = v_deployments, auth_login_url = p_data->>'auth_login_url',
      auth_token_url = p_data->>'auth_token_url', jwks_url = p_data->>'jwks_url',
      status = v_status, dikemas_pada = clock_timestamp()
    where id = p_id returning * into v_baru;
    v_action := case when v_status = v_lama.status then 'lti.admin.platform.edit'
      when v_status = 'aktif' then 'lti.admin.platform.approve'
      else 'lti.admin.platform.deactivate' end;
  end if;
  insert into public.qm_audit_log(actor_id, action, target_type, target_id, meta)
  values (p_actor, v_action, 'lti_platform', v_baru.id::text,
    jsonb_build_object(
      'before', jsonb_build_object('status', v_lama.status, 'auth_login_url', v_lama.auth_login_url,
        'auth_token_url', v_lama.auth_token_url, 'jwks_url', v_lama.jwks_url, 'deployment_ids', v_lama.deployment_ids),
      'after', jsonb_build_object('status', v_baru.status, 'auth_login_url', v_baru.auth_login_url,
        'auth_token_url', v_baru.auth_token_url, 'jwks_url', v_baru.jwks_url, 'deployment_ids', v_baru.deployment_ids)));
  return v_baru.id;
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
      from public.qm_classes c
      where (v_admin or public.qm_lti_boleh_sunting_kod_topik(c.id))
        -- Kelas diarkib atau tamat hanya disenaraikan jika masih dipautkan.
        and ((not c.is_archived and c.ended_at is null)
          or exists (select 1 from public.lti_contexts y where y.class_id = c.id))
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
  if p_kelas is not null then
    perform 1 from public.qm_classes
      where id = p_kelas and not is_archived and ended_at is null for share;
    if not found then raise check_violation; end if;
  end if;
  update public.lti_contexts set class_id = p_kelas where id = p_id;
  insert into public.qm_audit_log(actor_id, action, target_type, target_id, meta)
  values (auth.uid(), 'lti.admin.context.link', 'lti_context', p_id::text,
    jsonb_build_object('before', jsonb_build_object('class_id', v_asal),
                       'after', jsonb_build_object('class_id', p_kelas)));
end;
$$;

-- Tempoh sah kod topik ialah tetapan umum admin Kuizen sahaja (T14).
create function public.qm_lti_admin_topics()
returns table (topic_code text, tempoh_sah_hari int)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.qm_admin_aktif() then raise insufficient_privilege; end if;
  return query
    with kod as (
      select q.topic_code from public.qm_live_quizzes q
      union select h.topic_code from public.qm_hunts h
      union select g.topic_code from public.topic_code_settings g
    )
    select kod.topic_code, g.tempoh_sah_hari
    from kod
    left join public.topic_code_settings g on g.topic_code = kod.topic_code
    where kod.topic_code is not null order by kod.topic_code;
end;
$$;

create function public.qm_lti_admin_tempoh(p_topic text, p_hari int)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_sebelum int;
begin
  if not public.qm_admin_aktif() then raise insufficient_privilege; end if;
  if p_topic is null or char_length(p_topic) > 64 or p_topic !~ '^[A-Z0-9]+(-[A-Z0-9]+)+$' or p_hari <= 0 then
    raise check_violation;
  end if;
  -- Baris diwujudkan dan dikunci dahulu supaya nilai sebelum tepat walaupun serentak.
  insert into public.topic_code_settings(topic_code) values (p_topic) on conflict (topic_code) do nothing;
  select s.tempoh_sah_hari into v_sebelum from public.topic_code_settings s
    where s.topic_code = p_topic for update;
  update public.topic_code_settings
    set tempoh_sah_hari = p_hari, dikemas_oleh = auth.uid(), dikemas_pada = now()
    where topic_code = p_topic;
  insert into public.qm_audit_log(actor_id, action, target_type, target_id, meta)
  values (auth.uid(), 'lti.admin.topic.validity', 'lti_topic', p_topic,
    jsonb_build_object('topic_code', p_topic,
      'before', jsonb_build_object('tempoh_sah_hari', v_sebelum),
      'after', jsonb_build_object('tempoh_sah_hari', p_hari)));
end;
$$;

revoke all on function public.qm_lti_admin_contexts(uuid), public.qm_lti_admin_link(uuid, uuid, uuid, boolean),
  public.qm_lti_admin_topics(), public.qm_lti_admin_tempoh(text, int) from public, anon;
grant execute on function public.qm_lti_admin_contexts(uuid), public.qm_lti_admin_link(uuid, uuid, uuid, boolean),
  public.qm_lti_admin_topics(), public.qm_lti_admin_tempoh(text, int) to authenticated;

notify pgrst, 'reload schema';
