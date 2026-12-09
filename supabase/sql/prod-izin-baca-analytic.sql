-- Untuk DB PRODUCTION (nijybuxerotauevrivge). Dijalankan manual lewat SQL Editor oleh yang punya akses admin.
--
-- Tujuan: dashboard analytic (anon key) bisa membaca dua tabel yang sekarang mengembalikan 0 baris untuk anon:
--   organizations             -> data perusahaan recruiter
--   luna_candidates_lowongan  -> pelamar per lowongan (Total Kandidat, Pelamar per Bulan, Top 10 judul, kolom Pelamar)
--
-- Supaya tidak membuka lebih dari yang dipakai dashboard, anon hanya diberi hak baca KOLOM tertentu.
-- Saat ini anon tidak bisa membaca satu baris pun dari kedua tabel ini, jadi pembatasan kolom tidak
-- mengganggu fitur lain. Role authenticated dan service_role tidak disentuh.

begin;

-- organizations: hanya kolom profil perusahaan yang dipakai dashboard.
revoke select on public.organizations from anon;
grant select (id, company_name, company_industry, company_size, business_type, founded_year,
              location_city, location_address, office_address, website_url, social_instagram, social_linkedin)
  on public.organizations to anon;
drop policy if exists "anon read organizations (analytic)" on public.organizations;
create policy "anon read organizations (analytic)" on public.organizations
  for select to anon using (true);

-- luna_candidates_lowongan: hanya kolom penghubung pelamar-lowongan, tanpa data pribadi pelamar.
revoke select on public.luna_candidates_lowongan from anon;
grant select (id, candidate_id, lowongan_id, pipeline_stage, status, ai_scoring, created_at)
  on public.luna_candidates_lowongan to anon;
drop policy if exists "anon read luna_candidates_lowongan (analytic)" on public.luna_candidates_lowongan;
create policy "anon read luna_candidates_lowongan (analytic)" on public.luna_candidates_lowongan
  for select to anon using (true);

commit;

-- ---------------------------------------------------------------------------------------------
-- DISARANKAN (terpisah, opsional): kolom password di live_users saat ini terbaca oleh anon.
-- Blok ini menutup kolom itu saja; kolom lain tetap terbaca seperti sekarang.
-- Cek dulu dengan BE bahwa tidak ada fitur yang membaca password lewat anon key (login seharusnya di server).
--
-- begin;
-- revoke select on public.live_users from anon;
-- grant select (id, nama, email, no_hp, whatsapp_number, jabatan, oauth_provider, luna_reference_from,
--               organization_id, nama_perusahaan, industri, jumlah_karyawan, lokasi, is_deleted,
--               created_at, last_login_at, deleted_at, role)
--   on public.live_users to anon;
-- commit;

-- ---------------------------------------------------------------------------------------------
-- PEMERIKSAAN (hanya membaca)
--
-- begin;
-- set local role anon;
-- select count(*) from public.organizations;
-- select count(*) from public.luna_candidates_lowongan;
-- rollback;

-- ---------------------------------------------------------------------------------------------
-- MEMBATALKAN
--
-- begin;
-- drop policy if exists "anon read organizations (analytic)" on public.organizations;
-- drop policy if exists "anon read luna_candidates_lowongan (analytic)" on public.luna_candidates_lowongan;
-- grant select on public.organizations to anon;
-- grant select on public.luna_candidates_lowongan to anon;
-- commit;
