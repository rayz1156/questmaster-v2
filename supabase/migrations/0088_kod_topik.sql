alter table public.qm_live_quizzes add column if not exists topic_code text;
alter table public.qm_hunts add column if not exists topic_code text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'qm_live_quizzes_topic_code_check'
      and conrelid = 'public.qm_live_quizzes'::regclass
  ) then
    alter table public.qm_live_quizzes add constraint qm_live_quizzes_topic_code_check
      check (topic_code is null or (class_id is not null
        and char_length(topic_code) <= 64 and topic_code ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'qm_hunts_topic_code_check'
      and conrelid = 'public.qm_hunts'::regclass
  ) then
    alter table public.qm_hunts add constraint qm_hunts_topic_code_check
      check (topic_code is null or (class_id is not null
        and char_length(topic_code) <= 64 and topic_code ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'));
  end if;
end;
$$;

create unique index if not exists qm_live_quizzes_kelas_topik_uidx
  on public.qm_live_quizzes (class_id, topic_code) where topic_code is not null;
create unique index if not exists qm_hunts_kelas_topik_uidx
  on public.qm_hunts (class_id, topic_code) where topic_code is not null;

create or replace function public.qm_lti_boleh_sunting_kod_topik(p_kelas uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.qm_profiles p
    join public.qm_classes c on c.id = p_kelas
    where p.id = auth.uid() and p.approved and not coalesce(p.suspended, false)
      and (
        p.role in ('admin', 'superadmin')
        or (p.role = 'educator' and (c.owner_id = p.id or exists (
          select 1 from public.qm_class_educators e
          where e.class_id = c.id and e.educator_id = p.id and e.accepted_at is not null
        )))
      )
  );
$$;
revoke all on function public.qm_lti_boleh_sunting_kod_topik(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.qm_lti_boleh_sunting_kod_topik(uuid) to authenticated;

create or replace function public.qm_lti_pagar_kod_topik()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if old.topic_code is not distinct from new.topic_code
      and old.class_id is not distinct from new.class_id
      and old.owner_id is not distinct from new.owner_id then
      return new;
    end if;

    -- Semak kelas asal sebelum mengosongkan kod atau memindahkan aktiviti.
    if old.topic_code is not null and not public.qm_lti_boleh_sunting_kod_topik(old.class_id) then
      raise insufficient_privilege using message = 'Forbidden';
    end if;
  end if;

  if new.topic_code is not null then
    if new.class_id is null then
      raise check_violation using message = 'A topic code requires a class.';
    end if;
    if not public.qm_lti_boleh_sunting_kod_topik(new.class_id) then
      raise insufficient_privilege using message = 'Forbidden';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.qm_lti_pagar_kod_topik() from public, anon, authenticated, service_role;

drop trigger if exists qm_lti_pagar_kod_topik on public.qm_live_quizzes;
create trigger qm_lti_pagar_kod_topik
  before insert or update of topic_code, class_id, owner_id on public.qm_live_quizzes
  for each row execute function public.qm_lti_pagar_kod_topik();

drop trigger if exists qm_lti_pagar_kod_topik on public.qm_hunts;
create trigger qm_lti_pagar_kod_topik
  before insert or update of topic_code, class_id, owner_id on public.qm_hunts
  for each row execute function public.qm_lti_pagar_kod_topik();

create table if not exists public.topic_code_settings (
  topic_code text primary key check (char_length(topic_code) <= 64 and topic_code ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'),
  tempoh_sah_hari int check (tempoh_sah_hari > 0),
  dikemas_oleh uuid,
  dikemas_pada timestamptz not null default now()
);

create table if not exists public.topic_achievements (
  kuizen_user_id uuid not null references auth.users(id) on delete cascade,
  topic_code text not null check (char_length(topic_code) <= 64 and topic_code ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'),
  markah_terbaik int not null check (markah_terbaik between 0 and 100),
  sumber_kelas_id uuid,
  sumber_aktiviti_id uuid,
  sumber_jenis text check (sumber_jenis in ('quiz', 'portfolio')),
  dicapai_pada timestamptz not null,
  dikemas_pada timestamptz not null default now(),
  primary key (kuizen_user_id, topic_code)
);

alter table public.topic_code_settings enable row level security;
alter table public.topic_achievements enable row level security;
revoke all on public.topic_code_settings, public.topic_achievements
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.topic_code_settings to service_role;
grant select on public.topic_achievements to service_role;

create or replace function public.qm_lti_kemas_pencapaian(
  p_user uuid, p_topic text, p_markah int, p_kelas uuid, p_aktiviti uuid, p_jenis text
)
returns void
language sql security definer
set search_path = public
as $$
  insert into public.topic_achievements as sedia (
    kuizen_user_id, topic_code, markah_terbaik, sumber_kelas_id,
    sumber_aktiviti_id, sumber_jenis, dicapai_pada
  )
  values (p_user, p_topic, p_markah, p_kelas, p_aktiviti, p_jenis, now())
  on conflict (kuizen_user_id, topic_code) do update
    set markah_terbaik = excluded.markah_terbaik,
        sumber_kelas_id = excluded.sumber_kelas_id,
        sumber_aktiviti_id = excluded.sumber_aktiviti_id,
        sumber_jenis = excluded.sumber_jenis,
        dicapai_pada = excluded.dicapai_pada,
        dikemas_pada = now()
    where excluded.markah_terbaik > sedia.markah_terbaik;
$$;
revoke all on function public.qm_lti_kemas_pencapaian(uuid, text, int, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.qm_lti_kemas_pencapaian(uuid, text, int, uuid, uuid, text) to service_role;

create or replace function public.qm_lti_pencapaian_sah(p_user uuid, p_topic text)
returns table (markah int, dicapai_pada timestamptz)
language sql stable
set search_path = public
as $$
  select a.markah_terbaik, a.dicapai_pada
  from public.topic_achievements a
  left join public.topic_code_settings t on t.topic_code = a.topic_code
  where a.kuizen_user_id = p_user and a.topic_code = p_topic
    and (t.tempoh_sah_hari is null
      or a.dicapai_pada + make_interval(days => t.tempoh_sah_hari) > now());
$$;
revoke all on function public.qm_lti_pencapaian_sah(uuid, text) from public, anon, authenticated;
grant execute on function public.qm_lti_pencapaian_sah(uuid, text) to service_role;

create or replace function public.qm_lti_rekod_solo_selesai()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.qm_lti_kemas_pencapaian(
    new.user_id, q.topic_code,
    round(100.0 * new.correct / greatest(cardinality(new.question_ids), 1))::int,
    q.class_id, q.id, 'quiz'
  )
  from public.qm_live_quizzes q
  join public.qm_classes c on c.id = q.class_id
  join public.qm_profiles p on p.id = c.owner_id
  where q.id = new.quiz_id and q.topic_code is not null
    and p.role in ('educator', 'admin', 'superadmin') and p.approved and not coalesce(p.suspended, false)
    and new.user_id <> c.owner_id and new.user_id <> q.owner_id;
  return new;
exception when others then
  raise warning 'Pencapaian solo tidak dapat direkodkan (SQLSTATE %)', sqlstate;
  return new;
end;
$$;
revoke all on function public.qm_lti_rekod_solo_selesai() from public, anon, authenticated, service_role;

drop trigger if exists qm_lti_solo_selesai on public.qm_solo_runs;
create trigger qm_lti_solo_selesai
  after update of status on public.qm_solo_runs
  for each row
  when (new.status = 'finished' and old.status <> 'finished'
    and new.user_id is not null and not coalesce(new.test_mode, false))
  execute function public.qm_lti_rekod_solo_selesai();

-- Pemilik fungsi mengisi rekod lama secara berasingan daripada migrasi.
create or replace function public.qm_lti_isi_pencapaian_lama()
returns void
language sql
set search_path = public
as $$
  with larian as (
    select r.id, r.user_id, q.topic_code, q.class_id, q.id as quiz_id,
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
  )
  insert into public.topic_achievements as sedia (
    kuizen_user_id, topic_code, markah_terbaik, sumber_kelas_id,
    sumber_aktiviti_id, sumber_jenis, dicapai_pada
  )
  select distinct on (user_id, topic_code)
    user_id, topic_code, markah, class_id, quiz_id, 'quiz', tarikh
  from larian
  where markah between 0 and 100
  order by user_id, topic_code, markah desc, tarikh, id
  on conflict (kuizen_user_id, topic_code) do update
    set markah_terbaik = excluded.markah_terbaik,
        sumber_kelas_id = excluded.sumber_kelas_id,
        sumber_aktiviti_id = excluded.sumber_aktiviti_id,
        sumber_jenis = excluded.sumber_jenis,
        dicapai_pada = excluded.dicapai_pada,
        dikemas_pada = now()
    where excluded.markah_terbaik > sedia.markah_terbaik;
$$;
revoke all on function public.qm_lti_isi_pencapaian_lama() from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';
