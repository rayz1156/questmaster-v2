-- KZ-LTI susulan D: pencapaian kuiz yang sudah luput tempoh sah diganti oleh percubaan sah
-- terbaharu walaupun markahnya sama atau lebih rendah. Semantik portfolio (P1) tidak berubah.
create or replace function public.qm_lti_simpan_sumber(
  p_user uuid, p_topic text, p_markah int, p_kelas uuid, p_aktiviti uuid, p_jenis text, p_tarikh timestamptz
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_hari int;
  v_had timestamptz;
begin
  -- Siri kemas kini untuk peserta dan topik yang sama, termasuk rekod pertama.
  insert into public.topic_achievements as a (
    kuizen_user_id, topic_code, markah_terbaik, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis, dicapai_pada
  ) values (p_user, p_topic, p_markah, p_kelas, p_aktiviti, p_jenis, p_tarikh)
  on conflict (kuizen_user_id, topic_code) do update set dikemas_pada = a.dikemas_pada;

  -- Sumber bertarikh pada atau sebelum v_had sudah luput. null: kod ini tiada tempoh sah.
  select tempoh_sah_hari into v_hari from public.topic_code_settings where topic_code = p_topic;
  v_had := now() - make_interval(days => v_hari);

  insert into public.topic_achievement_sources as s (
    kuizen_user_id, topic_code, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis, markah, dicapai_pada
  ) values (p_user, p_topic, p_kelas, p_aktiviti, p_jenis, p_markah, p_tarikh)
  on conflict (kuizen_user_id, topic_code, sumber_kelas_id, sumber_aktiviti_id, sumber_jenis)
  do update set markah = excluded.markah, dicapai_pada = excluded.dicapai_pada
  where case when excluded.sumber_jenis = 'portfolio'
    then excluded.dicapai_pada >= s.dicapai_pada
    -- Kuiz: yang masih sah ikut markah terbaik; yang luput diganti percubaan sah terbaharu.
    -- Rekod luput tidak boleh menimpa yang masih sah.
    else case
      when coalesce(s.dicapai_pada <= v_had, false)
        then excluded.markah > s.markah
          or (excluded.dicapai_pada > v_had and excluded.dicapai_pada > s.dicapai_pada)
      else excluded.markah > s.markah and not coalesce(excluded.dicapai_pada <= v_had, false)
    end
  end;

  with terbaik as (
    select s.markah, s.sumber_kelas_id, s.sumber_aktiviti_id, s.sumber_jenis, s.dicapai_pada
    from public.topic_achievement_sources s
    join public.topic_achievements a using (kuizen_user_id, topic_code)
    where s.kuizen_user_id = p_user and s.topic_code = p_topic
    -- Sumber kuiz yang luput hanya dipilih jika tiada sumber lain. Portfolio kekal seperti P1.
    order by coalesce(s.sumber_jenis is distinct from 'portfolio' and s.dicapai_pada <= v_had, false),
      s.markah desc, (s.sumber_jenis = 'quiz') desc nulls last,
      (s.sumber_kelas_id is not distinct from a.sumber_kelas_id
       and s.sumber_aktiviti_id is not distinct from a.sumber_aktiviti_id
       and s.sumber_jenis is not distinct from a.sumber_jenis) desc,
      s.dicapai_pada, s.sumber_kelas_id, s.sumber_aktiviti_id, s.sumber_jenis
    limit 1
  )
  update public.topic_achievements a
  set markah_terbaik = t.markah, sumber_kelas_id = t.sumber_kelas_id,
    sumber_aktiviti_id = t.sumber_aktiviti_id, sumber_jenis = t.sumber_jenis,
    dicapai_pada = t.dicapai_pada, dikemas_pada = now()
  from terbaik t
  where a.kuizen_user_id = p_user and a.topic_code = p_topic
    and (a.markah_terbaik, a.sumber_kelas_id, a.sumber_aktiviti_id, a.sumber_jenis, a.dicapai_pada)
      is distinct from (t.markah, t.sumber_kelas_id, t.sumber_aktiviti_id, t.sumber_jenis, t.dicapai_pada);
end;
$$;
revoke all on function public.qm_lti_simpan_sumber(uuid, text, int, uuid, uuid, text, timestamptz)
  from public, anon, authenticated, service_role;


notify pgrst, 'reload schema';
