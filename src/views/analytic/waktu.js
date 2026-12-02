// Kolom waktu di DB Production disimpan dalam UTC tanpa penanda zona. Tanpa penanda, browser membacanya
// sebagai waktu lokal (di WIB jadi 7 jam lebih awal), jadi tambahkan "Z" saat data baru dimuat.
const TANPA_ZONA = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?$/;

export const sebagaiUtc = (v) => (typeof v === 'string' && TANPA_ZONA.test(v) ? `${v.replace(' ', 'T')}Z` : v);

export function utcKan(baris, ...kolom) {
  return (baris || []).map((r) => {
    const hasil = { ...r };
    kolom.forEach((k) => { hasil[k] = sebagaiUtc(hasil[k]); });
    return hasil;
  });
}

// Tanggal 'YYYY-MM-DD' menurut waktu Jakarta.
export const tanggalWib = (v) => new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

// Menggeser tanggal 'YYYY-MM-DD' sejumlah hari.
export function geserHari(tanggal, hari) {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + hari);
  return d.toISOString().slice(0, 10);
}
