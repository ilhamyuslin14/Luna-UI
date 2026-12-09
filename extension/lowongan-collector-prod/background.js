// Service worker: satu-satunya tempat yang bicara ke Supabase. Content script di
// halaman lowongan hanya mengirim pesan ke sini.
//
// Versi PROD menulis ke antrean `lowongan_raw` production dengan format yang sama persis
// dengan scraper mereka (status `pending`). Worker production yang memindahkan ke tabel
// `lowongan` (ID JD…, pemilik, perapian data). Extension tidak pernah mengubah baris yang sudah ada.
import { api } from './api.js';
import { TABLE_NAME, SOURCE_TAG } from './config.js';
import { parseMinEducation, parseMinExperience, syaratGlints } from './parsers.js';

// URL lowongan persis seperti `url_normalized` production.
function urlNormal(record) {
  if (record.source === 'jobstreet') return `https://id.jobstreet.com/id/job/${record.external_id}`;
  return record.external_url;
}
// JobStreet punya dua bentuk lama di production (/id/job/ID dan /job/ID): keduanya dicek.
function urlVarian(record) {
  const u = urlNormal(record);
  return record.source === 'jobstreet' ? [u, `https://id.jobstreet.com/job/${record.external_id}`] : [u];
}
const HOST = { jobstreet: 'id.jobstreet.com', glints: 'glints.com', kitalulus: 'www.kitalulus.com' };

// Rumus content_hash production: djb2 (XOR) atas "judul|perusahaan|lokasi" huruf kecil, base36.
// Teruji cocok di 8.836 dari 8.837 baris lama dan semua baris pending.
export function contentHash(title, company, location) {
  const s = [title, company, location].map((v) => String(v ?? '').toLowerCase().trim()).join('|');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Label tipe kerja persis seperti yang dikirim scraper production. JobStreet memakai teks situsnya sendiri
// ("Kontrak/Temporer", "Kasual"); sumber lain memakai label umum yang juga dikenali worker.
const JOB_TYPE = {
  jobstreet: { 'Full time': 'Full time', 'Part time': 'Paruh waktu', Kontrak: 'Kontrak/Temporer', Temporer: 'Kasual' },
  lain: { 'Full time': 'Full time', 'Part time': 'Paruh waktu', Kontrak: 'Kontrak', Temporer: 'Kontrak/Temporer', Magang: 'Magang', Freelance: 'Freelance' },
};
const jobType = (source, v) => (JOB_TYPE[source] || JOB_TYPE.lain)[v] || JOB_TYPE.lain[v] || v || '';
// Jumlah karyawan tanpa kata "employees"/"karyawan", seperti scraper production ("51-100", "101-1,000").
const ukuran = (v) => String(v || '').replace(/s*(employees|karyawan)s*$/i, '').trim();

// Ringkasan baris lowongan_raw untuk panel: kode = ID JD… kalau sudah terbit, selain itu statusnya.
const ringkas = (r) => r && {
  kode: r.promoted_lowongan_id || (r.status === 'pending' ? 'antrean' : r.status === 'rejected' ? `ditolak: ${r.reject_reason || '-'}` : r.status),
  status: r.status === 'clean' ? 'aktif' : r.status,
  updated_at: r.created_at,
};

const enc = (s) => encodeURIComponent(String(s));
const inList = (arr) => `(${arr.map((v) => `"${String(v).replace(/["\\]/g, '')}"`).join(',')})`;

// Sudah ada di production (URL sama), atau isi sama (judul + perusahaan + lokasi): worker akan menolaknya sebagai duplikat.
async function lookup(record) {
  const kolom = 'select=status,promoted_lowongan_id,reject_reason,created_at,url_normalized';
  const sama = await api(`${TABLE_NAME}?${kolom}&url_normalized=in.${enc(inList(urlVarian(record)))}&limit=1`);
  if (sama?.length) {
    const existing = ringkas(sama[0]);
    return { existing, similar: [] };
  }
  const hash = contentHash(record.title, record.company_name, record.location);
  const mirip = await api(`${TABLE_NAME}?${kolom}&content_hash=eq.${enc(hash)}&status=neq.rejected&limit=3`);
  return { existing: null, similar: (mirip || []).map(ringkas) };
}

// Dari sekumpulan ID lowongan, mana yang sudah ada (mode otomatis: yang sudah ada tidak perlu diklik).
async function exists(source, ids) {
  const bersih = (ids || []).map((i) => String(i).replace(/[^0-9a-zA-Z-]/g, '')).filter(Boolean);
  if (!bersih.length) return { ids: [] };
  // URL diakhiri ID (Glints: …/slug/UUID, KitaLulus: …/detail/slug, JobStreet: …/job/ID).
  const or = bersih.map((id) => `url_normalized.like.*/${id}`).join(',');
  const rows = await api(`${TABLE_NAME}?select=url_normalized&or=(${or})`);
  const ada = new Set((rows || []).map((r) => r.url_normalized.split('/').pop()));
  return { ids: bersih.filter((id) => ada.has(id)) };
}

// Baris lowongan_raw, persis bentuk kiriman scraper production.
function toRaw(record, submittedBy) {
  const syarat = record.source === 'glints' ? syaratGlints(record.page_text) : {};
  const job = {
    title: record.title || '',
    salary: record.salary_raw || '',
    company: record.company_name || '',
    jobType: jobType(record.source, record.employment_type_raw),
    isRemote: /remote|wfh|dari rumah/i.test(record.location || ''),
    location: record.location || '',
    postedDate: record.posted_date || '',
    companyLogo: record.logo_url || '',
    companySize: ukuran(record.company_size),
    description: record.description || '',
    jobCategory: record.category || '',
    // Scraper production selalu mengosongkan dua kolom ini; kita isi dari syarat di deskripsi.
    minEducation: syarat.pendidikan || parseMinEducation(record.description),
    minExperience: syarat.pengalaman || parseMinExperience(record.description),
    companyIndustry: record.company_industry || '',
  };
  return {
    url: record.page_url || urlNormal(record),
    url_normalized: urlNormal(record),
    source_host: HOST[record.source] || new URL(urlNormal(record)).host,
    page_text: record.page_text || [job.title, job.company, job.location, job.description].join('\n'),
    json_ld: record.json_ld || null,
    submitted_by: submittedBy,
    status: 'pending',
    content_hash: contentHash(job.title, job.company, job.location),
    raw_cleaned: { job, _source: SOURCE_TAG },
  };
}

// Simpan = masukkan ke antrean. Yang sudah ada atau isinya sama tidak dikirim lagi.
// Email pengirim dari popup. Wajib diisi: production selalu mencatat email di submitted_by.
export const EMAIL_VALID = /^[^s@]+@[^s@]+.[^s@]+$/;
async function emailPengirim() {
  const { submitterEmail } = await chrome.storage.local.get('submitterEmail');
  if (!submitterEmail || !EMAIL_VALID.test(submitterEmail)) {
    throw new Error('Email pengirim belum diisi. Klik ikon extension Luna Collector, isi email, lalu coba lagi.');
  }
  return submitterEmail;
}

async function save(record) {
  const submittedBy = await emailPengirim();
  const { existing, similar } = await lookup(record);
  if (existing) return { skipped: 'ada', existing, similar };
  if (similar.length) return { skipped: 'mirip', existing: null, similar };
  try {
    await api(TABLE_NAME, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: [toRaw(record, submittedBy)] });
  } catch (e) {
    // Didahului kiriman lain di sela pengecekan: URL sudah ada.
    if (/duplicate key|23505/i.test(e.message)) return { skipped: 'ada', existing: { kode: 'antrean' }, similar: [] };
    throw e;
  }
  return { queued: true, similar: [] };
}

// Pintasan keyboard (manifest.commands) diteruskan ke tab yang sedang aktif.
chrome.commands.onCommand.addListener(async (name) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) chrome.tabs.sendMessage(tab.id, { type: 'command', name }).catch(() => { /* tab bukan situs lowongan */ });
});

async function shortcuts() {
  const all = await chrome.commands.getAll();
  return { shortcuts: Object.fromEntries(all.filter(c => c.name && !c.name.startsWith('_')).map(c => [c.name, c.shortcut || ''])) };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const run = msg?.type === 'lookup' ? lookup(msg.record)
    : msg?.type === 'save' ? save(msg.record)
      : msg?.type === 'exists' ? exists(msg.source, msg.ids)
        : msg?.type === 'shortcuts' ? shortcuts()
        : Promise.reject(new Error('Pesan tidak dikenal.'));
  run.then((data) => sendResponse({ ok: true, ...data }))
    .catch((e) => sendResponse({ ok: false, error: e.message || 'Terjadi kesalahan.' }));
  return true; // balasan dikirim asinkron
});
