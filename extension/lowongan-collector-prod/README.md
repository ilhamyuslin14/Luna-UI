# Luna Lowongan Collector (PROD)

Varian extension untuk database **production**. Fiturnya sama dengan `../lowongan-collector` versi 0.7.1
(JobStreet, Glints, KitaLulus; simpan manual dan mode otomatis; panel bisa digeser), bedanya:

- **Tanpa login.** Menulis langsung ke tabel lewat anon key (lihat `api.js`).
- **Tujuan data diatur di `config.js`**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TABLE_NAME`.
- **Penanda PROD** berwarna merah di panel, popup, dan judul aktivitas, supaya tidak tertukar dengan versi dev.
- **Posisi dan hotkey sama dengan versi dev** (panel di kiri atas; `Alt+Shift+D` Lihat Detail, `Alt+Shift+A` Refresh Data,
  `Alt+Shift+S` Simpan, `Alt+Shift+X` Otomatis). Karena itu jangan menyalakan dua-duanya bersamaan: matikan salah satu lewat saklar di popup.
- **Kolom profil perusahaan** (`company_industry`, `company_size`) baru terkirim bila `KOLOM_PROFIL_PERUSAHAAN = true` di `config.js`,
  setelah kolomnya ditambahkan ke tabel (bagian akhir `prod-setup.sql`).

## Memasang
1. Jalankan `prod-setup.sql` di database production (membuat tabel `lowongan_eksternal_masuk` dan menambah kolom profil perusahaan).
2. `config.js` sudah berisi URL project dan kunci publishable production; ubah hanya kalau tujuan berganti.
3. `chrome://extensions` → Mode pengembang → **Muat yang belum dipaketkan** → pilih folder ini.
4. Klik ikon extension, pastikan saklar aktif, lalu buka JobStreet, Glints, atau KitaLulus.

Kolom yang ditulis ke tabel: `source, external_id, kode, external_url, title, company_name, logo_url,
location, category, employment_type_raw, employment_type, salary_min, salary_max, salary_text,
description, posted_at, status, last_verified_at, updated_at` (plus `company_industry, company_size` bila diaktifkan). Upsert memakai
`on_conflict=source,external_id`, jadi tabel perlu unique constraint pada pasangan itu.

Kode pengolah halaman (`parsers.js`, `extractors.js`) disalin apa adanya dari versi dev, dan `content.js` /
`background.js` mengikuti versi dev dengan penanda PROD, nama perintah `prod-…`, dan tanpa login. Kalau ada perbaikan
di versi dev, salin juga ke sini (lalu buat ulang `../Luna-Collector-PROD.zip`).

## 0.8.0: menulis ke antrean `lowongan_raw` production

Mulai versi ini, extension tidak lagi menulis ke tabel `lowongan_eksternal_masuk`. Kiriman masuk ke `lowongan_raw` dengan format yang sama persis dengan scraper production. Worker production lalu memprosesnya ke `lowongan`: memberi ID `JD…` dan pemilik, lalu merapikan datanya.

- `status: "pending"`, `submitted_by` = email pengirim yang diisi di popup (wajib), dan `raw_cleaned = { job: {...}, _source: "manual" }`, sama dengan scraper production.
- `content_hash` dihitung dengan rumus yang sama dengan production: djb2 (XOR) atas `judul|perusahaan|lokasi` dalam huruf kecil, base36.
- Sebelum menyimpan, extension mengecek dua hal: URL yang sama (`url_normalized`) dan isi yang sama (`content_hash`). Keduanya tidak dikirim, karena production pasti menolaknya sebagai duplikat.
- Extension tidak pernah mengubah atau menghapus baris yang sudah ada.
- Lowongan baru tampil di Luna setelah worker memprosesnya, biasanya dalam beberapa jam.
- `prod-setup.sql` tidak lagi diperlukan.
