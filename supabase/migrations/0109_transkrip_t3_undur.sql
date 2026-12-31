-- Undur 0109. Pulihkan kod lama DAHULU: kod baharu membaca lajur tetapan ini.
drop trigger if exists qm_transcript_t3_enqueue on public.qm_solo_runs;
drop function if exists public.qm_transcript_t3_enqueue();
drop table if exists public.qm_transcript_t3_jobs;
alter table public.qm_class_transcript_settings drop column if exists transcript_after_followup;
drop function if exists public.qm_verify_transcript(text);
create function public.qm_verify_transcript(p_token text)
returns table (participant_name text, course_name text, course_date text, achieved_skills jsonb, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.data->>'participantName', t.data->>'courseName', t.data->>'courseDate',
    coalesce((select jsonb_agg(jsonb_build_object('label',s->>'label','level',s->>'levelName'))
      from jsonb_array_elements(coalesce(t.data->'skills','[]'::jsonb)) s where s->'achieved'='true'::jsonb),'[]'::jsonb),
    'valid'::text
  from public.qm_transcripts t where t.public_token=p_token and t.public_revoked_at is null
$$;
revoke all on function public.qm_verify_transcript(text) from public, anon, authenticated;
grant execute on function public.qm_verify_transcript(text) to anon, authenticated;
notify pgrst, 'reload schema';
