-- KZ-TRK-T3: transkrip pencapaian selepas T3.
-- 1. Tetapan kelas transcript_after_followup, lalai false.
-- 2. Baris gilir kerja: satu baris bagi setiap peserta setiap kelas (kunci
--    utama), diisi oleh pencetus apabila larian T3 menjadi 'finished'.
-- 3. Pengesahan awam bagi transkrip versi 2 tidak memulangkan kemahiran.
-- Idempoten. Tiada kerja dicipta untuk larian yang sudah tamat sebelum ini.

alter table public.qm_class_transcript_settings
  add column if not exists transcript_after_followup boolean not null default false;

create table if not exists public.qm_transcript_t3_jobs (
  class_id        uuid not null references public.qm_classes(id) on delete cascade,
  user_id         uuid not null references public.qm_profiles(id) on delete cascade,
  run_id          uuid not null references public.qm_solo_runs(id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending','queued','skipped','failed')),
  reason          text,
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index if not exists qm_transcript_t3_jobs_pending
  on public.qm_transcript_t3_jobs (next_attempt_at) where status = 'pending';
alter table public.qm_transcript_t3_jobs enable row level security;
revoke all on public.qm_transcript_t3_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.qm_transcript_t3_jobs to service_role;

-- Ralat di sini TIDAK boleh menghalang T3 daripada direkodkan.
create or replace function public.qm_transcript_t3_enqueue()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.qm_transcript_t3_jobs (class_id, user_id, run_id)
  select q.class_id, new.user_id, new.id
    from public.qm_live_quizzes q
    join public.qm_class_transcript_settings s on s.class_id = q.class_id
   where q.id = new.quiz_id and s.transcript_after_followup
  on conflict (class_id, user_id) do nothing;
  return null;
exception when others then
  raise warning 'KZ-TRK-T3 enqueue: %', sqlerrm;
  return null;
end $$;
revoke all on function public.qm_transcript_t3_enqueue() from public, anon, authenticated;
drop trigger if exists qm_transcript_t3_enqueue on public.qm_solo_runs;
create trigger qm_transcript_t3_enqueue after update of status on public.qm_solo_runs
for each row when (new.status = 'finished' and old.status is distinct from new.status
  and new.test_mode and new.measure_point = 'T3' and new.user_id is not null)
execute function public.qm_transcript_t3_enqueue();

-- Lajur version ditambah, jadi fungsi mesti dicipta semula dengan geran asal.
drop function if exists public.qm_verify_transcript(text);
create function public.qm_verify_transcript(p_token text)
returns table (participant_name text, course_name text, course_date text, achieved_skills jsonb, status text, version int)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.data->>'participantName', t.data->>'courseName',
    case when t.data->'version' = '2'::jsonb
      then coalesce(nullif(t.data->>'courseDate',''), 'Dikeluarkan pada ' || (t.data->>'issuedText'))
      else t.data->>'courseDate' end,
    case when t.data->'version' = '2'::jsonb then '[]'::jsonb else
      coalesce((select jsonb_agg(jsonb_build_object('label',s->>'label','level',s->>'levelName'))
        from jsonb_array_elements(coalesce(t.data->'skills','[]'::jsonb)) s where s->'achieved'='true'::jsonb),'[]'::jsonb)
    end,
    'valid'::text,
    case when t.data->'version' = '2'::jsonb then 2 else 1 end
  from public.qm_transcripts t where t.public_token=p_token and t.public_revoked_at is null
$$;
revoke all on function public.qm_verify_transcript(text) from public, anon, authenticated;
grant execute on function public.qm_verify_transcript(text) to anon, authenticated;

notify pgrst, 'reload schema';
