begin;
set local session_replication_role = replica;
insert into auth.users (id,email,aud,role)
select ('00000000-0000-0000-0000-00000009100'||n)::uuid, 'trk-'||n||'@ujian.invalid','authenticated','authenticated'
from generate_series(1,5) n;
set local session_replication_role = origin;
insert into public.qm_profiles(id,role,display_name,plan,approved,suspended)
select ('00000000-0000-0000-0000-00000009100'||n)::uuid,
  case when n in (1,2) then 'participant' when n=5 then 'admin' else 'educator' end,
  'Ujian '||n, 'pro',true,false from generate_series(1,5) n;
insert into public.qm_classes(id,owner_id,name) values
('00000000-0000-0000-0000-000000091101','00000000-0000-0000-0000-000000091003','Kelas Ujian 1'),
('00000000-0000-0000-0000-000000091102','00000000-0000-0000-0000-000000091004','Kelas Ujian 2');
insert into public.qm_class_members(class_id,user_id) values
('00000000-0000-0000-0000-000000091101','00000000-0000-0000-0000-000000091001'),
('00000000-0000-0000-0000-000000091101','00000000-0000-0000-0000-000000091002');
insert into public.qm_transcripts(id,class_id,participant_id,pdf_path,public_token,manage_token,data)
select ('00000000-0000-0000-0000-00000009120'||n)::uuid,
 '00000000-0000-0000-0000-000000091101',
 ('00000000-0000-0000-0000-00000009100'||n)::uuid,
 '00000000-0000-0000-0000-000000091101/transkrip/00000000-0000-0000-0000-00000009120'||n||'.pdf',
 lpad(n::text,32,'0'),lpad((n+2)::text,32,'0'),
 '{"participantName":"Peserta Ujian","courseName":"Kursus Ujian","courseDate":"2026-12-08",
   "email":"secret@ujian.invalid","phone":"123456789","score":97,
   "skills":[{"label":"Sah","levelName":"Pengguna","achieved":true,"pct":97},
             {"label":"Rendah","levelName":"Pengguna","achieved":false}]}'::jsonb
from generate_series(1,2) n;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000091001"}',true);
do $$
begin
  if (select count(*) from public.qm_transcripts where class_id='00000000-0000-0000-0000-000000091101') <> 1
     or exists(select 1 from public.qm_transcripts where id='00000000-0000-0000-0000-000000091202') then
    raise exception 'RLS peserta gagal';
  end if;
  if public.qm_transcript_revoke_link('00000000-0000-0000-0000-000000091202')
     or public.qm_transcript_reissue_link('00000000-0000-0000-0000-000000091202') is not null then
    raise exception 'Tindakan silang peserta dibenarkan';
  end if;
  begin
    insert into public.qm_course_catalog(name,framework_id,target_level_no,registration_url)
    select 'Ujian',id,1,'https://ujian.invalid' from public.qm_skill_frameworks where is_default;
    raise exception 'Peserta boleh menulis katalog';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000091004"}',true);
do $$
begin
  if exists(select 1 from public.qm_transcripts where class_id='00000000-0000-0000-0000-000000091101') then
    raise exception 'Pendidik kelas lain boleh membaca transkrip';
  end if;
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000091005"}',true);
insert into public.qm_course_catalog(name,framework_id,target_level_no,registration_url)
select 'Kursus Admin Ujian',id,1,'https://ujian.invalid' from public.qm_skill_frameworks where is_default;

set local role anon;
do $$
declare v jsonb;
begin
  select to_jsonb(q) into v from public.qm_verify_transcript(lpad('1',32,'0')) q;
  if v is distinct from '{"participant_name":"Peserta Ujian","course_name":"Kursus Ujian","course_date":"2026-12-08","achieved_skills":[{"label":"Sah","level":"Pengguna"}],"status":"valid"}'::jsonb then
    raise exception 'Medan awam tidak sepadan: %',v;
  end if;
  if not public.qm_transcript_revoke_by_manage_token(lpad('3',32,'0'))
    or exists(select 1 from public.qm_verify_transcript(lpad('1',32,'0'))) then
    raise exception 'Pautan awam gagal ditarik balik';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000091001"}',true);
do $$
declare v text;
begin
  v := public.qm_transcript_reissue_link('00000000-0000-0000-0000-000000091201');
  if v is null or v=lpad('1',32,'0') or not exists(select 1 from public.qm_verify_transcript(v)) then
    raise exception 'Pautan baharu gagal';
  end if;
end $$;
reset role;

-- Uji keadaan CHECK bagi baris lama tanpa bergantung pada fixture sijil/kajian.
create temp table trk_queue_check (like public.qm_certificate_email_queue including constraints including defaults);
insert into trk_queue_check(kind,class_id,idempotency_key,certificate_id,participant_id,followup_id,transcript_id)
select k,'00000000-0000-0000-0000-000000091101',k,
  case when k in ('certificate','name_updated') then gen_random_uuid() end,
  gen_random_uuid(),case when k='research_followup' then gen_random_uuid() end,
  case when k='transcript' then gen_random_uuid() end
from unnest(array['certificate','name_updated','name_request','research_followup','transcript']) k;
insert into public.qm_certificate_email_queue(kind,class_id,idempotency_key,participant_id,transcript_id)
values ('transcript','00000000-0000-0000-0000-000000091101','trk-fixture',
 '00000000-0000-0000-0000-000000091001','00000000-0000-0000-0000-000000091201');
delete from public.qm_transcripts where id='00000000-0000-0000-0000-000000091201';
do $$
begin
  if exists(select 1 from public.qm_certificate_email_queue where idempotency_key='trk-fixture') then
    raise exception 'Baris gilir transkrip tidak dibersihkan';
  end if;
end $$;
rollback;

