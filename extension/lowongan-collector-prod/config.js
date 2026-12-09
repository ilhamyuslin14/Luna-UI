// Konfigurasi extension PRODUCTION.
// Extension ini TIDAK memakai login: menulis ke antrean `lowongan_raw` production memakai kunci publik
// (tabelnya tanpa RLS). Worker production yang memproses antrean dan menerbitkan ke tabel `lowongan`.
export const SUPABASE_URL = 'https://nijybuxerotauevrivge.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_uX1IO-WvdQ3MZNQLvu6ZlQ_AN4gTk04';
export const TABLE_NAME = 'lowongan_raw';
export const ENV_LABEL = 'PROD';

// Penanda di raw_cleaned._source: sama dengan scraper production ("manual"), supaya kiriman kita tidak berbeda.
// Kolom submitted_by diisi email pengirim yang dimasukkan di popup extension (disimpan di chrome.storage.local).
export const SOURCE_TAG = 'manual';
