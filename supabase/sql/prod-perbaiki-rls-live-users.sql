-- Untuk DB PRODUCTION. Dijalankan manual lewat SQL Editor oleh yang punya akses admin. Jalankan semuanya sekaligus.
--
-- Masalah: dua policy di public.live_users membaca public.live_users lagi di dalam aturannya, sehingga database
-- melaporkan "infinite recursion detected in policy for relation live_users" dan semua tabel yang policy-nya
-- bergantung pada live_users (organizations, lowongan, luna_candidates, luna_candidates_lowongan,
-- user_activity_logs) ikut gagal dengan error 500.
--
-- Perbaikan: bagian "ambil organisasi user yang sedang login" dipindah ke dua fungsi security definer, yang
-- berjalan dengan hak pemilik fungsi sehingga tidak memicu RLS lagi. Maksud aturannya tidak berubah:
--   recruiters_can_read_org_users : user melihat user lain di organisasinya, selama baris itu belum dihapus
--   admins_can_update_org_users   : admin mengubah user di organisasinya
-- Policy lain tidak disentuh.

begin;

create or replace function public.current_user_org_id()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select u.organization_id
  from public.live_users u
  where u.id = ((auth.uid())::text)::integer
    and u.deleted_at is null
  limit 1;
$$;

create or replace function public.current_admin_org_id()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select u.organization_id
  from public.live_users u
  where u.id = ((auth.uid())::text)::integer
    and (u.role)::text = 'admin'
    and u.deleted_at is null
  limit 1;
$$;

revoke all on function public.current_user_org_id() from public;
revoke all on function public.current_admin_org_id() from public;
grant execute on function public.current_user_org_id() to anon, authenticated;
grant execute on function public.current_admin_org_id() to anon, authenticated;

drop policy if exists recruiters_can_read_org_users on public.live_users;
create policy recruiters_can_read_org_users on public.live_users
  for select to public
  using (organization_id = public.current_user_org_id() and deleted_at is null);

drop policy if exists admins_can_update_org_users on public.live_users;
create policy admins_can_update_org_users on public.live_users
  for update to public
  using (organization_id = public.current_admin_org_id());

-- Masalah kedua: lowongan_user_isolation_policy memakai current_setting('app.current_user_id') tanpa "boleh kosong",
-- sehingga setiap query ke public.lowongan oleh pengunjung tanpa login gagal dengan
-- 'unrecognized configuration parameter "app.current_user_id"' (HTTP 400).
-- Perbaikan: pengaturan yang kosong dianggap NULL, jadi policy ini tidak meloloskan baris apa pun dan policy lain
-- (mis. public_can_read_active_jobs) tetap bekerja. Bila pengaturan terisi, perilakunya sama seperti sebelumnya.
drop policy if exists lowongan_user_isolation_policy on public.lowongan;
create policy lowongan_user_isolation_policy on public.lowongan
  for all to public
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::integer);

commit;

-- ---------------------------------------------------------------------------------------------
-- PEMERIKSAAN (jalankan terpisah setelah di atas berhasil; "rollback" membatalkan semua efeknya).
-- Seharusnya tidak ada error 500 / "infinite recursion". Untuk anon, organizations dan lowongan yang
-- tertutup boleh menghasilkan 0 baris: itu aturan akses, bukan error.
--
-- begin;
-- set local role anon;
-- select count(*) as live_users from public.live_users;
-- select count(*) as organizations from public.organizations;
-- select count(*) as lowongan from public.lowongan;
-- select count(*) as lamaran from public.luna_candidates_lowongan;
-- rollback;

-- ---------------------------------------------------------------------------------------------
-- MEMBATALKAN (mengembalikan dua policy ke bentuk semula, termasuk rekursinya). Hanya bila perlu.
--
-- begin;
-- drop policy if exists recruiters_can_read_org_users on public.live_users;
-- create policy recruiters_can_read_org_users on public.live_users for select to public
--   using ((organization_id = (select live_users_1.organization_id from live_users live_users_1
--           where ((live_users_1.id = ((auth.uid())::text)::integer) and (live_users_1.deleted_at is null)) limit 1))
--          and (deleted_at is null));
-- drop policy if exists admins_can_update_org_users on public.live_users;
-- create policy admins_can_update_org_users on public.live_users for update to public
--   using (organization_id = (select live_users_1.organization_id from live_users live_users_1
--          where ((live_users_1.id = ((auth.uid())::text)::integer) and ((live_users_1.role)::text = 'admin'::text)
--                 and (live_users_1.deleted_at is null)) limit 1));
-- drop policy if exists lowongan_user_isolation_policy on public.lowongan;
-- create policy lowongan_user_isolation_policy on public.lowongan for all to public
--   using (user_id = ((current_setting('app.current_user_id'::text))::integer));
-- drop function if exists public.current_user_org_id();
-- drop function if exists public.current_admin_org_id();
-- commit;
