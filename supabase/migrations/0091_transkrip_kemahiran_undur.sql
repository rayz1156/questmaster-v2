drop function if exists public.qm_transcript_set_tags(uuid,uuid,jsonb);
drop function if exists public.qm_transcript_save_framework(jsonb,jsonb);
drop view if exists public.qm_transcript_delivery_log;
drop index if exists public.qm_cert_email_queue_transcript_active;
alter table public.qm_certificate_email_queue drop constraint if exists qm_cert_email_queue_kind_chk;
delete from public.qm_certificate_email_queue where kind='transcript';
alter table public.qm_certificate_email_queue
  drop column if exists transcript_id, drop column if exists include_transcript, drop column if exists delivery_mode;
alter table public.qm_certificate_email_queue add constraint qm_cert_email_queue_kind_chk check (
  kind in ('certificate', 'name_updated', 'name_request', 'research_followup')
  and (name_link_purpose is null or name_link_purpose in ('after_issue', 'before_issue'))
  and (name_link_days is null or name_link_days between 1 and 90)
  and (
    certificate_id is not null
    or (kind = 'name_request' and participant_id is not null)
    or (kind = 'research_followup' and participant_id is not null and followup_id is not null)
  )
);
drop function if exists public.qm_verify_transcript(text);
drop function if exists public.qm_transcript_revoke_by_manage_token(text);
drop function if exists public.qm_transcript_revoke_link(uuid);
drop function if exists public.qm_transcript_reissue_link(uuid);
-- DROP TABLE turut membuang geran SELECT per lajur pada qm_transcripts.
drop table if exists public.qm_transcripts;
drop table if exists public.qm_challenge_skill_levels;
drop table if exists public.qm_challenge_skill_tags;
drop table if exists public.qm_class_transcript_settings;
drop table if exists public.qm_course_catalog;
drop table if exists public.qm_skill_levels;
drop table if exists public.qm_skill_frameworks;
drop function if exists public.qm_transcript_can_tag(uuid);
drop function if exists public.qm_transcript_pengguna_aktif();
drop function if exists public.qm_transcript_check_sources();
drop function if exists public.qm_transcript_check_level();
drop function if exists public.qm_transcript_clear_queue();
notify pgrst, 'reload schema';
