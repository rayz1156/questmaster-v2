-- 0087 KZ-055: pendidik bersama kelas boleh melihat dan menilai hantaran individu
-- dalam aktiviti kelas mereka; search_path untuk fungsi SECURITY DEFINER lama.
-- Pencetus qm_guard_submission_review (0028) kekal mengawal lajur yang boleh diubah.
begin;

drop policy if exists qm_submissions_class_educator_select on public.qm_submissions;
create policy qm_submissions_class_educator_select on public.qm_submissions
  for select
  using (public.qm_is_hunt_class_educator(public.qm_challenge_hunt(challenge_id)));

drop policy if exists qm_submissions_class_educator_update on public.qm_submissions;
create policy qm_submissions_class_educator_update on public.qm_submissions
  for update
  using (public.qm_is_hunt_class_educator(public.qm_challenge_hunt(challenge_id)))
  with check (public.qm_is_hunt_class_educator(public.qm_challenge_hunt(challenge_id)));

alter function public.qm_is_class_member(uuid) set search_path = public, pg_temp;
alter function public.qm_is_class_ended(uuid) set search_path = public, pg_temp;
alter function public.qm_is_hunt_owner(uuid) set search_path = public, pg_temp;
alter function public.qm_accept_class_invite(text) set search_path = public, pg_temp;

commit;
