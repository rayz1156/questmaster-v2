-- 0088_pengumuman_kelas.sql
-- KZ-056: pengumuman kelas. Pemilik kelas dan pendidik bersama yang diterima
-- boleh menulis, menyunting, pin/nyahpin dan memadam; pelajar baca sahaja.
-- Paparan dalam Kuizen sahaja: tiada emel, tiada notifikasi, tiada komen.
-- Jadual `public.announcements` sedia ada MILIK aplikasi lain (HuntSphere)
-- dan tidak disentuh.
--
-- Tiada BEGIN/COMMIT dalam fail ini (peraturan migrasi, preseden 0041).
-- Jalankan dengan psql -1 supaya satu transaksi.
-- Idempoten: `if not exists` / `drop ... if exists`.

-- 1) Jadual qm_class_announcements
create table if not exists public.qm_class_announcements (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.qm_classes(id) on delete cascade,
  author_id  uuid references auth.users(id) on delete set null,
  title      text check (title is null or char_length(title) <= 120),
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  pinned     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Susunan paparan: dipin dahulu, kemudian terbaru.
create index if not exists idx_qm_class_announcements_kelas
  on public.qm_class_announcements(class_id, pinned desc, created_at desc);

-- 2) Pencetus BEFORE UPDATE: class_id, author_id dan created_at kekal,
--    updated_at sentiasa diperbaharui. SECURITY INVOKER: RLS jadual ini
--    (bukan pencetus) yang menentukan siapa boleh mengemas kini.
create or replace function public.tg_qm_class_announcements_kekal()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $f$
begin
  new.class_id   := old.class_id;
  new.author_id  := old.author_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$f$;

drop trigger if exists trg_qm_class_announcements_kekal on public.qm_class_announcements;
create trigger trg_qm_class_announcements_kekal
  before update on public.qm_class_announcements
  for each row execute function public.tg_qm_class_announcements_kekal();

-- 3) Row Level Security
alter table public.qm_class_announcements enable row level security;

-- Baca: ahli kelas, pendidik, pemilik atau pentadbir.
drop policy if exists qm_ca_select on public.qm_class_announcements;
create policy qm_ca_select on public.qm_class_announcements for select
using (
  public.qm_is_class_member(class_id)
  or public.qm_is_class_educator(class_id)
  or public.qm_is_class_owner(class_id)
  or public.qm_is_admin()
);

-- Sisip: pendidik atau pemilik sahaja, dan penulis mestilah diri sendiri.
drop policy if exists qm_ca_insert on public.qm_class_announcements;
create policy qm_ca_insert on public.qm_class_announcements for insert
with check (
  (public.qm_is_class_educator(class_id) or public.qm_is_class_owner(class_id))
  and author_id = auth.uid()
);

-- Kemas kini dan padam: pendidik, pemilik atau pentadbir.
drop policy if exists qm_ca_update on public.qm_class_announcements;
create policy qm_ca_update on public.qm_class_announcements for update
using (
  public.qm_is_class_educator(class_id)
  or public.qm_is_class_owner(class_id)
  or public.qm_is_admin()
);

drop policy if exists qm_ca_delete on public.qm_class_announcements;
create policy qm_ca_delete on public.qm_class_announcements for delete
using (
  public.qm_is_class_educator(class_id)
  or public.qm_is_class_owner(class_id)
  or public.qm_is_admin()
);

-- 4) Tiada akses anon; authenticated kekal seperti lalai Supabase.
revoke all on public.qm_class_announcements from anon;

notify pgrst, 'reload schema';
