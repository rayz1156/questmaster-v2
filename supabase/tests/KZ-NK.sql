-- KZ-NK.sql: token nama untuk peserta kuiz terbuka (migrasi 0108).
-- Jalankan dengan 0108 DI DALAM transaksi:
--   { echo 'begin;'; cat 0108_token_nama_peserta_kuiz.sql; sed '1,/^begin;$/d' KZ-NK.sql; } | psql -v ON_ERROR_STOP=1
-- Berakhir dengan rollback. "KZ-NK: SEMUA UJIAN LULUS" bermakna semua lulus.
begin;

do $u$
declare
  v_owner uuid := gen_random_uuid();
  v_kelas uuid := gen_random_uuid();
  v_kuiz uuid := gen_random_uuid();
  v_tpl uuid := gen_random_uuid();
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_ca uuid := gen_random_uuid();
  v_cb uuid := gen_random_uuid();
  r record;
begin
  insert into auth.users (id, email, aud, role) values (v_owner, 'kznk@example.invalid', 'authenticated', 'authenticated');
  insert into public.qm_profiles (id, role, display_name) values (v_owner, 'educator', 'Pensyarah NK')
    on conflict (id) do update set role = 'educator', display_name = 'Pensyarah NK';
  insert into public.qm_classes (id, owner_id, name) values (v_kelas, v_owner, 'Kelas KZ-NK');
  insert into public.qm_live_quizzes (id, owner_id, title) values (v_kuiz, v_owner, 'Kuiz KZ-NK');
  insert into public.qm_quiz_participants (id, quiz_id, full_name, email, mode) values
    (v_a, v_kuiz, 'Ali', 'ali@example.invalid', 'live'), (v_b, v_kuiz, 'Abu', 'abu@example.invalid', 'live');
  insert into public.qm_certificate_templates (id, class_id, title, criteria, created_by)
    values (v_tpl, v_kelas, 'Templat NK', '{"type":"all_members"}'::jsonb, v_owner);
  insert into public.qm_certificates (id, template_id, class_id, quiz_participant_id, name_snapshot, program_snapshot, code, issued_by) values
    (v_ca, v_tpl, v_kelas, v_a, 'Ali', 'NK', 'KZNKAAAAAA', v_owner), (v_cb, v_tpl, v_kelas, v_b, 'Abu', 'NK', 'KZNKBBBBBB', v_owner);
  insert into public.qm_name_update_tokens (token_hash, quiz_participant_id, class_id, certificate_id, purpose, created_by)
    values (repeat('1', 64), v_a, v_kelas, v_ca, 'after_issue', v_owner);

  -- 1: satu token aktif, satu penerima, after_issue sahaja.
  begin
    insert into public.qm_name_update_tokens (token_hash, quiz_participant_id, class_id, purpose) values (repeat('2', 64), v_a, v_kelas, 'after_issue');
    raise exception 'UJIAN 1 GAGAL: token pending kedua';
  exception when unique_violation then null; end;
  begin
    insert into public.qm_name_update_tokens (token_hash, class_id, purpose) values (repeat('3', 64), v_kelas, 'after_issue');
    raise exception 'UJIAN 1 GAGAL: tiada penerima';
  exception when check_violation then null; end;
  begin
    insert into public.qm_name_update_tokens (token_hash, quiz_participant_id, class_id, purpose) values (repeat('4', 64), v_b, v_kelas, 'before_issue');
    raise exception 'UJIAN 1 GAGAL: before_issue untuk peserta kuiz';
  exception when check_violation then null; end;

  -- 2: hanya sijil dan rekod peserta itu berubah; kod kekal.
  select * into r from public.qm_confirm_name_token(repeat('1', 64), '  ALI  BIN ABU BAKAR ', 'ip');
  if r.participant_id is not null or r.old_name <> 'Ali' or r.new_name <> 'ALI BIN ABU BAKAR'
     or r.certificate_ids <> array[v_ca] then raise exception 'UJIAN 2 GAGAL: hasil %', r; end if;
  if (select name_snapshot || '|' || code from public.qm_certificates where id = v_ca) <> 'ALI BIN ABU BAKAR|KZNKAAAAAA'
     or (select full_name from public.qm_quiz_participants where id = v_a) <> 'ALI BIN ABU BAKAR' then
    raise exception 'UJIAN 2 GAGAL: nama tidak dikemas kini'; end if;
  if (select name_snapshot from public.qm_certificates where id = v_cb) <> 'Abu'
     or (select full_name from public.qm_quiz_participants where id = v_b) <> 'Abu' then
    raise exception 'UJIAN 2 GAGAL: peserta lain terjejas'; end if;
  if (select count(*) from public.qm_certificate_name_log where token_id = r.token_id and user_id is null and scope = 'certificate') <> 1 then
    raise exception 'UJIAN 2 GAGAL: log'; end if;

  -- 3: sekali guna.
  begin
    perform * from public.qm_confirm_name_token(repeat('1', 64), 'Nama Lain Sekali', null);
    raise exception 'UJIAN 3 GAGAL';
  exception when others then if sqlerrm <> 'TOKEN_USED' then raise; end if; end;

  -- 4: sijil dibatalkan, token tidak boleh digunakan.
  insert into public.qm_name_update_tokens (token_hash, quiz_participant_id, class_id, certificate_id, purpose) values (repeat('5', 64), v_b, v_kelas, v_cb, 'after_issue');
  update public.qm_certificates set revoked_at = now() where id = v_cb;
  begin
    perform * from public.qm_confirm_name_token(repeat('5', 64), 'Abu bin Bakar', null);
    raise exception 'UJIAN 4 GAGAL';
  exception when others then if sqlerrm <> 'TOKEN_REVOKED' then raise; end if; end;

  -- 5: baris gilir name_updated tanpa participant_id diterima.
  insert into public.qm_certificate_email_queue (certificate_id, class_id, kind, idempotency_key) values (v_ca, v_kelas, 'name_updated', 'kznk:5');

  -- 6: pendidik kelas tidak nampak token dan log peserta kuiz secara terus.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  set local role authenticated;
  if exists (select id from public.qm_name_update_tokens where class_id = v_kelas)
     or exists (select 1 from public.qm_certificate_name_log where class_id = v_kelas) then
    raise exception 'UJIAN 6 GAGAL: data peserta kuiz boleh dibaca terus'; end if;
  reset role;
  if has_function_privilege('anon', 'public.qm_confirm_name_token(text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.qm_confirm_name_token(text,text,text)', 'execute') then
    raise exception 'UJIAN 6 GAGAL: geran'; end if;
  raise notice 'KZ-NK: SEMUA UJIAN LULUS';
end;
$u$;

rollback;
