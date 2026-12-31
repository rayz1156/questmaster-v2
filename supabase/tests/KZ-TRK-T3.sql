-- KZ-TRK-T3: jalankan selepas migrasi 0109. Semua data rekaan digulung balik.
\set ON_ERROR_STOP on
begin;
do $$
declare v_owner uuid; v_user uuid := gen_random_uuid(); v_class uuid := gen_random_uuid(); v_mati uuid := gen_random_uuid();
  v_quiz uuid := gen_random_uuid(); v_quiz2 uuid := gen_random_uuid();
  v_quiz3 uuid := gen_random_uuid(); v_quiz4 uuid := gen_random_uuid(); v_trk uuid := gen_random_uuid(); v_run uuid; r record; i int;
begin
  -- Profil peserta dan pemilik rekaan tanpa pencetus pendaftaran.
  set local session_replication_role = replica;
  v_owner := gen_random_uuid();
  insert into auth.users(id,email) values (v_owner,v_owner||'@contoh.invalid'),(v_user,v_user||'@contoh.invalid');
  insert into public.qm_profiles(id,display_name) values (v_owner,'Pengajar Contoh'),(v_user,'Peserta Contoh');
  insert into public.qm_classes(id,owner_id,name) values (v_class,v_owner,'Kelas Contoh'),(v_mati,v_owner,'Kelas Mati');
  insert into public.qm_live_quizzes(id,owner_id,class_id,title) values (v_quiz,v_owner,v_class,'K1'),(v_quiz2,v_owner,v_mati,'K2'),
    (v_quiz3,v_owner,v_class,'K3'),(v_quiz4,v_owner,v_class,'K4');
  insert into public.qm_class_transcript_settings(class_id,framework_id,transcript_after_followup)
    select c.id, f.id, c.hidup from (values (v_class,true),(v_mati,false)) c(id,hidup)
    cross join (select id from public.qm_skill_frameworks where is_default) f;
  set local session_replication_role = origin;

  -- T2 tidak mencetuskan; T3 dua kuiz dalam kelas sama hanya menghasilkan satu kerja; tetapan mati tiada kerja.
  for r in select * from (values (v_quiz,'T2'),(v_quiz,'T3'),(v_quiz3,'T3'),(v_quiz2,'T3')) x(quiz,titik) loop
    insert into public.qm_solo_runs(quiz_id,user_id,nickname,token_hash,question_ids,test_mode,measure_point)
      values (r.quiz,v_user,'contoh',gen_random_uuid()::text,array[gen_random_uuid()],true,r.titik) returning id into v_run;
    update public.qm_solo_runs set status='finished', finished_at=now() where id=v_run;
    select count(*) into i from public.qm_transcript_t3_jobs where user_id=v_user;
    if i <> (case when r.titik='T2' then 0 else 1 end) then raise exception 'FAIL pencetus % dapat %', r.titik, i; end if;
  end loop;
  raise notice 'PASS pencetus T3, satu kerja, tetapan mati';

  -- Ralat dalam pencetus tidak menghalang T3 daripada direkodkan.
  alter table public.qm_transcript_t3_jobs rename to qm_transcript_t3_jobs_ujian;
  insert into public.qm_solo_runs(quiz_id,user_id,nickname,token_hash,question_ids,test_mode,measure_point)
    values (v_quiz4,v_user,'contoh',gen_random_uuid()::text,array[gen_random_uuid()],true,'T3') returning id into v_run;
  update public.qm_solo_runs set status='finished' where id=v_run;
  if (select status from public.qm_solo_runs where id=v_run) <> 'finished' then raise exception 'FAIL T3 tidak direkodkan'; end if;
  alter table public.qm_transcript_t3_jobs_ujian rename to qm_transcript_t3_jobs;
  raise notice 'PASS T3 kekal direkodkan walaupun kerja transkrip gagal';

  if has_table_privilege('authenticated','public.qm_transcript_t3_jobs','select')
    or has_table_privilege('anon','public.qm_transcript_t3_jobs','select') then raise exception 'FAIL geran'; end if;
  insert into public.qm_transcripts(id,class_id,participant_id,data,pdf_path,public_token,lang)
    values (v_trk,v_class,v_user,'{"version":2,"participantName":"Peserta Contoh","courseName":"K","courseDate":"","issuedText":"1 Januari 2027","skills":[{"label":"x","levelName":"y","achieved":true}],"followup":{"correct":9}}',
      v_class||'/transkrip/'||v_trk||'.pdf',repeat('d',32),'ms');
  select * into r from public.qm_verify_transcript(repeat('d',32));
  if r.version <> 2 or r.achieved_skills <> '[]'::jsonb or r.course_date <> 'Dikeluarkan pada 1 Januari 2027' then
    raise exception 'FAIL pengesahan awam %', r; end if;
  raise notice 'PASS geran dan pengesahan awam versi 2';
end $$;
rollback;
