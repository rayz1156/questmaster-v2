-- Pagar hantaran dan semakan portfolio individu.

create or replace function public.qm_portfolio_list(p_actor uuid, p_hunt uuid, p_class uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.qm_portfolio_role(p_actor, p_hunt, p_class);
begin
  if v_role = 'participant' then
    return jsonb_build_object('can_submit', (
      select c.ended_at is null and not coalesce(c.is_archived, false) and h.status = 'active'
      from public.qm_classes c cross join public.qm_hunts h
      where c.id = p_class and h.id = p_hunt
    ), 'submission', (
      select to_jsonb(s) from public.qm_portfolio_submissions s
      where s.hunt_id = p_hunt and s.class_id = p_class and s.user_id = p_actor
    ));
  elsif v_role = 'educator' then
    return jsonb_build_object('submissions', (
      select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('display_name', p.display_name)
        order by s.dihantar_pada desc, s.id), '[]'::jsonb)
      from public.qm_portfolio_submissions s
      left join public.qm_profiles p on p.id = s.user_id
      where s.hunt_id = p_hunt and s.class_id = p_class
    ));
  end if;
  raise insufficient_privilege using message = 'Forbidden';
end;
$$;

create or replace function public.qm_portfolio_submit(
  p_actor uuid, p_hunt uuid, p_class uuid, p_teks text, p_link text, p_file text
)
returns public.qm_portfolio_submissions
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.qm_portfolio_submissions;
begin
  if public.qm_portfolio_role(p_actor, p_hunt, p_class) is distinct from 'participant' then
    raise insufficient_privilege using message = 'Forbidden';
  end if;

  -- Selaraskan perubahan status aktiviti dan kelas dengan hantaran serentak.
  perform 1 from public.qm_hunts
    where id = p_hunt and status = 'active'
    for share;
  if not found then
    raise sqlstate 'PT423' using message = 'Activity is closed';
  end if;

  perform 1 from public.qm_classes
    where id = p_class and ended_at is null and not coalesce(is_archived, false)
    for share;
  if not found then
    raise sqlstate 'PT423' using message = 'Class is closed';
  end if;

  if (p_teks is null and p_link is null and p_file is null)
    or char_length(p_teks) > 10000
    or char_length(p_link) > 2048 or char_length(p_file) > 512
    or (p_link is not null and p_link !~* '^https://')
    or (p_file is not null and p_file !~ '^s5__[A-Za-z0-9_-]+$') then
    raise invalid_parameter_value using message = 'Invalid submission';
  end if;

  insert into public.qm_portfolio_submissions as s (hunt_id, class_id, user_id, teks, link_url, file_code)
  values (p_hunt, p_class, p_actor, p_teks, p_link, p_file)
  on conflict (hunt_id, class_id, user_id) do update
    set teks = excluded.teks, link_url = excluded.link_url, file_code = excluded.file_code,
        status = 'in_review', score = null, feedback = null, graded_by = null, graded_at = null,
        versi = s.versi + 1, dihantar_pada = clock_timestamp(), dikemas_pada = clock_timestamp()
  returning * into v_row;
  return v_row;
end;
$$;

create function public.qm_portfolio_review(
  p_actor uuid, p_hunt uuid, p_class uuid, p_submission uuid,
  p_action text, p_score int, p_feedback text, p_versi int
)
returns public.qm_portfolio_submissions
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.qm_portfolio_submissions;
begin
  if public.qm_portfolio_role(p_actor, p_hunt, p_class) is distinct from 'educator' then
    raise insufficient_privilege using message = 'Forbidden';
  end if;

  if p_versi is null or p_versi < 1 or char_length(p_feedback) > 5000
    or p_action is null or p_action not in ('grade', 'revise')
    or (p_action = 'grade' and (p_score is null or p_score not between 0 and 100))
    or (p_action = 'revise' and nullif(btrim(p_feedback), '') is null) then
    raise invalid_parameter_value using message = 'Invalid review';
  end if;

  select * into v_row
    from public.qm_portfolio_submissions
    where id = p_submission and hunt_id = p_hunt and class_id = p_class
    for update;
  if not found then
    raise no_data_found using message = 'Submission not found';
  end if;
  if v_row.user_id = p_actor then
    raise insufficient_privilege using message = 'Forbidden';
  end if;

  if v_row.versi <> p_versi then
    raise sqlstate 'PT409' using message = 'Submission version changed';
  end if;

  update public.qm_portfolio_submissions
  set status = case when p_action = 'grade' then 'graded' else 'needs_revision' end,
      score = case when p_action = 'grade' then p_score end,
      feedback = p_feedback, graded_by = p_actor,
      graded_at = case when p_action = 'grade' then clock_timestamp() end,
      dikemas_pada = clock_timestamp()
  where id = v_row.id
  returning * into v_row;
  return v_row;
end;
$$;

-- Gugurkan tandatangan lama supaya setiap penilaian mengikat versi yang dilihat.
drop function public.qm_portfolio_review(uuid, uuid, uuid, uuid, text, int, text);
revoke all on function public.qm_portfolio_review(uuid, uuid, uuid, uuid, text, int, text, int)
  from public, anon, authenticated;
grant execute on function public.qm_portfolio_review(uuid, uuid, uuid, uuid, text, int, text, int)
  to service_role;

notify pgrst, 'reload schema';
