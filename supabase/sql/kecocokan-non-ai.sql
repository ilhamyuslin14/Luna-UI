-- Kerangka penilaian kecocokan tanpa AI (percobaan). Tidak mengubah apa pun di jalur AI:
--  * pengaturan mesin ada di kolom baru prompt_settings.mesin_kecocokan (baris type = 'KecocokanCV'); kosong = 'ai'
--  * hasil tanpa AI disimpan di tabel sendiri, jadi tabel pelamar_kecocokan (AI) tidak tersentuh
-- Mesin (ai / non_ai) terpisah dari mode_generate (otomatis / manual): mode_generate mengatur KAPAN UI memicu hitung,
-- mesin mengatur FUNGSI mana yang menghitung.

alter table public.prompt_settings
  add column if not exists mesin_kecocokan text;
alter table public.prompt_settings
  drop constraint if exists prompt_settings_mesin_kecocokan_check;
alter table public.prompt_settings
  add constraint prompt_settings_mesin_kecocokan_check check (mesin_kecocokan is null or mesin_kecocokan in ('ai', 'non_ai'));

create or replace function public.get_kecocokan_mesin()
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select mesin_kecocokan from public.prompt_settings where type = 'KecocokanCV' limit 1), 'ai');
$$;
grant execute on function public.get_kecocokan_mesin() to anon, authenticated;

create table if not exists public.pelamar_kecocokan_non_ai (
  id uuid primary key default gen_random_uuid(),
  pelamar_id uuid not null references auth.users(id) on delete cascade,
  job_key text not null,
  score integer not null check (score >= 0 and score <= 100),
  label text,
  aspek jsonb not null default '{}'::jsonb,   -- { keahlian: { skor, catatan }, pengalaman, kualifikasi, pendidikan }, sama dengan jalur AI
  resume_hash text,
  input_hash text,
  metode text,                                 -- versi aturan penilaian, mis. 'aturan-v0'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pelamar_id, job_key)
);

alter table public.pelamar_kecocokan_non_ai enable row level security;
drop policy if exists "pelamar membaca kecocokan non-AI miliknya" on public.pelamar_kecocokan_non_ai;
create policy "pelamar membaca kecocokan non-AI miliknya" on public.pelamar_kecocokan_non_ai
  for select to authenticated using (auth.uid() = pelamar_id);
-- Tulis hanya lewat edge function (service role), seperti pelamar_kecocokan.

-- Perbandingan skor AI dan tanpa AI untuk Sandbox (panel Perbandingan). Hanya admin Luna.
-- Satu baris per pasangan (pelamar, lowongan) yang punya skor di salah satu atau kedua mesin.
create or replace function public.bandingkan_kecocokan()
returns table (
  pelamar_id uuid, pelamar_email text, job_key text, judul text, perusahaan text,
  ai_score integer, ai_label text, ai_aspek jsonb, ai_model text, ai_updated timestamptz,
  non_score integer, non_label text, non_aspek jsonb, non_metode text, non_updated timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not public.is_luna_admin() then
    raise exception 'Hanya admin Luna yang boleh membuka perbandingan.';
  end if;
  return query
  select x.pid, pp.email::text, x.jk, j.judul::text, j.perusahaan::text,
         x.a_score, x.a_label, x.a_aspek, x.a_model, x.a_upd,
         x.n_score, x.n_label, x.n_aspek, x.n_metode, x.n_upd
  from (
    select coalesce(a.pelamar_id, n.pelamar_id) as pid, coalesce(a.job_key, n.job_key) as jk,
           a.score as a_score, a.label as a_label, a.aspek as a_aspek, a.model_used as a_model, a.updated_at as a_upd,
           n.score as n_score, n.label as n_label, n.aspek as n_aspek, n.metode as n_metode, n.updated_at as n_upd
    from public.pelamar_kecocokan a
    full join public.pelamar_kecocokan_non_ai n on n.pelamar_id = a.pelamar_id and n.job_key = a.job_key
  ) x
  left join public.pelamar_profiles pp on pp.id = x.pid
  left join lateral (
    select s.jabatan::text as judul, c.name::text as perusahaan
    from public.seleksi s left join public.companies c on c.id = s.company_id
    where split_part(x.jk, ':', 1) = 'luna' and s.id::text = substr(x.jk, position(':' in x.jk) + 1)
    union all
    select e.title::text, e.company_name::text
    from public.lowongan_eksternal e
    where split_part(x.jk, ':', 1) <> 'luna' and e.source = split_part(x.jk, ':', 1) and e.id::text = substr(x.jk, position(':' in x.jk) + 1)
    limit 1
  ) j on true
  order by x.a_upd desc nulls last
  limit 5000;
end;
$$;
revoke all on function public.bandingkan_kecocokan() from public, anon;
grant execute on function public.bandingkan_kecocokan() to authenticated;
