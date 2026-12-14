-- KZ-LTI-E2: baris gilir penghantaran skor ke Moodle (LTI AGS).
-- Tiket menamakan fail ini 0093. Nombor dinaikkan kerana 0092 bertembung (C2 dan P2),
-- lalu 0092_portfolio_semakan_versi.sql menjadi 0093 dalam cawangan E2 sahaja.

create table public.lti_score_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_link_id uuid not null references public.lti_resource_links(id) on delete cascade,
  topic_code text not null,
  lineitem_url text not null,
  lti_sub text not null,
  score_given int check (score_given between 0 and 100),
  grading_progress text not null check (grading_progress in ('FullyGraded', 'PendingManual')),
  sumber text not null check (sumber in ('kuiz', 'portfolio', 'lama')),
  status text not null default 'menunggu' check (status in ('menunggu', 'berjalan', 'berjaya', 'gagal')),
  cubaan int not null default 0,
  cuba_selepas timestamptz not null default now(),
  ralat_terakhir text,
  -- versi: skor baharu semasa kerja sedang dihantar tidak boleh hilang.
  versi int not null default 1,
  -- tuntutan: pekerja mana yang sedang memegang kerja ini.
  tuntutan uuid,
  dicipta_pada timestamptz not null default clock_timestamp(),
  dikemas_pada timestamptz not null default clock_timestamp(),
  check ((grading_progress = 'FullyGraded') = (score_given is not null))
);
create index lti_score_jobs_giliran_idx on public.lti_score_jobs (status, cuba_selepas);
create unique index lti_score_jobs_aktif_idx on public.lti_score_jobs (user_id, resource_link_id)
  where status in ('menunggu', 'berjalan');
create index lti_score_jobs_pautan_idx on public.lti_score_jobs (user_id, resource_link_id, dicipta_pada desc);

-- Satu baris bagi setiap cubaan. badan ialah badan skor sahaja, tanpa token.
create table public.lti_score_log (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.lti_score_jobs(id) on delete cascade,
  status_http int,
  badan jsonb,
  ralat text,
  pada timestamptz not null default clock_timestamp()
);
create index lti_score_log_kerja_idx on public.lti_score_log (job_id, id);

alter table public.lti_score_jobs enable row level security;
alter table public.lti_score_log enable row level security;
revoke all on public.lti_score_jobs, public.lti_score_log from public, anon, authenticated, service_role;
grant select on public.lti_score_jobs, public.lti_score_log to service_role;

-- Satu kerja bagi setiap pautan Moodle peserta yang sepadan dengan kod topik.
create function public.qm_lti_beratur_skor(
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

    -- Jangan turunkan status: selepas FullyGraded, PendingManual tidak dihantar.
    if p_progress = 'PendingManual' and exists (
      select 1 from public.lti_score_jobs j
      where j.user_id = p_user and j.resource_link_id = v_pautan.id and j.grading_progress = 'FullyGraded'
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
  return v_bil;
end;
$$;
revoke all on function public.qm_lti_beratur_skor(uuid, text, int, text, text) from public, anon, authenticated;
grant execute on function public.qm_lti_beratur_skor(uuid, text, int, text, text) to service_role;

-- Ambil sekumpulan kerja. SKIP LOCKED: dua proses tidak mendapat kerja yang sama.
create function public.qm_lti_ambil_skor(p_had int)
returns table (kerja_id uuid, kerja_tuntutan uuid)
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_tuntutan uuid := gen_random_uuid();
begin
  -- Proses yang mati semasa menghantar: kira satu cubaan, lepaskan selepas 5 minit.
  update public.lti_score_jobs j
  set cubaan = j.cubaan + 1,
    status = case when j.cubaan + 1 >= 5 then 'gagal' else 'menunggu' end,
    tuntutan = null, cuba_selepas = now(), ralat_terakhir = 'Pekerja terhenti semasa menghantar.',
    dikemas_pada = clock_timestamp()
  where j.id in (
    select b.id from public.lti_score_jobs b
    where b.status = 'berjalan' and b.dikemas_pada < now() - interval '5 minutes'
    for update skip locked
  );

  return query
  update public.lti_score_jobs j
  set status = 'berjalan', tuntutan = v_tuntutan, dikemas_pada = clock_timestamp()
  where j.id in (
    select m.id from public.lti_score_jobs m
    where m.status = 'menunggu' and m.cuba_selepas <= now()
    order by m.cuba_selepas, m.dicipta_pada
    limit greatest(p_had, 0)
    for update skip locked
  )
  returning j.id, j.tuntutan;
end;
$$;
revoke all on function public.qm_lti_ambil_skor(int) from public, anon, authenticated;
grant execute on function public.qm_lti_ambil_skor(int) to service_role;

-- Dipanggil sejurus sebelum menghantar: baca skor terkini dan sahkan pautan masih sah.
create function public.qm_lti_mula_skor(p_id uuid, p_tuntutan uuid)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_kerja public.lti_score_jobs;
  v_platform public.lti_platforms;
  v_ralat constant text := 'Pautan LTI atau platform tidak lagi aktif.';
begin
  -- Lanjutkan pegangan seluruh kumpulan selagi pekerjanya masih hidup.
  update public.lti_score_jobs set dikemas_pada = clock_timestamp()
  where tuntutan = p_tuntutan and status = 'berjalan';

  select * into v_kerja from public.lti_score_jobs
  where id = p_id and tuntutan = p_tuntutan and status = 'berjalan'
  for update;
  if not found then
    return null;
  end if;

  select p.* into v_platform
  from public.lti_launch_users l
  join public.lti_resource_links s on s.id = l.resource_link_id
  join public.lti_contexts k on k.id = s.context_id
  join public.lti_platforms p on p.id = k.platform_id
  where l.user_id = v_kerja.user_id and l.resource_link_id = v_kerja.resource_link_id
    and l.lti_sub = v_kerja.lti_sub and s.topic_code = v_kerja.topic_code and p.status = 'aktif';
  if not found then
    update public.lti_score_jobs
    set status = 'gagal', tuntutan = null, ralat_terakhir = v_ralat, dikemas_pada = clock_timestamp()
    where id = p_id;
    insert into public.lti_score_log (job_id, ralat) values (p_id, v_ralat);
    return null;
  end if;

  return jsonb_build_object(
    'versi', v_kerja.versi, 'cubaan', v_kerja.cubaan, 'lineitem', v_kerja.lineitem_url,
    'sub', v_kerja.lti_sub, 'markah', v_kerja.score_given, 'kemajuan', v_kerja.grading_progress,
    'platform', jsonb_build_object('id', v_platform.id, 'client_id', v_platform.client_id,
      'issuer', v_platform.issuer, 'auth_token_url', v_platform.auth_token_url)
  );
end;
$$;
revoke all on function public.qm_lti_mula_skor(uuid, uuid) from public, anon, authenticated;
grant execute on function public.qm_lti_mula_skor(uuid, uuid) to service_role;

-- Rekod cubaan dan peralihan status dalam satu transaksi.
create function public.qm_lti_siap_skor(
  p_id uuid, p_tuntutan uuid, p_versi int, p_status text, p_cubaan int,
  p_cuba_selepas timestamptz, p_status_http int, p_badan jsonb, p_ralat text
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_kerja public.lti_score_jobs;
begin
  if p_status is null or p_status not in ('menunggu', 'berjaya', 'gagal') then
    raise invalid_parameter_value using message = 'Status kerja skor tidak sah';
  end if;

  select * into v_kerja from public.lti_score_jobs where id = p_id for update;
  if not found then
    return;
  end if;
  insert into public.lti_score_log (job_id, status_http, badan, ralat)
  values (p_id, p_status_http, p_badan, p_ralat);

  -- Pegangan sudah diambil pekerja lain: cukup log sahaja.
  if v_kerja.status <> 'berjalan' or v_kerja.tuntutan is distinct from p_tuntutan then
    return;
  end if;

  if v_kerja.versi <> p_versi then
    -- Skor berubah semasa dihantar: hantar yang baharu.
    update public.lti_score_jobs
    set status = 'menunggu', tuntutan = null, cubaan = 0, cuba_selepas = now(), dikemas_pada = clock_timestamp()
    where id = p_id;
  else
    update public.lti_score_jobs
    set status = p_status, tuntutan = null, cubaan = p_cubaan,
      cuba_selepas = coalesce(p_cuba_selepas, cuba_selepas), ralat_terakhir = p_ralat,
      dikemas_pada = clock_timestamp()
    where id = p_id;
  end if;
end;
$$;
revoke all on function public.qm_lti_siap_skor(uuid, uuid, int, text, int, timestamptz, int, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.qm_lti_siap_skor(uuid, uuid, int, text, int, timestamptz, int, jsonb, text)
  to service_role;

-- Pencapaian berubah (naik atau turun selepas penilaian semula): hantar markah sebenar.
-- lock_timeout: jadual yang terkunci tidak boleh menggagalkan penggredan.
create function public.qm_lti_skor_pencapaian()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
set lock_timeout = '1s'
as $$
declare
  v_markah int;
begin
  if tg_op = 'UPDATE' and new.markah_terbaik = old.markah_terbaik and new.dicapai_pada = old.dicapai_pada then
    return new;
  end if;
  begin
    select markah into v_markah from public.qm_lti_pencapaian_sah(new.kuizen_user_id, new.topic_code);
    if v_markah is not null then
      perform public.qm_lti_beratur_skor(new.kuizen_user_id, new.topic_code, v_markah, 'FullyGraded',
        case new.sumber_jenis when 'quiz' then 'kuiz' when 'portfolio' then 'portfolio' else 'lama' end);
    end if;
  exception when others then
    raise warning 'Skor LTI tidak dapat dimasukkan ke baris gilir (SQLSTATE %)', sqlstate;
  end;
  return new;
end;
$$;
revoke all on function public.qm_lti_skor_pencapaian() from public, anon, authenticated, service_role;

create trigger qm_lti_skor_pencapaian
  after insert or update of markah_terbaik, dicapai_pada on public.topic_achievements
  for each row execute function public.qm_lti_skor_pencapaian();

-- Portfolio dinilai terus dari pelayar. Nama trigger mesti selepas qm_portfolio_record
-- (turutan abjad) supaya sejarah dan pencapaian sudah dikemas kini.
create function public.qm_lti_skor_portfolio()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
set lock_timeout = '1s'
as $$
declare
  v_topik text;
  v_markah int;
begin
  begin
    select h.topic_code into v_topik from public.qm_hunts h
    where h.id = new.hunt_id and h.class_id = new.class_id;

    if v_topik is not null and new.status = 'graded' then
      -- Juga apabila markah terbaik tidak berubah, supaya PendingManual tidak tergantung.
      select markah into v_markah from public.qm_lti_pencapaian_sah(new.user_id, v_topik);
      if v_markah is not null then
        perform public.qm_lti_beratur_skor(new.user_id, v_topik, v_markah, 'FullyGraded', 'portfolio');
      end if;
    elsif v_topik is not null and new.status in ('in_review', 'needs_revision')
      -- Hantaran pertama, permintaan pembetulan, atau hantaran semula selepasnya sahaja.
      and (tg_op = 'INSERT' or old.status is distinct from new.status) then
      -- Pernah FullyGraded: permintaan pembetulan dan hantaran semula tidak dihantar.
      if not exists (
        select 1
        from public.qm_portfolio_submissions s
        join public.qm_portfolio_submission_history r on r.submission_id = s.id
        join public.qm_hunts h on h.id = s.hunt_id and h.class_id = s.class_id
        where s.user_id = new.user_id and h.topic_code = v_topik and r.status = 'graded'
      ) then
        perform public.qm_lti_beratur_skor(new.user_id, v_topik, null, 'PendingManual', 'portfolio');
      end if;
    end if;
  exception when others then
    raise warning 'Skor LTI portfolio tidak dapat dimasukkan ke baris gilir (SQLSTATE %)', sqlstate;
  end;
  return new;
end;
$$;
revoke all on function public.qm_lti_skor_portfolio() from public, anon, authenticated, service_role;

create trigger qm_portfolio_skor_lti
  after insert or update of status on public.qm_portfolio_submissions
  for each row execute function public.qm_lti_skor_portfolio();
