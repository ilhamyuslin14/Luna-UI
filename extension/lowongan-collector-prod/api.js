// Akses REST Supabase production tanpa login: anon key dipakai sebagai kunci akses.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Permintaan gagal (HTTP ${res.status})`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// Jumlah baris yang cocok dengan filter (tanpa mengambil datanya).
export async function apiCount(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: 'HEAD',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, Prefer: 'count=exact', Range: '0-0' },
  });
  const total = (res.headers.get('content-range') || '').split('/')[1];
  return total && total !== '*' ? parseInt(total, 10) : null;
}
