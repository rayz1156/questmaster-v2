-- KZ-LTI-G2: urus pautan pengguna, padanan menunggu, skor gagal dan PDPA.
-- Skop kelas (T12) diputuskan di pelayan (src/lib/lti/skopAkses.ts). Semua fungsi di sini
-- untuk service_role sahaja; tiada laluan terus daripada pelayar.

-- ── E2 R1: peristiwa yang gagal beratur direkod, bukan hilang ────────────────
create table public.lti_skor_tertunda (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_code text not null,
  grading_progress text not null check (grading_progress in ('FullyGraded', 'PendingManual')),
  sumber text not null check (sumber in ('kuiz', 'portfolio', 'lama')),
  cubaan int not null default 1,
  cuba_selepas timestamptz not null default (now() + interval '1 minute'),
  ralat_terakhir text,
  dicipta_pada timestamptz not null default clock_timestamp(),
  dikemas_pada timestamptz not null default clock_timestamp(),
  unique (user_id, topic_code)
);
alter table public.lti_skor_tertunda enable row level security;
revoke all on public.lti_skor_tertunda from public, anon, authenticated, service_role;
grant select on public.lti_skor_tertunda to service_role;

-- Markah tidak disimpan: cubaan semula membaca markah sah terkini (S3, T14).
create function public.qm_lti_tunda_skor(
  p_user uuid, p_topic text, p_progress text, p_sumber text, p_ralat text
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  -- Peserta tanpa pautan Moodle untuk kod ini tiada apa-apa untuk dihantar.
  if not exists (
    select 1 from public.lti_launch_users l
    join public.lti_resource_links s on s.id = l.resource_link_id
    where l.user_id = p_user and s.topic_code = p_topic
  ) then
    return;
  end if;
  insert into public.lti_skor_tertunda as t (user_id, topic_code, grading_progress, sumber, ralat_terakhir)
  values (p_user, p_topic, p_progress, p_sumber, p_ralat)
  on conflict (user_id, topic_code) do update set
    -- Markah penuh yang belum sampai tidak digantikan oleh "menunggu penilaian".
    grading_progress = case when excluded.grading_progress = 'FullyGraded' then 'FullyGraded' else t.grading_progress end,
    sumber = excluded.sumber, cubaan = 1, cuba_selepas = now() + interval '1 minute',
    ralat_terakhir = excluded.ralat_terakhir, dikemas_pada = clock_timestamp();
end;
$$;
revoke all on function public.qm_lti_tunda_skor(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.qm_lti_tunda_skor(uuid, text, text, text, text) to service_role;

-- ── E2 R2 + R1: fungsi beratur ───────────────────────────────────────────────
create or replace function public.qm_lti_beratur_skor(
  p_user uuid, p_topic text, p_score int, p_progress text, p_sumber text
)
returns int
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_pautan record;
  v_kerja public.lti_score_jobs;
  v_bil int := 0;
begin
  if p_progress is null or p_progress not in ('FullyGraded', 'PendingManual')
    or (p_progress = 'FullyGraded') <> (p_score is not null)
    or p_score not between 0 and 100 then
    raise invalid_parameter_value using message = 'Skor LTI tidak sah';
  end if;

  for v_pautan in
    select l.resource_link_id as id, l.lti_sub, coalesce(l.lineitem_url, s.lineitem_url) as lineitem
    from public.lti_launch_users l
    join public.lti_resource_links s on s.id = l.resource_link_id
    where l.user_id = p_user and s.topic_code = p_topic
      and coalesce(l.lineitem_url, s.lineitem_url) is not null
    order by l.resource_link_id
  loop
    -- Siri peristiwa serentak bagi peserta dan pautan yang sama.
    perform pg_advisory_xact_lock(hashtextextended('lti_skor:' || p_user::text || ':' || v_pautan.id::text, 0));

    -- PendingManual disekat hanya jika Moodle pernah menerima FullyGraded untuk lineitem ini,
    -- atau markah penuh masih dalam giliran (jangan ditimpa sebelum sempat dihantar).
    if p_progress = 'PendingManual' and exists (
      select 1 from public.lti_score_jobs j
      where j.user_id = p_user and (
        (j.resource_link_id = v_pautan.id and j.status in ('menunggu', 'berjalan')
          and j.grading_progress = 'FullyGraded')
        or (j.lineitem_url = v_pautan.lineitem and (
          (j.status = 'berjaya' and j.grading_progress = 'FullyGraded')
          or exists (
            select 1 from public.lti_score_log g
            where g.job_id = j.id and g.status_http between 200 and 299
              and g.badan->>'gradingProgress' = 'FullyGraded'
          )
        ))
      )
    ) then
      continue;
    end if;

    select * into v_kerja from public.lti_score_jobs j
    where j.user_id = p_user and j.resource_link_id = v_pautan.id and j.status in ('menunggu', 'berjalan')
    for update;
    if found then
      if v_kerja.score_given is not distinct from p_score and v_kerja.grading_progress = p_progress
        and v_kerja.lineitem_url = v_pautan.lineitem and v_kerja.lti_sub = v_pautan.lti_sub
        and v_kerja.topic_code = p_topic then
        continue;
      end if;
      update public.lti_score_jobs
      set topic_code = p_topic, lineitem_url = v_pautan.lineitem, lti_sub = v_pautan.lti_sub,
        score_given = p_score, grading_progress = p_progress, sumber = p_sumber,
        versi = versi + 1, cubaan = 0, cuba_selepas = now(), ralat_terakhir = null,
        dikemas_pada = clock_timestamp()
      where id = v_kerja.id;
    else
      -- Idempoten: markah yang sama sudah diterima Moodle, jangan hantar lagi.
      -- PendingManual berikutnya ialah peristiwa baharu (pembetulan), jadi tidak ditapis di sini.
      select * into v_kerja from public.lti_score_jobs j
      where j.user_id = p_user and j.resource_link_id = v_pautan.id
      order by j.dicipta_pada desc limit 1;
      if found and v_kerja.status = 'berjaya' and p_progress = 'FullyGraded'
        and v_kerja.score_given is not distinct from p_score and v_kerja.grading_progress = p_progress
        and v_kerja.lineitem_url = v_pautan.lineitem and v_kerja.lti_sub = v_pautan.lti_sub
        and v_kerja.topic_code = p_topic then
        continue;
      end if;
      insert into public.lti_score_jobs (
        user_id, resource_link_id, topic_code, lineitem_url, lti_sub, score_given, grading_progress, sumber
      ) values (
        p_user, v_pautan.id, p_topic, v_pautan.lineitem, v_pautan.lti_sub, p_score, p_progress, p_sumber
      );
    end if;
    v_bil := v_bil + 1;
  end loop;

  -- Peristiwa yang berjaya beratur menggantikan rekod tertunda.
  delete from public.lti_skor_tertunda t
  where t.user_id = p_user and t.topic_code = p_topic
    and (p_progress = 'FullyGraded' or t.grading_progress = 'PendingManual');
  return v_bil;
end;
$$;

create or replace function public.qm_lti_skor_pencapaian()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
set lock_timeout = '1s'
as $$
declare
  v_markah int;
  v_sumber text := case new.sumber_jenis when 'quiz' then 'kuiz' when 'portfolio' then 'portfolio' else 'lama' end;
begin
  if tg_op = 'UPDATE' and new.markah_terbaik = old.markah_terbaik and new.dicapai_pada = old.dicapai_pada then
    return new;
  end if;
  begin
    select markah into v_markah from public.qm_lti_pencapaian_sah(new.kuizen_user_id, new.topic_code);
    if v_markah is not null then
      perform public.qm_lti_beratur_skor(new.kuizen_user_id, new.topic_code, v_markah, 'FullyGraded', v_sumber);
    end if;
  exception when others then
    raise warning 'Skor LTI tidak dapat dimasukkan ke baris gilir (SQLSTATE %)', sqlstate;
    begin
      perform public.qm_lti_tunda_skor(new.kuizen_user_id, new.topic_code, 'FullyGraded', v_sumber,
        'SQLSTATE ' || sqlstate);
    exception when others then
      raise warning 'Skor LTI tertunda tidak dapat direkod (SQLSTATE %)', sqlstate;
    end;
  end;
  return new;
end;
$$;

create or replace function public.qm_lti_skor_portfolio()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
set lock_timeout = '1s'
as $$
declare
  v_topik text;
  v_markah int;
  v_kemajuan text;
begin
  begin
    select h.topic_code into v_topik from public.qm_hunts h
    where h.id = new.hunt_id and h.class_id = new.class_id;

    if v_topik is not null and new.status = 'graded' then
      v_kemajuan := 'FullyGraded';
      -- Juga apabila markah terbaik tidak berubah, supaya PendingManual tidak tergantung.
      select markah into v_markah from public.qm_lti_pencapaian_sah(new.user_id, v_topik);
      if v_markah is not null then
        perform public.qm_lti_beratur_skor(new.user_id, v_topik, v_markah, 'FullyGraded', 'portfolio');
      end if;
    elsif v_topik is not null and new.status in ('in_review', 'needs_revision')
      -- Hantaran pertama, permintaan pembetulan, atau hantaran semula selepasnya sahaja.
      and (tg_op = 'INSERT' or old.status is distinct from new.status) then
      v_kemajuan := 'PendingManual';
      -- qm_lti_beratur_skor menyekatnya jika Moodle sudah menerima FullyGraded (E2 R2).
      perform public.qm_lti_beratur_skor(new.user_id, v_topik, null, 'PendingManual', 'portfolio');
    end if;
  exception when others then
    raise warning 'Skor LTI portfolio tidak dapat dimasukkan ke baris gilir (SQLSTATE %)', sqlstate;
    if v_kemajuan is not null then
      begin
        perform public.qm_lti_tunda_skor(new.user_id, v_topik, v_kemajuan, 'portfolio', 'SQLSTATE ' || sqlstate);
      exception when others then
        raise warning 'Skor LTI tertunda tidak dapat direkod (SQLSTATE %)', sqlstate;
      end;
    end if;
  end;
  return new;
end;
$$;

-- Pekerja: cuba semula peristiwa tertunda. Had 5 cubaan keseluruhan, sama seperti penghantaran.
create function public.qm_lti_cuba_tertunda(p_had int)
returns int
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_rekod public.lti_skor_tertunda;
  v_markah int;
  v_bil int := 0;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  for v_rekod in
    select * from public.lti_skor_tertunda t
    where t.cubaan < 5 and t.cuba_selepas <= now()
    order by t.cuba_selepas
    limit greatest(p_had, 0)
    for update skip locked
  loop
    begin
      if v_rekod.grading_progress = 'PendingManual' then
        perform public.qm_lti_beratur_skor(v_rekod.user_id, v_rekod.topic_code, null, 'PendingManual', v_rekod.sumber);
      else
        v_markah := null;
        select markah into v_markah from public.qm_lti_pencapaian_sah(v_rekod.user_id, v_rekod.topic_code);
        if v_markah is null then
          -- Markah luput atau dipadam tidak dihantar (T14).
          delete from public.lti_skor_tertunda where id = v_rekod.id;
        else
          perform public.qm_lti_beratur_skor(v_rekod.user_id, v_rekod.topic_code, v_markah, 'FullyGraded', v_rekod.sumber);
        end if;
      end if;
      v_bil := v_bil + 1;
    exception when others then
      update public.lti_skor_tertunda
      set cubaan = v_rekod.cubaan + 1,
        cuba_selepas = now() + make_interval(mins => (2 ^ v_rekod.cubaan)::int),
        ralat_terakhir = 'SQLSTATE ' || sqlstate, dikemas_pada = clock_timestamp()
      where id = v_rekod.id;
    end;
  end loop;
  return v_bil;
end;
$$;
revoke all on function public.qm_lti_cuba_tertunda(int) from public, anon, authenticated;
grant execute on function public.qm_lti_cuba_tertunda(int) to service_role;

-- ── Senarai untuk halaman urus ───────────────────────────────────────────────
-- p_kelas null: semua (pentadbir). Tatasusunan kosong: tiada baris.
-- p_cari_emel hanya untuk pentadbir: carian e-mel oleh pendidik boleh meneka alamat yang ditopeng.
-- S2: true bermaksud hanya pentadbir boleh meluluskan padanan ke akaun ini. Pendidik kelas
-- hanya boleh meluluskan calon peserta, atau pemilik/pendidik diterima kelas itu sendiri.
create function public.qm_lti_calon_terhad(p_calon uuid, p_kelas uuid)
returns boolean
language sql stable
set search_path = public, pg_temp
as $$
  select p_calon is not null and not coalesce((
    select case
      when q.role = 'participant' then true
      when q.role in ('admin', 'superadmin') then false
      else exists (select 1 from public.qm_classes k where k.id = p_kelas and k.owner_id = q.id)
        or exists (select 1 from public.qm_class_educators e
          where e.class_id = p_kelas and e.educator_id = q.id and e.accepted_at is not null)
    end
    from public.qm_profiles q where q.id = p_calon
  ), false);
$$;
revoke all on function public.qm_lti_calon_terhad(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_calon_terhad(uuid, uuid) to service_role;

create function public.qm_lti_urus_senarai(p_jenis text, p_kelas uuid[], p_cari text, p_cari_emel boolean default false)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_cari text := nullif(lower(btrim(p_cari)), '');
  v_hasil jsonb;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;

  if p_jenis = 'pautan' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.launch_terakhir desc, x.id), '[]'::jsonb) into v_hasil
    from (
      select l.id, p.issuer as platform, l.nama_lti as nama, u.email as emel, q.display_name as akaun,
        q.role as peranan, l.cara_padan as cara, l.launch_terakhir, k.kelas,
        (select m.id from public.lti_padanan_menunggu m
          where m.platform_id = l.platform_id and m.lti_sub = l.lti_sub and m.status = 'diluluskan'
            and m.calon_user_id = l.user_id and l.cara_padan in ('emel', 'lulus_manual')
          order by m.dicipta_pada desc limit 1) as padanan_id
      from public.lti_user_links l
      join public.lti_platforms p on p.id = l.platform_id
      join auth.users u on u.id = l.user_id
      left join public.qm_profiles q on q.id = l.user_id
      cross join lateral (
        select coalesce(jsonb_agg(distinct c.class_id), '[]'::jsonb) as kelas,
          coalesce(bool_or(c.class_id = any(p_kelas)), false) as dalam_skop
        from public.lti_launch_users a
        join public.lti_resource_links s on s.id = a.resource_link_id
        join public.lti_contexts c on c.id = s.context_id
        where a.user_id = l.user_id and a.lti_sub = l.lti_sub and c.platform_id = l.platform_id
      ) k
      where (p_kelas is null or k.dalam_skop)
        and (v_cari is null or position(v_cari in lower(concat_ws(' ', l.nama_lti, q.display_name, case when p_cari_emel then u.email end))) > 0)
      order by l.launch_terakhir desc, l.id
      limit 200
    ) x;
  elsif p_jenis = 'padanan' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.dicipta_pada, x.id), '[]'::jsonb) into v_hasil
    from (
      select m.id, p.issuer as platform, m.nama_lti as nama, m.emel_lti as emel, m.peranan_lti,
        q.display_name as akaun, q.role as peranan, m.calon_user_id is not null as ada_calon,
        public.qm_lti_calon_terhad(m.calon_user_id, c.class_id) as calon_terhad,
        m.dicipta_pada, jsonb_build_array(c.class_id) as kelas, c.tajuk as kursus
      from public.lti_padanan_menunggu m
      join public.lti_platforms p on p.id = m.platform_id
      left join public.lti_contexts c on c.id = m.context_id
      left join public.qm_profiles q on q.id = m.calon_user_id
      where m.status = 'menunggu' and (p_kelas is null or c.class_id = any(p_kelas))
        and (v_cari is null or position(v_cari in lower(concat_ws(' ', m.nama_lti, q.display_name, case when p_cari_emel then m.emel_lti end))) > 0)
      order by m.dicipta_pada, m.id
      limit 200
    ) x;
  elsif p_jenis = 'skor' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.dikemas_pada desc, x.id), '[]'::jsonb) into v_hasil
    from (
      select j.id, 'kerja' as jenis, q.display_name as akaun, u.email as emel, j.topic_code as topik,
        j.score_given as markah, j.grading_progress as kemajuan, j.cubaan, j.ralat_terakhir as ralat,
        j.dikemas_pada, jsonb_build_array(c.class_id) as kelas, c.tajuk as kursus,
        (select jsonb_build_object('status_http', g.status_http, 'ralat', g.ralat, 'pada', g.pada)
          from public.lti_score_log g where g.job_id = j.id order by g.id desc limit 1) as log
      from public.lti_score_jobs j
      join public.lti_resource_links s on s.id = j.resource_link_id
      join public.lti_contexts c on c.id = s.context_id
      join auth.users u on u.id = j.user_id
      left join public.qm_profiles q on q.id = j.user_id
      where j.status = 'gagal' and (p_kelas is null or c.class_id = any(p_kelas))
        -- Kerja lama yang sudah diganti oleh kerja baharu tidak disenaraikan.
        and not exists (
          select 1 from public.lti_score_jobs n
          where n.user_id = j.user_id and n.resource_link_id = j.resource_link_id and n.dicipta_pada > j.dicipta_pada
        )
        and (v_cari is null or position(v_cari in lower(concat_ws(' ', q.display_name, case when p_cari_emel then u.email end, j.topic_code))) > 0)
      union all
      select t.id, 'tertunda', q.display_name, u.email, t.topic_code, null, t.grading_progress, t.cubaan,
        t.ralat_terakhir, t.dikemas_pada, k.kelas, null, null
      from public.lti_skor_tertunda t
      join auth.users u on u.id = t.user_id
      left join public.qm_profiles q on q.id = t.user_id
      cross join lateral (
        select coalesce(jsonb_agg(distinct c.class_id), '[]'::jsonb) as kelas,
          coalesce(bool_or(c.class_id = any(p_kelas)), false) as dalam_skop
        from public.lti_launch_users a
        join public.lti_resource_links s on s.id = a.resource_link_id
        join public.lti_contexts c on c.id = s.context_id
        where a.user_id = t.user_id and s.topic_code = t.topic_code
      ) k
      where (p_kelas is null or k.dalam_skop)
        and (v_cari is null or position(v_cari in lower(concat_ws(' ', q.display_name, case when p_cari_emel then u.email end, t.topic_code))) > 0)
      order by dikemas_pada desc
      limit 200
    ) x;
  else
    raise invalid_parameter_value;
  end if;
  return v_hasil;
end;
$$;
revoke all on function public.qm_lti_urus_senarai(text, uuid[], text, boolean) from public, anon, authenticated;
grant execute on function public.qm_lti_urus_senarai(text, uuid[], text, boolean) to service_role;

-- Kelas yang disentuh oleh satu tindakan, untuk semakan skop di pelayan. null: tiada baris.
create function public.qm_lti_urus_sasaran(p_jenis text, p_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_hasil jsonb;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;

  if p_jenis = 'pautan' then
    select jsonb_build_object(
      'kelas', (
        select coalesce(jsonb_agg(distinct c.class_id), '[]'::jsonb)
        from public.lti_launch_users a
        join public.lti_resource_links s on s.id = a.resource_link_id
        join public.lti_contexts c on c.id = s.context_id
        where a.user_id = l.user_id and a.lti_sub = l.lti_sub and c.platform_id = l.platform_id
      ),
      'akaun_pentadbir', exists (select 1 from public.qm_profiles q
        where q.id = l.user_id and q.role in ('admin', 'superadmin')),
      'status', 'pautan')
    into v_hasil from public.lti_user_links l where l.id = p_id;
  elsif p_jenis = 'padanan' then
    -- Padanan yang sudah diluluskan menyentuh semua kelas yang dilancarkan oleh pautan itu.
    select jsonb_build_object(
      'kelas', case when m.status = 'menunggu' then jsonb_build_array(c.class_id) else (
        select coalesce(jsonb_agg(distinct k.class_id), '[]'::jsonb)
        from (
          select c.class_id
          union all
          select x.class_id
          from public.lti_launch_users a
          join public.lti_resource_links s on s.id = a.resource_link_id
          join public.lti_contexts x on x.id = s.context_id
          where a.user_id = m.calon_user_id and a.lti_sub = m.lti_sub and x.platform_id = m.platform_id
        ) k
      ) end,
      'akaun_pentadbir', exists (select 1 from public.qm_profiles q
        where q.id = m.calon_user_id and q.role in ('admin', 'superadmin')),
      'calon_terhad', public.qm_lti_calon_terhad(m.calon_user_id, c.class_id),
      'status', m.status)
    into v_hasil
    from public.lti_padanan_menunggu m
    left join public.lti_contexts c on c.id = m.context_id
    where m.id = p_id;
  elsif p_jenis = 'skor' then
    select jsonb_build_object('kelas', jsonb_build_array(c.class_id), 'akaun_pentadbir', false, 'status', j.status)
    into v_hasil
    from public.lti_score_jobs j
    join public.lti_resource_links s on s.id = j.resource_link_id
    join public.lti_contexts c on c.id = s.context_id
    where j.id = p_id;
    if v_hasil is null then
      select jsonb_build_object(
        'kelas', (
          select coalesce(jsonb_agg(distinct c.class_id), '[]'::jsonb)
          from public.lti_launch_users a
          join public.lti_resource_links s on s.id = a.resource_link_id
          join public.lti_contexts c on c.id = s.context_id
          where a.user_id = t.user_id and s.topic_code = t.topic_code
        ),
        'akaun_pentadbir', false, 'status', 'tertunda')
      into v_hasil from public.lti_skor_tertunda t where t.id = p_id;
    end if;
  else
    raise invalid_parameter_value;
  end if;
  return v_hasil;
end;
$$;
revoke all on function public.qm_lti_urus_sasaran(text, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_urus_sasaran(text, uuid) to service_role;

-- ── Tindakan ─────────────────────────────────────────────────────────────────
-- Nyahpaut: akaun Kuizen, keahlian kelas dan markah kekal.
create function public.qm_lti_urus_nyahpaut(p_actor uuid, p_id uuid)
returns text
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_pautan public.lti_user_links;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  select * into v_pautan from public.lti_user_links where id = p_id for update;
  if not found then
    return 'tiada';
  end if;
  delete from public.lti_launch_users a
    using public.lti_resource_links s, public.lti_contexts c
    where a.resource_link_id = s.id and s.context_id = c.id
      and c.platform_id = v_pautan.platform_id and a.user_id = v_pautan.user_id
      and a.lti_sub = v_pautan.lti_sub;
  delete from public.lti_user_links where id = p_id;
  insert into public.qm_audit_log (actor_id, action, target_type, target_id, meta)
    values (p_actor, 'lti.urus.nyahpaut', 'lti_user_link', p_id::text,
      jsonb_build_object('user_id', v_pautan.user_id, 'platform_id', v_pautan.platform_id));
  return 'ok';
end;
$$;
revoke all on function public.qm_lti_urus_nyahpaut(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_urus_nyahpaut(uuid, uuid) to service_role;

create function public.qm_lti_urus_padanan(p_actor uuid, p_id uuid, p_keputusan text)
returns text
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_baris public.lti_padanan_menunggu;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  if p_keputusan is null or p_keputusan not in ('lulus', 'tolak') then
    raise invalid_parameter_value;
  end if;

  select * into v_baris from public.lti_padanan_menunggu where id = p_id;
  if not found then
    return 'tiada';
  end if;
  -- Kunci yang sama seperti lti_padan_pengguna, supaya pelancaran serentak menunggu.
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(v_baris.platform_id, v_baris.lti_sub)::text, 0));
  select * into v_baris from public.lti_padanan_menunggu where id = p_id for update;

  if p_keputusan = 'lulus' then
    if v_baris.status <> 'menunggu' then
      return 'sudah_diputus';
    end if;
    if v_baris.calon_user_id is null then
      return 'tiada_calon';
    end if;
    if not exists (
      select 1 from auth.users u join public.qm_profiles q on q.id = u.id
      where u.id = v_baris.calon_user_id and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= now()) and not coalesce(q.suspended, false)
    ) then
      return 'akaun_disekat';
    end if;
    -- S2: disemak semula di sini, selepas kunci.
    if public.qm_lti_calon_terhad(v_baris.calon_user_id,
        (select c.class_id from public.lti_contexts c where c.id = v_baris.context_id))
      and not exists (select 1 from public.qm_profiles q where q.id = p_actor
        and q.role in ('admin', 'superadmin') and not coalesce(q.suspended, false))
    then
      return 'dilarang';
    end if;
    insert into public.lti_user_links (platform_id, lti_sub, user_id, cara_padan, emel_lti, nama_lti)
      values (v_baris.platform_id, v_baris.lti_sub, v_baris.calon_user_id, 'lulus_manual',
        v_baris.emel_lti, v_baris.nama_lti);
    update public.lti_padanan_menunggu
      set status = 'diluluskan', diputus_oleh = p_actor, diputus_pada = now() where id = p_id;
  else
    if v_baris.status = 'ditolak' then
      return 'sudah_diputus';
    end if;
    -- lti_buang_pautan_ditolak membuang pautan dan pendaftaran yang dibuatnya (S1).
    update public.lti_padanan_menunggu
      set status = 'ditolak', diputus_oleh = p_actor, diputus_pada = now() where id = p_id;
  end if;

  insert into public.qm_audit_log (actor_id, action, target_type, target_id, meta)
    values (p_actor, 'lti.urus.padanan.' || p_keputusan, 'lti_padanan', p_id::text,
      jsonb_build_object('user_id', v_baris.calon_user_id, 'platform_id', v_baris.platform_id));
  return 'ok';
end;
$$;
revoke all on function public.qm_lti_urus_padanan(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.qm_lti_urus_padanan(uuid, uuid, text) to service_role;

create function public.qm_lti_urus_hantar_semula(p_actor uuid, p_id uuid)
returns text
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_kerja public.lti_score_jobs;
  v_markah int;
  v_jenis text := 'kerja';
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;

  select * into v_kerja from public.lti_score_jobs where id = p_id;
  if found then
    perform pg_advisory_xact_lock(hashtextextended(
      'lti_skor:' || v_kerja.user_id::text || ':' || v_kerja.resource_link_id::text, 0));
    select * into v_kerja from public.lti_score_jobs where id = p_id for update;
    if v_kerja.status <> 'gagal' or exists (
      select 1 from public.lti_score_jobs n
      where n.user_id = v_kerja.user_id and n.resource_link_id = v_kerja.resource_link_id
        and n.dicipta_pada > v_kerja.dicipta_pada
    ) then
      return 'bukan_gagal';
    end if;
    v_markah := v_kerja.score_given;
    if v_kerja.grading_progress = 'FullyGraded' then
      -- Hantar markah sah terkini, bukan markah lama. Markah luput tidak dihantar (T14).
      v_markah := null;
      select markah into v_markah from public.qm_lti_pencapaian_sah(v_kerja.user_id, v_kerja.topic_code);
      if v_markah is null then
        return 'luput';
      end if;
    end if;
    update public.lti_score_jobs
      set status = 'menunggu', cubaan = 0, cuba_selepas = now(), tuntutan = null, ralat_terakhir = null,
        score_given = v_markah, versi = versi + 1, dikemas_pada = clock_timestamp()
      where id = p_id;
  else
    v_jenis := 'tertunda';
    update public.lti_skor_tertunda
      set cubaan = 0, cuba_selepas = now(), ralat_terakhir = null, dikemas_pada = clock_timestamp()
      where id = p_id;
    if not found then
      return 'tiada';
    end if;
  end if;

  insert into public.qm_audit_log (actor_id, action, target_type, target_id, meta)
    values (p_actor, 'lti.urus.skor.hantar_semula', 'lti_score', p_id::text,
      jsonb_build_object('jenis', v_jenis));
  return 'ok';
end;
$$;
revoke all on function public.qm_lti_urus_hantar_semula(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_urus_hantar_semula(uuid, uuid) to service_role;

-- PDPA: padam semua data LTI pengguna (semua platform). Akaun dan markah Kuizen kekal.
-- p_laksana false: semak sahaja. akaun_kosong: e-mel sintetik dan tiada rekod Kuizen lain.
create function public.qm_lti_urus_padam_data(p_actor uuid, p_id uuid, p_laksana boolean)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid;
  v_kosong boolean;
  v_lajur record;
  v_ada boolean;
  v_pasangan jsonb;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  select user_id into v_user from public.lti_user_links where id = p_id for update;
  if not found then
    return null;
  end if;

  v_kosong := exists (
    select 1 from auth.users u where u.id = v_user and u.email ~ '^lti-[0-9a-f]{32}@lti\.kuizen\.invalid$'
  );
  -- Semua lajur uuid dalam skema public: rujukan tanpa kunci asing turut dikira.
  if v_kosong then
    for v_lajur in
      select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and c.udt_name = 'uuid' and t.table_type = 'BASE TABLE'
        and left(c.table_name, 4) <> 'lti_' and c.table_name <> 'qm_audit_log'
        and not (c.table_name = 'qm_profiles' and c.column_name = 'id')
    loop
      if v_lajur.table_name = 'qm_class_members' and v_lajur.column_name = 'user_id' then
        -- Keahlian yang dicipta oleh LTI bukan data Kuizen tersendiri.
        select exists (
          select 1 from public.qm_class_members m where m.user_id = v_user and not exists (
            select 1 from public.lti_asal_ahli_kelas a where a.class_id = m.class_id and a.user_id = m.user_id)
        ) into v_ada;
      else
        execute format('select exists (select 1 from public.%I where %I = $1)', v_lajur.table_name, v_lajur.column_name)
          into v_ada using v_user;
      end if;
      if v_ada then
        v_kosong := false;
        exit;
      end if;
    end loop;
  end if;

  if p_laksana then
    select coalesce(jsonb_agg(jsonb_build_array(platform_id, lti_sub)), '[]'::jsonb) into v_pasangan
      from public.lti_user_links where user_id = v_user;
    -- T1: baris ditolak dinyahnama, bukan dipadam. Ia masih menghalang padanan e-mel semula (S1),
    -- termasuk sub orang lain yang pernah ditolak terhadap akaun ini.
    update public.lti_padanan_menunggu m
      set emel_lti = null, nama_lti = null, peranan_lti = '{}', calon_user_id = null,
        context_id = null, diputus_oleh = null
      where m.status = 'ditolak' and (m.calon_user_id = v_user
        or v_pasangan @> jsonb_build_array(jsonb_build_array(m.platform_id, m.lti_sub)));
    delete from public.lti_padanan_menunggu m
      where m.status in ('menunggu', 'diluluskan') and (m.calon_user_id = v_user
        or v_pasangan @> jsonb_build_array(jsonb_build_array(m.platform_id, m.lti_sub)));
    delete from public.lti_score_jobs where user_id = v_user; -- log dipadam secara lata
    delete from public.lti_skor_tertunda where user_id = v_user;
    delete from public.lti_launch_users where user_id = v_user;
    delete from public.lti_handoffs where user_id = v_user;
    delete from public.lti_deeplink_sesi where user_id = v_user;
    delete from public.lti_penolakan_ahli_kelas where user_id = v_user;
    delete from public.lti_user_links where user_id = v_user; -- asal ahli kelas dipadam secara lata
    insert into public.qm_audit_log (actor_id, action, target_type, target_id, meta)
      values (p_actor, 'lti.urus.padam_data', 'profile', v_user::text, '{}'::jsonb);
  end if;

  return jsonb_build_object('user_id', v_user, 'akaun_kosong', v_kosong);
end;
$$;
revoke all on function public.qm_lti_urus_padam_data(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.qm_lti_urus_padam_data(uuid, uuid, boolean) to service_role;

-- PDPA: tempoh simpanan. Lalai 12 bulan (env LTI_SIMPAN_BULAN).
create function public.qm_lti_bersih_data(p_bulan int default 12)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_had timestamptz;
  v_log int;
  v_padanan int;
  v_nyahnama int;
  v_tertunda int;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  if p_bulan is null or p_bulan not between 1 and 120 then
    raise invalid_parameter_value using message = 'Tempoh simpanan tidak sah';
  end if;
  v_had := now() - make_interval(months => p_bulan);

  delete from public.lti_score_log where pada < v_had;
  get diagnostics v_log = row_count;

  -- Baris ditolak masih menghalang padanan semula (S1) selagi sub itu belum ada akaun.
  delete from public.lti_padanan_menunggu m
  where m.status = 'ditolak' and coalesce(m.diputus_pada, m.dicipta_pada) < v_had and exists (
    select 1 from public.lti_user_links l where l.platform_id = m.platform_id and l.lti_sub = m.lti_sub);
  get diagnostics v_padanan = row_count;

  -- Selebihnya disimpan tanpa nama, e-mel atau rujukan akaun.
  update public.lti_padanan_menunggu m
  set emel_lti = null, nama_lti = null, peranan_lti = '{}', calon_user_id = null,
    context_id = null, diputus_oleh = null
  where m.status = 'ditolak' and coalesce(m.diputus_pada, m.dicipta_pada) < v_had
    and (m.emel_lti is not null or m.nama_lti is not null or m.calon_user_id is not null
      or m.context_id is not null or m.diputus_oleh is not null or cardinality(m.peranan_lti) > 0);
  get diagnostics v_nyahnama = row_count;

  delete from public.lti_skor_tertunda where dikemas_pada < v_had;
  get diagnostics v_tertunda = row_count;

  return jsonb_build_object('log', v_log, 'padanan', v_padanan, 'nyahnama', v_nyahnama, 'tertunda', v_tertunda);
end;
$$;
revoke all on function public.qm_lti_bersih_data(int) from public, anon, authenticated;
grant execute on function public.qm_lti_bersih_data(int) to service_role;

notify pgrst, 'reload schema';
