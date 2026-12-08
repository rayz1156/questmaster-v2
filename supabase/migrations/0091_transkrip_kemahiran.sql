create table if not exists public.qm_skill_frameworks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{0,49}$'),
  name_ms text not null, name_en text not null,
  reference_text text, reference_required boolean not null default false,
  is_default boolean not null default false, is_active boolean not null default true,
  created_by uuid references public.qm_profiles(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not reference_required or nullif(btrim(reference_text), '') is not null)
);
create unique index if not exists qm_skill_framework_default on public.qm_skill_frameworks (is_default) where is_default;

create table if not exists public.qm_skill_levels (
  id uuid primary key default gen_random_uuid(),
  framework_id uuid not null references public.qm_skill_frameworks(id) on delete cascade,
  level_no smallint not null check (level_no between 1 and 9),
  name_ms text not null, name_en text not null, description_ms text, description_en text,
  unique (framework_id, level_no)
);

insert into public.qm_skill_frameworks (code, name_ms, name_en, reference_text, reference_required, is_default)
values ('pintar_ai', 'PINTAR-AI', 'PINTAR-AI', 'PINTAR-AI Pedagogy (MyIPO Copyright LY2026W00108)', true, true),
       ('l1_l5', 'L1-L5', 'L1-L5', null, false, false)
on conflict (code) do nothing;
insert into public.qm_skill_levels (framework_id, level_no, name_ms, name_en)
select f.id, s.n, s.ms, s.en from public.qm_skill_frameworks f
join (values
 ('pintar_ai',1,'Pengguna','Learner-User'), ('pintar_ai',2,'Penyesuai','Adapter'),
 ('pintar_ai',3,'Pembina','Builder'), ('pintar_ai',4,'Pencipta','Creator'),
 ('pintar_ai',5,'Penyebar','Disseminator'), ('l1_l5',1,'L1 Minat','L1 Interest'),
 ('l1_l5',2,'L2 Faham','L2 Understand'), ('l1_l5',3,'L3 Guna','L3 Apply'),
 ('l1_l5',4,'L4 Selamat','L4 Safe'), ('l1_l5',5,'L5 Nilai','L5 Evaluate')
) s(code,n,ms,en) on s.code = f.code on conflict (framework_id, level_no) do nothing;

create table if not exists public.qm_class_transcript_settings (
  class_id uuid primary key references public.qm_classes(id) on delete cascade,
  framework_id uuid not null references public.qm_skill_frameworks(id),
  threshold_pct smallint not null default 70 check (threshold_pct between 1 and 100),
  pre_hunt_id uuid references public.qm_hunts(id) on delete set null,
  post_hunt_id uuid references public.qm_hunts(id) on delete set null,
  pre_quiz_id uuid references public.qm_live_quizzes(id) on delete set null,
  post_quiz_id uuid references public.qm_live_quizzes(id) on delete set null,
  course_hours numeric(5,1) check (course_hours > 0), organizer_name text,
  delivery_mode text not null default 'certificate_only' check (delivery_mode in ('with_certificate','separate','certificate_only')),
  default_lang text not null default 'ms' check (default_lang in ('ms','en')),
  updated_by uuid references public.qm_profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (pre_hunt_id <> post_hunt_id),
  check (num_nonnulls(pre_hunt_id, pre_quiz_id) <= 1),
  check (num_nonnulls(post_hunt_id, post_quiz_id) <= 1)
);

create table if not exists public.qm_challenge_skill_tags (
  challenge_id uuid primary key references public.qm_challenges(id) on delete cascade,
  skill_label text not null check (char_length(btrim(skill_label)) between 1 and 120),
  updated_by uuid references public.qm_profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.qm_challenge_skill_levels (
  challenge_id uuid references public.qm_challenge_skill_tags(challenge_id) on delete cascade,
  level_id uuid references public.qm_skill_levels(id) on delete cascade,
  primary key (challenge_id, level_id)
);

create table if not exists public.qm_transcripts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.qm_classes(id) on delete cascade,
  participant_id uuid not null references public.qm_profiles(id) on delete cascade,
  certificate_id uuid references public.qm_certificates(id) on delete set null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  lang text not null default 'ms' check (lang in ('ms','en')),
  pdf_path text not null check (pdf_path = class_id::text || '/transkrip/' || id::text || '.pdf'),
  public_token text not null unique default replace(gen_random_uuid()::text, '-', '') check (public_token ~ '^[0-9a-f]{32}$'),
  public_revoked_at timestamptz,
  manage_token text not null unique default replace(gen_random_uuid()::text, '-', '') check (manage_token ~ '^[0-9a-f]{32}$'),
  generated_at timestamptz not null default now(),
  generated_by uuid references public.qm_profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (class_id, participant_id)
);

create table if not exists public.qm_course_catalog (
  id uuid primary key default gen_random_uuid(), name text not null,
  framework_id uuid not null, target_level_no smallint not null,
  skill_keywords text[] not null default '{}',
  description text check (char_length(description) <= 300),
  registration_url text not null check (registration_url ~ '^https://[^[:space:]]+$'),
  hrdc_claimable boolean not null default false, is_active boolean not null default true,
  sort_order integer not null default 0,
  foreign key (framework_id,target_level_no) references public.qm_skill_levels(framework_id,level_no)
);

create or replace function public.qm_transcript_check_sources()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from unnest(array[new.pre_hunt_id,new.post_hunt_id]) v(id)
             where v.id is not null and not exists (select 1 from public.qm_hunts h where h.id=v.id and h.class_id=new.class_id))
     or exists (select 1 from unnest(array[new.pre_quiz_id,new.post_quiz_id]) v(id)
             where v.id is not null and not exists (select 1 from public.qm_live_quizzes q
                where q.id=v.id and q.class_id=new.class_id and q.solo_test_mode)) then
    raise exception 'Invalid measurement source for class' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.qm_transcript_check_sources() from public, anon, authenticated;
drop trigger if exists qm_transcript_check_sources on public.qm_class_transcript_settings;
create trigger qm_transcript_check_sources before insert or update on public.qm_class_transcript_settings
for each row execute function public.qm_transcript_check_sources();

create or replace function public.qm_transcript_check_level()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from public.qm_challenges c join public.qm_hunts h on h.id=c.hunt_id
    left join public.qm_class_transcript_settings s on s.class_id=h.class_id
    join public.qm_skill_levels l on l.id=new.level_id
    where c.id=new.challenge_id and h.class_id is not null and l.framework_id=coalesce(
      s.framework_id,(select f.id from public.qm_skill_frameworks f where f.is_default))
  ) then
    raise exception 'Skill level does not belong to the class framework' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.qm_transcript_check_level() from public, anon, authenticated;
drop trigger if exists qm_transcript_check_level on public.qm_challenge_skill_levels;
create trigger qm_transcript_check_level before insert or update on public.qm_challenge_skill_levels
for each row execute function public.qm_transcript_check_level();

create or replace function public.qm_transcript_pengguna_aktif()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.qm_profiles p where p.id=auth.uid() and not p.suspended)
$$;
revoke all on function public.qm_transcript_pengguna_aktif() from public, anon, authenticated;
grant execute on function public.qm_transcript_pengguna_aktif() to authenticated;

create or replace function public.qm_transcript_can_tag(p_challenge uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.qm_transcript_pengguna_aktif() and exists (
    select 1 from public.qm_challenges c join public.qm_hunts h on h.id=c.hunt_id
    where c.id=p_challenge and h.class_id is not null
      and (public.qm_certificate_is_educator(h.class_id) or public.qm_admin_aktif())
  )
$$;
revoke all on function public.qm_transcript_can_tag(uuid) from public, anon, authenticated;
grant execute on function public.qm_transcript_can_tag(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['qm_skill_frameworks','qm_skill_levels','qm_class_transcript_settings',
    'qm_challenge_skill_tags','qm_challenge_skill_levels','qm_transcripts','qm_course_catalog'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    if t <> 'qm_transcripts' then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    end if;
  end loop;
  foreach t in array array['qm_skill_frameworks','qm_skill_levels','qm_course_catalog'] loop
    execute format('drop policy if exists transcript_read on public.%I', t);
    execute format('create policy transcript_read on public.%I for select to authenticated using (public.qm_transcript_pengguna_aktif() and %s)', t,
      case when t='qm_course_catalog' then 'is_active' else 'true' end);
    execute format('drop policy if exists transcript_admin on public.%I', t);
    execute format('create policy transcript_admin on public.%I for all to authenticated using (public.qm_admin_aktif()) with check (public.qm_admin_aktif())', t);
  end loop;
  foreach t in array array['qm_challenge_skill_tags','qm_challenge_skill_levels'] loop
    execute format('drop policy if exists transcript_educator on public.%I', t);
    execute format('create policy transcript_educator on public.%I for all to authenticated using (public.qm_transcript_can_tag(challenge_id)) with check (public.qm_transcript_can_tag(challenge_id))', t);
  end loop;
end $$;

drop policy if exists transcript_educator on public.qm_class_transcript_settings;
create policy transcript_educator on public.qm_class_transcript_settings for all to authenticated
using (public.qm_transcript_pengguna_aktif() and (public.qm_certificate_is_educator(class_id) or public.qm_admin_aktif()))
with check (public.qm_transcript_pengguna_aktif() and (public.qm_certificate_is_educator(class_id) or public.qm_admin_aktif()));
-- Token urus peribadi hanya dibaca oleh pelayan untuk penghantaran e-mel.
revoke select (manage_token) on public.qm_transcripts from public, anon, authenticated;
grant select (id, class_id, participant_id, certificate_id, data, lang, pdf_path, public_token,
  public_revoked_at, generated_at, generated_by, updated_at) on public.qm_transcripts to authenticated;

drop policy if exists transcript_read on public.qm_transcripts;
create policy transcript_read on public.qm_transcripts for select to authenticated
using (public.qm_transcript_pengguna_aktif()
  and (participant_id=auth.uid() or public.qm_certificate_is_educator(class_id) or public.qm_admin_aktif()));

alter table public.qm_certificate_email_queue
  add column if not exists transcript_id uuid references public.qm_transcripts(id) on delete set null,
  add column if not exists include_transcript boolean not null default false,
  add column if not exists delivery_mode text check (delivery_mode in ('with_certificate','separate','certificate_only'));
alter table public.qm_certificate_email_queue drop constraint if exists qm_cert_email_queue_kind_chk;
alter table public.qm_certificate_email_queue add constraint qm_cert_email_queue_kind_chk check (
  kind in ('certificate', 'name_updated', 'name_request', 'research_followup', 'transcript')
  and (name_link_purpose is null or name_link_purpose in ('after_issue', 'before_issue'))
  and (name_link_days is null or name_link_days between 1 and 90)
  and (
    certificate_id is not null
    or (kind = 'name_request' and participant_id is not null)
    or (kind = 'research_followup' and participant_id is not null and followup_id is not null)
    or (kind = 'transcript' and transcript_id is not null and participant_id is not null)
  )
  and (kind <> 'transcript' or (transcript_id is not null and participant_id is not null))
);
create unique index if not exists qm_cert_email_queue_transcript_active
  on public.qm_certificate_email_queue (transcript_id)
  where transcript_id is not null and status in ('queued','sending','retrying');

-- Kosongkan baris transkrip sebelum FK mengosongkan ID supaya CHECK kekal sah.
create or replace function public.qm_transcript_clear_queue()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.qm_certificate_email_queue where transcript_id=old.id and kind='transcript';
  return old;
end $$;
revoke all on function public.qm_transcript_clear_queue() from public, anon, authenticated;
drop trigger if exists qm_transcript_clear_queue on public.qm_transcripts;
create trigger qm_transcript_clear_queue before delete on public.qm_transcripts
for each row execute function public.qm_transcript_clear_queue();

create or replace view public.qm_transcript_delivery_log with (security_invoker = true) as
select q.class_id, q.created_at, q.sent_at, coalesce(q.participant_id,t.participant_id) as participant_id,
       coalesce(q.delivery_mode, 'certificate_only') as delivery_mode, q.status
from public.qm_certificate_email_queue q left join public.qm_transcripts t on t.id=q.transcript_id
where q.kind='transcript' or q.include_transcript or q.delivery_mode is not null;
revoke all on public.qm_transcript_delivery_log from public, anon, authenticated;
grant select on public.qm_transcript_delivery_log to service_role;

create or replace function public.qm_verify_transcript(p_token text)
returns table (participant_name text, course_name text, course_date text, achieved_skills jsonb, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.data->>'participantName', t.data->>'courseName', t.data->>'courseDate',
    coalesce((select jsonb_agg(jsonb_build_object('label',s->>'label','level',s->>'levelName'))
      from jsonb_array_elements(coalesce(t.data->'skills','[]'::jsonb)) s where s->'achieved'='true'::jsonb),'[]'::jsonb),
    'valid'::text
  from public.qm_transcripts t where t.public_token=p_token and t.public_revoked_at is null
$$;

create or replace function public.qm_transcript_revoke_by_manage_token(p_token text)
returns boolean language sql security definer set search_path = public, pg_temp as $$
  with changed as (
    update public.qm_transcripts t set public_revoked_at=coalesce(t.public_revoked_at,now()), updated_at=now()
    where t.manage_token=p_token returning 1
  ) select exists (select 1 from changed)
$$;

create or replace function public.qm_transcript_revoke_link(p_id uuid)
returns boolean language sql security definer set search_path = public, pg_temp as $$
  with changed as (
    update public.qm_transcripts t set public_revoked_at=coalesce(t.public_revoked_at,now()), updated_at=now()
    where t.id=p_id and public.qm_transcript_pengguna_aktif()
      and (t.participant_id=auth.uid() or public.qm_certificate_is_educator(t.class_id) or public.qm_admin_aktif())
    returning 1
  ) select exists (select 1 from changed)
$$;

create or replace function public.qm_transcript_reissue_link(p_id uuid)
returns text language sql security definer set search_path = public, pg_temp as $$
  update public.qm_transcripts t set public_revoked_at=null,
    public_token=replace(gen_random_uuid()::text,'-',''), updated_at=now()
  where t.id=p_id and public.qm_transcript_pengguna_aktif()
    and (t.participant_id=auth.uid() or public.qm_certificate_is_educator(t.class_id) or public.qm_admin_aktif())
  returning t.public_token
$$;
revoke all on function public.qm_verify_transcript(text), public.qm_transcript_revoke_by_manage_token(text),
  public.qm_transcript_revoke_link(uuid), public.qm_transcript_reissue_link(uuid) from public, anon, authenticated;
grant execute on function public.qm_verify_transcript(text) to anon, authenticated;
grant execute on function public.qm_transcript_revoke_by_manage_token(text) to anon, authenticated;
grant execute on function public.qm_transcript_revoke_link(uuid), public.qm_transcript_reissue_link(uuid) to authenticated;

create or replace function public.qm_transcript_set_tags(p_class uuid, p_actor uuid, p_tags jsonb)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_framework uuid;
  v_tag record;
begin
  -- Kunci kelas menyeragamkan dua penulisan tag dalam kelas yang sama.
  perform 1 from public.qm_classes c where c.id=p_class for update;
  select coalesce(s.framework_id, f.id) into v_framework
    from public.qm_skill_frameworks f
    left join public.qm_class_transcript_settings s on s.class_id=p_class
    where f.is_default;
  if v_framework is null or jsonb_array_length(p_tags) not between 1 and 100 then
    raise exception 'Invalid skill tag batch' using errcode='23514';
  end if;
  for v_tag in select * from jsonb_to_recordset(p_tags) as r(challenge_id uuid, level_nos smallint[], skill_label text)
  loop
    if not exists (select 1 from public.qm_challenges c join public.qm_hunts h on h.id=c.hunt_id
                   where c.id=v_tag.challenge_id and h.class_id=p_class)
       or coalesce(cardinality(v_tag.level_nos),0)=0
       or exists (select 1 from unnest(v_tag.level_nos) n(level_no)
                   where not exists (select 1 from public.qm_skill_levels l where l.framework_id=v_framework and l.level_no=n.level_no)) then
      raise exception 'Invalid challenge or level' using errcode='23514';
    end if;
    insert into public.qm_challenge_skill_tags(challenge_id,skill_label,updated_by,updated_at)
      values(v_tag.challenge_id,v_tag.skill_label,p_actor,now())
      on conflict(challenge_id) do update
      set skill_label=excluded.skill_label,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
    delete from public.qm_challenge_skill_levels l where l.challenge_id=v_tag.challenge_id;
    insert into public.qm_challenge_skill_levels(challenge_id,level_id)
      select v_tag.challenge_id,l.id from public.qm_skill_levels l
      where l.framework_id=v_framework and l.level_no=any(v_tag.level_nos);
  end loop;
end $$;
revoke all on function public.qm_transcript_set_tags(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.qm_transcript_set_tags(uuid,uuid,jsonb) to service_role;

create or replace function public.qm_transcript_save_framework(p_framework jsonb,p_levels jsonb)
returns uuid language plpgsql set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_framework public.qm_skill_frameworks;
begin
  if not public.qm_admin_aktif() then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('kuizen.qm_skill_frameworks.default'));
  v_framework := jsonb_populate_record(null::public.qm_skill_frameworks,p_framework);
  if v_framework.is_default and not v_framework.is_active then
    raise exception 'The default framework must be active' using errcode='23514';
  end if;
  if v_framework.is_default then
    update public.qm_skill_frameworks f set is_default=false,updated_at=now()
    where f.is_default and f.code<>v_framework.code;
  elsif exists(select 1 from public.qm_skill_frameworks f where f.is_default and f.code=v_framework.code) then
    raise exception 'Choose a different default framework first' using errcode='23514';
  end if;
  insert into public.qm_skill_frameworks(code,name_ms,name_en,reference_text,reference_required,is_default,is_active,created_by)
  values(v_framework.code,v_framework.name_ms,v_framework.name_en,v_framework.reference_text,v_framework.reference_required,
         v_framework.is_default,v_framework.is_active,auth.uid())
  on conflict(code) do update set name_ms=excluded.name_ms,name_en=excluded.name_en,reference_text=excluded.reference_text,
      reference_required=excluded.reference_required,is_default=excluded.is_default,is_active=excluded.is_active,updated_at=now()
  returning id into v_id;
  insert into public.qm_skill_levels(framework_id,level_no,name_ms,name_en,description_ms,description_en)
  select v_id,l.level_no,l.name_ms,l.name_en,l.description_ms,l.description_en
  from jsonb_to_recordset(p_levels) l(level_no smallint,name_ms text,name_en text,description_ms text,description_en text)
  on conflict(framework_id,level_no) do update set name_ms=excluded.name_ms,name_en=excluded.name_en,
    description_ms=excluded.description_ms,description_en=excluded.description_en;
  if not exists(select 1 from public.qm_skill_levels l where l.framework_id=v_id) then
    raise exception 'Provide at least one level' using errcode='23514';
  end if;
  return v_id;
end $$;
revoke all on function public.qm_transcript_save_framework(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.qm_transcript_save_framework(jsonb,jsonb) to authenticated;


notify pgrst, 'reload schema';
