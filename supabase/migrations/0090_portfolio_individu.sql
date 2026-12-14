alter table public.qm_hunts
  add column if not exists portfolio_individu boolean not null default false;

create table public.qm_portfolio_submissions (
  id uuid primary key default gen_random_uuid(),
  hunt_id uuid not null references public.qm_hunts(id) on delete cascade,
  class_id uuid not null references public.qm_classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  teks text check (char_length(teks) <= 10000),
  link_url text,
  file_code text,
  status text not null default 'in_review' check (status in ('in_review', 'needs_revision', 'graded')),
  score int check (score between 0 and 100),
  feedback text,
  graded_by uuid references auth.users(id) on delete set null,
  graded_at timestamptz,
  versi int not null default 1 check (versi > 0),
  dihantar_pada timestamptz not null default now(),
  dikemas_pada timestamptz not null default now(),
  unique (hunt_id, class_id, user_id),
  check (status <> 'graded' or score is not null)
);

create table public.qm_portfolio_submission_history (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.qm_portfolio_submissions(id) on delete cascade,
  versi int not null,
  status text not null,
  teks text,
  link_url text,
  file_code text,
  score int,
  feedback text,
  oleh uuid references auth.users(id) on delete set null,
  pada timestamptz not null,
  pending_manual boolean not null
);

create index qm_portfolio_history_submission_idx
  on public.qm_portfolio_submission_history (submission_id, id);

alter table public.qm_portfolio_submissions enable row level security;
alter table public.qm_portfolio_submission_history enable row level security;
revoke all on public.qm_portfolio_submissions, public.qm_portfolio_submission_history
  from public, anon, authenticated, service_role;
grant select on public.qm_portfolio_submissions, public.qm_portfolio_submission_history to service_role;

-- Peranan dikira semula semasa penulisan. Tiada akses pendidik global.
create function public.qm_portfolio_role(p_actor uuid, p_hunt uuid, p_class uuid)
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$
  select case
    when p.role in ('educator', 'admin', 'superadmin') and p.approved and (
      c.owner_id = p.id or exists (
        select 1 from public.qm_class_educators e
        where e.class_id = c.id and e.educator_id = p.id and e.role = 'co_creator' and e.accepted_at is not null
      )
    ) then 'educator'
    when p.role = 'participant' and exists (
      select 1 from public.qm_class_members m where m.class_id = c.id and m.user_id = p.id
    ) then 'participant'
  end
  from public.qm_hunts h
  join public.qm_classes c on c.id = h.class_id
  join public.qm_profiles p on p.id = p_actor
  where h.id = p_hunt and c.id = p_class and h.portfolio_individu
    and not coalesce(p.suspended, false)
    and public.qm_quest_features_allowed(c.owner_id);
$$;

-- Portfolio mengambil keputusan terkini. Kuiz terus menggunakan syarat markah terbaik D.
create function public.qm_lti_kemas_pencapaian(
  p_user uuid, p_topic text, p_markah int, p_kelas uuid, p_aktiviti uuid, p_jenis text, p_dicapai_pada timestamptz
)
returns void
language sql security definer
set search_path = public, pg_temp
as $$
  insert into public.topic_achievements as sedia (
    kuizen_user_id, topic_code, markah_terbaik, sumber_kelas_id,
    sumber_aktiviti_id, sumber_jenis, dicapai_pada
  )
  select p_user, p_topic, p_markah, p_kelas, p_aktiviti, p_jenis, p_dicapai_pada
  where p_jenis = 'portfolio'
  on conflict (kuizen_user_id, topic_code) do update
    set markah_terbaik = excluded.markah_terbaik,
        sumber_kelas_id = excluded.sumber_kelas_id,
        sumber_aktiviti_id = excluded.sumber_aktiviti_id,
        sumber_jenis = excluded.sumber_jenis,
        dicapai_pada = excluded.dicapai_pada,
        dikemas_pada = now()
    where sedia.sumber_jenis is distinct from 'portfolio'
       or excluded.dicapai_pada >= sedia.dicapai_pada;
$$;

create function public.qm_portfolio_record()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_pending boolean := false;
begin
  if tg_op = 'UPDATE' and new is not distinct from old then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.dikemas_pada = old.dikemas_pada
    and new.graded_by is null and old.graded_by is not null
    and new.status = old.status and new.versi = old.versi then
    return new;
  end if;

  if new.status = 'needs_revision' then
    v_pending := true;
  elsif new.status = 'in_review' then
    v_pending := tg_op = 'INSERT' or old.status = 'needs_revision';
  end if;

  insert into public.qm_portfolio_submission_history (
    submission_id, versi, status, teks, link_url, file_code, score, feedback, oleh, pada, pending_manual
  )
  values (
    new.id, new.versi, new.status, new.teks, new.link_url, new.file_code,
    new.score, new.feedback, coalesce(new.graded_by, new.user_id), new.dikemas_pada, v_pending
  );

  if new.status = 'graded' then
    begin
      perform public.qm_lti_kemas_pencapaian(
        new.user_id, h.topic_code, new.score, new.class_id, new.hunt_id, 'portfolio', coalesce(new.graded_at, new.dikemas_pada)
      )
      from public.qm_hunts h
      where h.id = new.hunt_id and h.class_id = new.class_id and h.topic_code is not null;
    exception when others then
      raise warning 'Portfolio achievement update failed for submission % (SQLSTATE %)', new.id, sqlstate;
    end;
  end if;
  return new;
end;
$$;

create trigger qm_portfolio_record
  after insert or update on public.qm_portfolio_submissions
  for each row execute function public.qm_portfolio_record();

create function public.qm_portfolio_list(p_actor uuid, p_hunt uuid, p_class uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.qm_portfolio_role(p_actor, p_hunt, p_class);
begin
  if v_role = 'participant' then
    return jsonb_build_object('submission', (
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


create function public.qm_portfolio_submit(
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

  if (p_teks is null and p_link is null and p_file is null)
    or char_length(p_teks) > 10000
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
  p_action text, p_score int, p_feedback text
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

  if p_action is null or p_action not in ('grade', 'revise')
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

revoke all on function public.qm_lti_kemas_pencapaian(uuid, text, int, uuid, uuid, text, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.qm_portfolio_record() from public, anon, authenticated, service_role;
revoke all on function public.qm_portfolio_role(uuid, uuid, uuid),
  public.qm_portfolio_list(uuid, uuid, uuid),
  public.qm_portfolio_submit(uuid, uuid, uuid, text, text, text),
  public.qm_portfolio_review(uuid, uuid, uuid, uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.qm_portfolio_role(uuid, uuid, uuid),
  public.qm_portfolio_list(uuid, uuid, uuid),
  public.qm_portfolio_submit(uuid, uuid, uuid, text, text, text),
  public.qm_portfolio_review(uuid, uuid, uuid, uuid, text, int, text) to service_role;

notify pgrst, 'reload schema';
