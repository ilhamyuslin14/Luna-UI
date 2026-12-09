-- Untuk DB PRODUCTION (nijybuxerotauevrivge). Dijalankan manual lewat SQL Editor oleh yang punya akses admin.
-- Jalankan semuanya sekaligus.
--
-- Masalah: tiga policy di public.live_users masih membaca public.live_users lagi di dalam aturannya:
--   admin_bypass_rls                     (ALL,    public)  EXISTS (SELECT 1 FROM live_users lu ...)
--   admins_can_update_org_users_fixed    (UPDATE, public)  EXISTS (SELECT 1 FROM live_users lu ...)
--   recruiters_can_read_org_users_fixed  (SELECT, public)  COALESCE(jwt org_id, (SELECT ... FROM live_users ...))
-- Karena role-nya "public", policy ini ikut dievaluasi untuk anon juga, sehingga setiap baca live_users
-- (dan tabel lain yang policy-nya membaca live_users: organizations, utm_tracking, ...) gagal dengan
-- "infinite recursion detected in policy for relation live_users". Policy "anon read live_users" (true) tidak
-- bisa menutupi ini: rekursi terdeteksi sebelum hasil policy digabung.
--
-- Perbaikan: bagian yang membaca live_users dipindah ke fungsi security definer (berjalan dengan hak pemilik
-- fungsi, jadi tidak memicu RLS lagi). Maksud setiap aturan TIDAK berubah, hanya cara membacanya.
-- Nama policy, command, dan role tetap sama. Policy lain tidak disentuh.

begin;

-- User yang login adalah admin yang belum dihapus.
create or replace function public.is_live_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.live_users lu
    where lu.id = ((auth.uid())::text)::integer
      and (lu.role)::text = 'admin'
      and lu.deleted_at is null
  );
$$;

-- Organisasi user yang login (yang belum dihapus).
create or replace function public.current_live_user_org_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select lu.organization_id::bigint
  from public.live_users lu
  where lu.id = ((auth.uid())::text)::integer
    and lu.deleted_at is null
  limit 1;
$$;

revoke all on function public.is_live_admin() from public;
revoke all on function public.current_live_user_org_id() from public;
grant execute on function public.is_live_admin() to anon, authenticated;
grant execute on function public.current_live_user_org_id() to anon, authenticated;

drop policy if exists admin_bypass_rls on public.live_users;
create policy admin_bypass_rls on public.live_users
  for all to public
  using (public.is_live_admin());

drop policy if exists admins_can_update_org_users_fixed on public.live_users;
create policy admins_can_update_org_users_fixed on public.live_users
  for update to public
  using (public.is_live_admin());

drop policy if exists recruiters_can_read_org_users_fixed on public.live_users;
create policy recruiters_can_read_org_users_fixed on public.live_users
  for select to public
  using (
    organization_id = coalesce(((auth.jwt() ->> 'org_id'))::bigint, public.current_live_user_org_id())
    and deleted_at is null
  );

-- Masalah kedua (masih terjadi per 2026-12-04): query anon ke public.lowongan gagal dengan
-- 'unrecognized configuration parameter "app.current_user_id"'. Pengaturan kosong dianggap NULL, jadi policy
-- ini tidak meloloskan baris apa pun untuk anon dan policy lain tetap bekerja. Bila terisi, perilakunya sama.
drop policy if exists lowongan_user_isolation_policy on public.lowongan;
create policy lowongan_user_isolation_policy on public.lowongan
  for all to public
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::integer);

commit;

-- ---------------------------------------------------------------------------------------------
-- PEMERIKSAAN (jalankan terpisah; hanya membaca, "rollback" membatalkan set role).
-- Seharusnya tidak ada error "infinite recursion" / "app.current_user_id".
--
-- begin;
-- set local role anon;
-- select count(*) as live_users from public.live_users;
-- select count(*) as organizations from public.organizations;
-- select count(*) as utm_tracking from public.utm_tracking;
-- select count(*) as lowongan from public.lowongan;
-- rollback;

-- ---------------------------------------------------------------------------------------------
-- MEMBATALKAN (mengembalikan ke bentuk semula, termasuk rekursinya). Hanya bila perlu.
-- Catatan: bentuk asli lowongan_user_isolation_policy diasumsikan sama dengan yang tercatat di
-- prod-perbaiki-rls-live-users.sql; cek dulu bila BE sempat mengubahnya.
--
-- begin;
-- drop policy if exists admin_bypass_rls on public.live_users;
-- create policy admin_bypass_rls on public.live_users for all to public
--   using (exists (select 1 from live_users lu where lu.id = ((auth.uid())::text)::integer
--                  and (lu.role)::text = 'admin'::text and lu.deleted_at is null));
-- drop policy if exists admins_can_update_org_users_fixed on public.live_users;
-- create policy admins_can_update_org_users_fixed on public.live_users for update to public
--   using (exists (select 1 from live_users lu where lu.id = ((auth.uid())::text)::integer
--                  and (lu.role)::text = 'admin'::text and lu.deleted_at is null limit 1));
-- drop policy if exists recruiters_can_read_org_users_fixed on public.live_users;
-- create policy recruiters_can_read_org_users_fixed on public.live_users for select to public
--   using ((organization_id = coalesce(((auth.jwt() ->> 'org_id'::text))::bigint,
--          (select live_users_1.organization_id from live_users live_users_1
--           where live_users_1.id = ((auth.uid())::text)::integer and live_users_1.deleted_at is null limit 1)))
--          and (deleted_at is null));
-- drop policy if exists lowongan_user_isolation_policy on public.lowongan;
-- create policy lowongan_user_isolation_policy on public.lowongan for all to public
--   using (user_id = ((current_setting('app.current_user_id'::text))::integer));
-- drop function if exists public.is_live_admin();
-- drop function if exists public.current_live_user_org_id();
-- commit;
