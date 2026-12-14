create table public.topic_achievement_sources (
  kuizen_user_id uuid not null references auth.users(id) on delete cascade,
  topic_code text not null,
  sumber_kelas_id uuid,
  sumber_aktiviti_id uuid,
  sumber_jenis text check (sumber_jenis in ('quiz', 'portfolio')),
  markah int not null check (markah between 0 and 100),
  dicapai_pada timestamptz not null,
  unique nulls not distinct (kuizen_user_id, topic_code, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis)
);

alter table public.topic_achievement_sources enable row level security;
revoke all on public.topic_achievement_sources from public, anon, authenticated, service_role;

insert into public.topic_achievement_sources
select kuizen_user_id, topic_code, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis,
  markah_terbaik, dicapai_pada
from public.topic_achievements;

create function public.qm_lti_simpan_sumber(
  p_user uuid, p_topic text, p_markah int, p_kelas uuid, p_aktiviti uuid, p_jenis text, p_tarikh timestamptz
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Siri kemas kini untuk peserta dan topik yang sama, termasuk rekod pertama.
  insert into public.topic_achievements as a (
    kuizen_user_id, topic_code, markah_terbaik, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis, dicapai_pada
  ) values (p_user, p_topic, p_markah, p_kelas, p_aktiviti, p_jenis, p_tarikh)
  on conflict (kuizen_user_id, topic_code) do update set dikemas_pada = a.dikemas_pada;

  insert into public.topic_achievement_sources as s (
    kuizen_user_id, topic_code, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis, markah, dicapai_pada
  ) values (p_user, p_topic, p_kelas, p_aktiviti, p_jenis, p_markah, p_tarikh)
  on conflict (kuizen_user_id, topic_code, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis)
  do update set markah = excluded.markah, dicapai_pada = excluded.dicapai_pada
  where case when excluded.sumber_jenis = 'portfolio'
    then excluded.dicapai_pada >= s.dicapai_pada
    else excluded.markah > s.markah end;

  with terbaik as (
    select s.markah, s.sumber_kelas_id, s.sumber_aktiviti_id, s.sumber_jenis, s.dicapai_pada
    from public.topic_achievement_sources s
    join public.topic_achievements a using (kuizen_user_id, topic_code)
    where s.kuizen_user_id = p_user and s.topic_code = p_topic
    order by s.markah desc, (s.sumber_jenis = 'quiz') desc nulls last,
      (s.sumber_kelas_id is not distinct from a.sumber_kelas_id
       and s.sumber_aktiviti_id is not distinct from a.sumber_aktiviti_id
       and s.sumber_jenis is not distinct from a.sumber_jenis) desc,
      s.dicapai_pada, s.sumber_kelas_id, s.sumber_aktiviti_id, s.sumber_jenis
    limit 1
  )
  update public.topic_achievements a
  set markah_terbaik = t.markah, sumber_kelas_id = t.sumber_kelas_id,
    sumber_aktiviti_id = t.sumber_aktiviti_id, sumber_jenis = t.sumber_jenis,
    dicapai_pada = t.dicapai_pada, dikemas_pada = now()
  from terbaik t
  where a.kuizen_user_id = p_user and a.topic_code = p_topic
    and (a.markah_terbaik, a.sumber_kelas_id, a.sumber_aktiviti_id, a.sumber_jenis, a.dicapai_pada)
      is distinct from (t.markah, t.sumber_kelas_id, t.sumber_aktiviti_id, t.sumber_jenis, t.dicapai_pada);
end;
$$;
revoke all on function public.qm_lti_simpan_sumber(uuid, text, int, uuid, uuid, text, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function public.qm_lti_kemas_pencapaian(
  p_user uuid, p_topic text, p_markah int, p_kelas uuid, p_aktiviti uuid, p_jenis text
)
returns void
language sql security definer
set search_path = public, pg_temp
as $$
  select public.qm_lti_simpan_sumber(p_user, p_topic, p_markah, p_kelas, p_aktiviti, p_jenis, now());
$$;

create or replace function public.qm_lti_kemas_pencapaian(
  p_user uuid, p_topic text, p_markah int, p_kelas uuid, p_aktiviti uuid, p_jenis text, p_dicapai_pada timestamptz
)
returns void
language sql security definer
set search_path = public, pg_temp
as $$
  select public.qm_lti_simpan_sumber(p_user, p_topic, p_markah, p_kelas, p_aktiviti, p_jenis, p_dicapai_pada)
  where p_jenis = 'portfolio';
$$;

create or replace function public.qm_lti_isi_pencapaian_lama()
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_run record;
begin
  for v_run in
    select distinct on (r.user_id, q.topic_code, q.class_id, q.id)
      r.user_id, q.topic_code, q.class_id, q.id as quiz_id,
      round(100.0 * r.correct / greatest(cardinality(r.question_ids), 1))::int as markah,
      coalesce(r.finished_at, r.started_at) as tarikh
    from public.qm_solo_runs r
    join public.qm_live_quizzes q on q.id = r.quiz_id
    join public.qm_classes c on c.id = q.class_id
    join public.qm_profiles p on p.id = c.owner_id
    where r.status = 'finished' and r.user_id is not null
      and not coalesce(r.test_mode, false) and q.topic_code is not null
      and p.role in ('educator', 'admin', 'superadmin') and p.approved and not coalesce(p.suspended, false)
      and r.user_id <> c.owner_id and r.user_id <> q.owner_id
      and round(100.0 * r.correct / greatest(cardinality(r.question_ids), 1)) between 0 and 100
    order by r.user_id, q.topic_code, q.class_id, q.id, markah desc, tarikh, r.id
  loop
    perform public.qm_lti_simpan_sumber(v_run.user_id, v_run.topic_code, v_run.markah,
      v_run.class_id, v_run.quiz_id, 'quiz', v_run.tarikh);
  end loop;
end;
$$;

-- Pulihkan sumber kuiz dan penilaian terkini yang boleh diperoleh daripada sejarah.
select public.qm_lti_isi_pencapaian_lama();

do $$
declare
  v_grade record;
begin
  for v_grade in
    select distinct on (s.id) s.user_id, h.topic_code, s.class_id, s.hunt_id, r.score, r.pada
    from public.qm_portfolio_submissions s
    join public.qm_portfolio_submission_history r on r.submission_id = s.id
    join public.qm_hunts h on h.id = s.hunt_id and h.class_id = s.class_id
    where r.status = 'graded' and r.score is not null and h.topic_code is not null
    order by s.id, r.id desc
  loop
    if not exists (
      select 1 from public.topic_achievement_sources a
      where a.kuizen_user_id = v_grade.user_id and a.topic_code = v_grade.topic_code
        and a.sumber_kelas_id = v_grade.class_id and a.sumber_aktiviti_id = v_grade.hunt_id
        and a.sumber_jenis = 'portfolio' and a.markah = v_grade.score
    ) then
      perform public.qm_lti_kemas_pencapaian(v_grade.user_id, v_grade.topic_code, v_grade.score,
        v_grade.class_id, v_grade.hunt_id, 'portfolio', v_grade.pada);
    end if;
  end loop;
end;
$$;

-- Satu baris per kelas menyelaraskan penetapan kod merentas dua jadual.
create table public.qm_lti_kunci_topik_kelas (
  class_id uuid primary key references public.qm_classes(id) on delete cascade
);
alter table public.qm_lti_kunci_topik_kelas enable row level security;
revoke all on public.qm_lti_kunci_topik_kelas from public, anon, authenticated, service_role;

create function public.qm_lti_pagar_jenis_topik()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_portfolio boolean := false;
  v_id uuid;
begin
  if new.topic_code is null or new.class_id is null then
    return new;
  end if;
  if tg_table_name = 'qm_hunts' then
    v_portfolio := new.portfolio_individu;
    v_id := new.id;
  end if;

  if tg_op = 'UPDATE' and old.topic_code is not distinct from new.topic_code
    and old.class_id is not distinct from new.class_id then
    if tg_table_name <> 'qm_hunts' then
      return new;
    elsif old.portfolio_individu = v_portfolio then
      return new;
    elsif not public.qm_lti_boleh_sunting_kod_topik(new.class_id) then
      raise insufficient_privilege using message = 'Forbidden';
    end if;
  end if;

  insert into public.qm_lti_kunci_topik_kelas (class_id) values (new.class_id)
  on conflict (class_id) do update set class_id = excluded.class_id;

  if exists (
    select 1 from public.qm_hunts h
    where h.class_id = new.class_id and h.topic_code = new.topic_code
      and h.id is distinct from v_id and h.portfolio_individu <> v_portfolio
  ) or (v_portfolio and exists (
    select 1 from public.qm_live_quizzes q
    where q.class_id = new.class_id and q.topic_code = new.topic_code
  )) then
    raise check_violation using message = 'A portfolio and an objective activity cannot share a topic code in the same class.';
  end if;
  return new;
end;
$$;
revoke all on function public.qm_lti_pagar_jenis_topik() from public, anon, authenticated, service_role;

create trigger qm_lti_topik_pagar_jenis
  before insert or update of topic_code, class_id on public.qm_live_quizzes
  for each row execute function public.qm_lti_pagar_jenis_topik();
create trigger qm_lti_topik_pagar_jenis
  before insert or update of topic_code, class_id, portfolio_individu on public.qm_hunts
  for each row execute function public.qm_lti_pagar_jenis_topik();

-- Fail lama kekal disekat pada laluan awam walaupun hantaran dipadam.
create table public.qm_portfolio_fail_terlindung (
  file_code text primary key
);
alter table public.qm_portfolio_fail_terlindung enable row level security;
revoke all on public.qm_portfolio_fail_terlindung from public, anon, authenticated, service_role;

insert into public.qm_portfolio_fail_terlindung (file_code)
select distinct file_code from public.qm_portfolio_submission_history where file_code is not null;
grant select on public.qm_portfolio_fail_terlindung to service_role;

create function public.qm_portfolio_fail_lama(p_file text)
returns boolean
language sql stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.qm_portfolio_fail_terlindung h where h.file_code = p_file
  );
$$;
revoke all on function public.qm_portfolio_fail_lama(text) from public, anon, authenticated, service_role;
grant execute on function public.qm_portfolio_fail_lama(text) to service_role;

create or replace function public.qm_portfolio_record()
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
    perform public.qm_lti_kemas_pencapaian(
      new.user_id, h.topic_code, new.score, new.class_id, new.hunt_id, 'portfolio', coalesce(new.graded_at, new.dikemas_pada)
    )
    from public.qm_hunts h
    where h.id = new.hunt_id and h.class_id = new.class_id and h.topic_code is not null;
  end if;
  return new;
end;
$$;

grant select (id, file_code, uploaded_by, class_id) on public.qm_file_usage to service_role;

notify pgrst, 'reload schema';
