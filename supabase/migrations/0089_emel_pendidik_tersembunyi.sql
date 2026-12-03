-- 0089 KZ-057: emel pendidik hanya untuk pendidik kelas dan admin, bukan pelajar.
begin;
create or replace function public.qm_list_class_educators(p_class uuid)
 returns table(educator_id uuid, role text, invited_by uuid, invited_at timestamptz, accepted_at timestamptz, email text, display_name text)
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select ce.educator_id, ce.role, ce.invited_by, ce.invited_at, ce.accepted_at,
         case when public.qm_is_admin() or public.qm_is_class_educator(p_class) or public.qm_is_class_owner(p_class)
              then u.email::text else null end,
         p.display_name
  from public.qm_class_educators ce
  left join public.qm_profiles p on p.id = ce.educator_id
  left join auth.users u on u.id = ce.educator_id
  where ce.class_id = p_class
    and ce.accepted_at is not null
    and (
      public.qm_is_admin()
      or public.qm_is_class_educator(p_class)
      or public.qm_is_class_member(p_class)
    );
$function$;
revoke execute on function public.qm_list_class_educators(uuid) from anon;
commit;
