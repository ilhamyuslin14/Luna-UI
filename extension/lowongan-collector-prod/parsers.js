// Fungsi murni pengolah teks mentah dari halaman lowongan → kolom tabel
// `lowongan_eksternal`. Dipisah dari kode DOM supaya bisa diuji tanpa browser.

export const EMPLOYMENT_NORM = {
  'Full time': null,
  'Part time': 'Part Time',
  'Kontrak': 'Waktu Tertentu',
  'Magang': 'Magang',
  'Freelance': 'Freelance',
  'Temporer': 'Temporer',
};
export const EMPLOYMENT_OPTIONS = Object.keys(EMPLOYMENT_NORM);

const KODE_PREFIX = { jobstreet: 'JS', glints: 'GL', kitalulus: 'KL' };

export function jobIdFromUrl(url) {
  const m = String(url || '').match(/\/job\/(\d+)/);
  return m ? m[1] : null;
}

// URL lowongan yang bersih. Halaman detail penuh: /job/ID di path. Panel di
// samping daftar pencarian: ID diambil dari link di dalam panel (mis. tombol
// lamar), lalu dari parameter ?jobId= sebagai cadangan.
export function resolveJobUrl(tabUrl, hints = []) {
  let origin = 'https://id.jobstreet.com';
  let jobIdParam = null;
  try {
    const u = new URL(tabUrl);
    origin = u.origin;
    jobIdParam = u.searchParams.get('jobId');
  } catch { /* URL tab tidak valid */ }

  if (jobIdFromUrl(tabUrl)) return canonicalUrl(tabUrl);
  let id = null;
  for (const h of hints) { id = jobIdFromUrl(h); if (id) break; }
  if (!id && /^\d+$/.test(jobIdParam || '')) id = jobIdParam;
  return id ? `${origin}/id/job/${id}` : null;
}

export function canonicalUrl(url) {
  try {
    const u = new URL(url);
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return String(url || '');
  }
}

export function mapEmployment(text) {
  const t = String(text || '').toLowerCase();
  if (/part\s*time|paruh/.test(t)) return 'Part time';
  if (/full/.test(t)) return 'Full time';
  if (/magang|intern/.test(t)) return 'Magang';
  if (/freelance|lepas/.test(t)) return 'Freelance';
  if (/kontrak|temporer|contract/.test(t)) return 'Kontrak';
  if (/kasual|casual|liburan/.test(t)) return 'Temporer';
  return 'Full time';
}

// Angka gaji hanya diisi kalau jelas bulanan; selain itu disimpan sebagai teks
// supaya tidak salah dibandingkan di filter gaji.
export function parseSalary(text) {
  const t = String(text || '').trim();
  if (!t || /tidak ditampilkan/i.test(t)) return { min: null, max: null, text: null };

  const mult = /juta|\bjt\b/i.test(t) ? 1e6 : 1;
  // Urutan alternatif penting: ribuan ("5.000.000") → desimal ("4,5") → bulat.
  const nums = [...t.matchAll(/\d{1,3}(?:[.,]\d{3})+|\d+[.,]\d{1,2}(?!\d)|\d+/g)]
    .map(m => (/^\d{1,3}([.,]\d{3})+$/.test(m[0])
      ? parseInt(m[0].replace(/[.,]/g, ''), 10)
      : parseFloat(m[0].replace(',', '.'))))
    .map(n => Math.round(n < 1000 ? n * mult : n))
    .filter(n => n > 0);

  const monthly = /bulan|month/i.test(t);
  if (monthly && nums.length >= 1 && nums.length <= 2) {
    return {
      min: Math.min(...nums),
      max: nums.length === 2 ? Math.max(...nums) : null,
      text: null,
    };
  }
  return { min: null, max: null, text: t };
}

function ymd(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// "Diposting 3 hari yang lalu" → tanggal absolut (yyyy-mm-dd).
export function parsePosted(text, now = new Date()) {
  const t = String(text || '');
  const d = new Date(now);
  if (/hari ini|baru saja/i.test(t)) return ymd(d);
  const m = t.match(/(\d+)\s*\+?\s*(menit|jam|hari|minggu|bulan)/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const days = { menit: 0, jam: 0, hari: n, minggu: n * 7, bulan: n * 30 }[m[2].toLowerCase()];
  d.setDate(d.getDate() - days);
  return ymd(d);
}

export function buildRecord(raw, { source, url, now = new Date() }) {
  const id = raw.externalId || jobIdFromUrl(url);
  const salary = parseSalary(raw.salaryText);
  return {
    source,
    external_id: id,
    kode: `EXT-${KODE_PREFIX[source] || 'XX'}-${id}`,
    external_url: canonicalUrl(url),
    title: (raw.title || '').trim(),
    company_name: (raw.company || '').trim(),
    location: (raw.location || '').trim(),
    category: (raw.classification || '').trim(),
    employment_type_raw: mapEmployment(raw.workType),
    salary_min: salary.min,
    salary_max: salary.max,
    salary_text: salary.text,
    salary_raw: raw.salaryText || null,
    logo_url: raw.logoUrl || null,
    company_industry: (raw.companyIndustry || '').trim() || null,
    company_size: (raw.companySize || '').trim() || null,
    description: (raw.description || '').trim(),
    posted_at: raw.postedDate || parsePosted(raw.postedText, now) || ymd(now),
  };
}

// ── Syarat minimal dari isi lowongan (untuk minEducation / minExperience di lowongan_raw) ──
// Jenjang diurutkan dari terendah; yang dipakai adalah jenjang terendah yang disebut sebagai syarat.
const JENJANG = [
  ['SMP', /\b(smp|mts)\b/i],
  ['SMA/SMK', /\b(sma|smk|slta|ma|stm|high school|sederajat)\b/i],
  ['D1', /\bd-?1\b/i],
  ['D2', /\bd-?2\b/i],
  ['D3', /\bd-?3\b|\bdiploma\b|associate'?s? degree/i],
  ['D4', /\bd-?4\b/i],
  ['S1', /\bs-?1\b|\bsarjana\b|bachelor'?s?|\bstrata[ -]?1\b|undergraduate|\bbsc?\b/i],
  ['S2', /\bs-?2\b|\bmagister\b|master'?s? degree|\bmba\b/i],
  ['S3', /\bs-?3\b|\bdoktor(al)?\b|\bph\.?d\b/i],
];
const KONTEKS_PENDIDIKAN = /pendidikan|lulusan|minimal|min\.|minimum|education|degree|graduate|ijazah|jenjang|strata/i;

export function parseMinEducation(text) {
  // Titik pada "Min. D3" / "maks. 25" bukan akhir kalimat.
  const baris = String(text || '').split(/\n|•|·|;|(?<=\.)(?<!\b(?:[Mm]in|[Mm]aks|[Mm]ax|MIN)\.)\s+(?=[A-Z])/);
  let terendah = -1;
  for (const b of baris) {
    if (!KONTEKS_PENDIDIKAN.test(b) || b.length > 220) continue;
    JENJANG.forEach(([, re], i) => {
      if (re.test(b) && (terendah < 0 || i < terendah)) terendah = i;
    });
  }
  return terendah < 0 ? '' : JENJANG[terendah][0];
}

// Glints menampilkan syarat terstruktur di kepala halaman ("Minimal Sarjana (S1)", "1 - 3 tahun pengalaman").
export function syaratGlints(text) {
  const kepala = String(text || '').slice(0, 600);
  const peta = { SMP: 'SMP', 'SMA/SMK': 'SMA/SMK', 'Diploma (D1 - D4)': 'D1', 'Sarjana (S1)': 'S1', 'Magister (S2)': 'S2', 'Doktor (S3)': 'S3' };
  const edu = Object.keys(peta).find((k) => kepala.includes(`Minimal ${k}`));
  const exp = kepala.match(/(\d{1,2})\s*-\s*\d{1,2} tahun pengalaman/) || kepala.match(/Lebih dari (\d{1,2}) tahun pengalaman/);
  const nol = /kurang dari (setahun|1 tahun)|Fresh Graduate|Tidak berpengalaman/i.test(kepala);
  return { pendidikan: peta[edu] || '', pengalaman: exp ? exp[1] : nol ? '0' : '' };
}

// Tahun pengalaman minimal (teks angka, seperti nilai production). Fresh graduate tanpa angka → "0".
export function parseMinExperience(text) {
  // Batas usia ("usia minimal 20 tahun") bukan pengalaman: dibuang dulu.
  const t = String(text || '').replace(/(usia|umur|\bage\b)[^\n.;,]{0,30}?\d{1,2}(\s*(-|–|sampai|s\.?d\.?)\s*\d{1,2})?\s*(tahun|thn|th\b|years?)/gi, '');
  const pola = [
    /(?:pengalaman|experience|berpengalaman)(?!\s+(?:pelanggan|pengguna|customer|user|belanja))[^\n.\d]{0,25}?(\d{1,2})\s*(?:\+|-|–|sampai|s\.?d\.?)?\s*(?:\d{1,2}\s*)?(?:tahun|thn|th\b|years?|yrs?)/i,
    /(?:minimal|min\.?|minimum|at least|sekurang[- ]kurangnya)\s*(\d{1,2})\s*(?:\+\s*)?(?:tahun|thn|th\b|years?|yrs?)/i,
    /(\d{1,2})\s*(?:\+|-|–)?\s*(?:\d{1,2}\s*)?(?:tahun|thn|years?|yrs?)\s*(?:of\s+)?(?:pengalaman|experience|berpengalaman|relevant|work)/i,
  ];
  // Penyebutan pertama yang dipakai (biasanya syarat utama; angka berikutnya sering untuk peran lain).
  let pertama = null;
  for (const re of pola) {
    for (const m of t.matchAll(new RegExp(re.source, 'gi'))) {
      const n = parseInt(m[1], 10);
      // Di atas 15 tahun hampir pasti usia, bukan pengalaman.
      if (n <= 15 &&(!pertama || m.index < pertama.i)) pertama = { i: m.index, n };
    }
  }
  if (pertama) return String(pertama.n);
  if (/fresh\s*grad|lulusan baru|tanpa pengalaman|tidak (perlu|harus) berpengalaman|no experience/i.test(t)) return '0';
  return '';
}
