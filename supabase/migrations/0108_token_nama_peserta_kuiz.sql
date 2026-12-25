-- 0108: pautan kemas kini nama untuk peserta kuiz terbuka (tanpa akaun).
--
-- Sebelum ini qm_name_update_tokens.participant_id wajib merujuk profil, jadi
-- sijil peserta kuiz (0106, quiz_participant_id) dihantar dengan pautan kosong.
--
-- 1. Token boleh merujuk quiz_participant_id sebagai ganti participant_id.
--    Token jenis ini sentiasa after_issue.
-- 2. qm_confirm_name_token: cabang peserta kuiz mengemas kini full_name dan
--    name_snapshot sijil aktif peserta itu sahaja. Cabang ahli kelas tidak berubah
--    (salinan 0082).
-- 3. Token dan log peserta kuiz hanya dibaca melalui pelayan, selari dengan
--    polisi qm_quiz_certificates_server_only (0106).
--
-- Idempoten. Serasi dengan kod lama (kod lama sentiasa mengisi participant_id).

alter table public.qm_name_update_tokens
  alter column participant_id drop not null;
alter table public.qm_name_update_tokens
  add column if not exists quiz_participant_id uuid
    references public.qm_quiz_participants(id) on delete cascade;

alter table public.qm_name_update_tokens
  drop constraint if exists qm_name_update_tokens_satu_penerima_chk,
  add constraint qm_name_update_tokens_satu_penerima_chk check (
    num_nonnulls(participant_id, quiz_participant_id) = 1
    and (quiz_participant_id is null or purpose = 'after_issue')
  );

create unique index if not exists qm_name_update_tokens_satu_aktif_kuiz
  on public.qm_name_update_tokens (quiz_participant_id, class_id)
  where status = 'pending' and quiz_participant_id is not null;

drop policy if exists p_name_tokens_kuiz_server_only on public.qm_name_update_tokens;
create policy p_name_tokens_kuiz_server_only on public.qm_name_update_tokens
  as restrictive for all to anon, authenticated
  using (quiz_participant_id is null) with check (quiz_participant_id is null);

-- Log peserta kuiz tiada user_id (tiada profil).
drop policy if exists p_cert_name_log_kuiz_server_only on public.qm_certificate_name_log;
create policy p_cert_name_log_kuiz_server_only on public.qm_certificate_name_log
  as restrictive for all to anon, authenticated
  using (user_id is not null or public.qm_is_admin())
  with check (user_id is not null or public.qm_is_admin());

create or replace function public.qm_confirm_name_token(
  p_token_hash text,
  p_name       text,
  p_ip_hash    text default null
)
returns table (
  token_id        uuid,
  participant_id  uuid,
  class_id        uuid,
  purpose         text,
  template_id     uuid,
  created_by      uuid,
  old_name        text,
  new_name        text,
  certificate_ids uuid[]
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  t      public.qm_name_update_tokens%rowtype;
  v_name text;
  v_old  text;
  v_ids  uuid[];
begin
  select * into t from public.qm_name_update_tokens q
   where q.token_hash = p_token_hash
   for update;
  if not found then
    raise exception 'TOKEN_NOT_FOUND';
  end if;
  -- Nota: kemas kini sebelum raise akan dibatalkan, jadi status tamat tempoh
  -- dikira daripada expires_at (statusBerkesan) dan tidak ditulis di sini.
  if t.status = 'pending' and t.expires_at <= now() then
    raise exception 'TOKEN_EXPIRED';
  end if;
  if t.status <> 'pending' then
    raise exception 'TOKEN_%', upper(t.status);
  end if;

  if t.quiz_participant_id is not null then
    -- Peserta kuiz: mesti masih ada sijil aktif untuk ditukar namanya.
    if not exists (
      select 1 from public.qm_certificates c
       where c.class_id = t.class_id and c.quiz_participant_id = t.quiz_participant_id
         and c.revoked_at is null
    ) then
      raise exception 'TOKEN_REVOKED';
    end if;
  -- Akaun dipadam atau bukan lagi ahli kelas: token tidak boleh digunakan.
  elsif exists (
       select 1 from public.qm_profiles p
        where p.id = t.participant_id and coalesce(p.display_name, '') like '[Deleted]%'
     ) or not exists (
       select 1 from public.qm_class_members m
        where m.class_id = t.class_id and m.user_id = t.participant_id
     ) then
    raise exception 'TOKEN_REVOKED';
  end if;

  v_name := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if length(v_name) < 5 or length(v_name) > 120 then
    raise exception 'Name must be between 5 and 120 characters.';
  end if;

  if t.quiz_participant_id is not null then
    select coalesce(
             (select c.name_snapshot from public.qm_certificates c where c.id = t.certificate_id),
             qp.full_name)
      into v_old
      from public.qm_quiz_participants qp
     where qp.id = t.quiz_participant_id;

    update public.qm_quiz_participants qp
       set full_name = v_name
     where qp.id = t.quiz_participant_id;

    with u as (
      update public.qm_certificates c
         set name_snapshot = v_name
       where c.class_id = t.class_id
         and c.quiz_participant_id = t.quiz_participant_id
         and c.revoked_at is null
      returning c.id
    )
    select coalesce(array_agg(u.id), array[]::uuid[]) into v_ids from u;

    insert into public.qm_certificate_name_log
      (class_id, user_id, scope, old_name, new_name, changed_by, source, ip_hash, token_id)
    values
      (t.class_id, null, 'certificate', v_old, v_name, null, 'participant_link', p_ip_hash, t.id);
  else
    select coalesce(n.certificate_name, p.certificate_name, nullif(btrim(p.display_name), ''))
      into v_old
      from public.qm_profiles p
      left join public.qm_class_certificate_names n
             on n.class_id = t.class_id and n.user_id = p.id
     where p.id = t.participant_id;

    update public.qm_profiles p
       set display_name = v_name,
           certificate_name = v_name,
           certificate_name_confirmed_at = now(),
           certificate_name_source = 'participant_link'
     where p.id = t.participant_id;
    -- Nama kelas yang ditetapkan pendidik tidak lagi mengatasi pengesahan peserta.
    delete from public.qm_class_certificate_names n
     where n.class_id = t.class_id and n.user_id = t.participant_id;

    with u as (
      update public.qm_certificates c
         set name_snapshot = v_name
       where c.class_id = t.class_id
         and c.participant_id = t.participant_id
         and c.revoked_at is null
      returning c.id
    )
    select coalesce(array_agg(u.id), array[]::uuid[]) into v_ids from u;

    insert into public.qm_certificate_name_log
      (class_id, user_id, scope, old_name, new_name, changed_by, source, ip_hash, token_id)
    values
      (t.class_id, t.participant_id, 'profile', v_old, v_name, t.participant_id, 'participant_link', p_ip_hash, t.id);
  end if;

  update public.qm_name_update_tokens q
     set status = 'used', used_at = now(), old_name = v_old, new_name = v_name
   where q.id = t.id;

  token_id := t.id;
  participant_id := t.participant_id;
  class_id := t.class_id;
  purpose := t.purpose;
  template_id := t.template_id;
  created_by := t.created_by;
  old_name := v_old;
  new_name := v_name;
  certificate_ids := v_ids;
  return next;
end;
$fn$;
revoke all on function public.qm_confirm_name_token(text, text, text) from public, anon, authenticated;
grant execute on function public.qm_confirm_name_token(text, text, text) to service_role;

notify pgrst, 'reload schema';
