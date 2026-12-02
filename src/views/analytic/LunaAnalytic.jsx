import React, { useState, useEffect, useMemo } from 'react';
import { supabaseProd } from '../../config/supabaseProduction.js';
import RincianLowongan from './RincianLowongan.jsx';
import TrenLowongan from './TrenLowongan.jsx';
import DaftarLowongan from './DaftarLowongan.jsx';
import { utcKan, tanggalWib } from './waktu.js';
import '../../../css/analytic/analytic.css';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';

// Supabase membatasi satu permintaan pada 1.000 baris, jadi tabel dibaca per halaman sampai habis.
// buatQuery harus mengembalikan query baru dengan urutan yang stabil.
async function ambilSemua(buatQuery) {
  const UKURAN = 1000;
  const rows = [];
  for (let awal = 0; ; awal += UKURAN) {
    const { data, error } = await buatQuery().range(awal, awal + UKURAN - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (data.length < UKURAN) return { data: rows, error: null };
  }
}

// Status kembali recruiter, hanya dari last_login_at terhadap tanggal daftar (WIB):
//   sudah login lagi setelah hari daftar -> menurut berapa hari lalu login terakhirnya
//   belum login lagi setelah hari daftar -> menurut berapa hari lalu dia daftar (makin lama makin besar kemungkinan lupa)
// Nilai segmen_retensi dipakai untuk filter, warna, dan urutan; label panjang hanya untuk tampilan.
const LABEL_RETENSI = {
  'Aktif': 'Aktif (login 7 hari terakhir)',
  'Mulai menjauh': 'Mulai menjauh (login 8-30 hari lalu)',
  'Lama tidak kembali': 'Lama tidak kembali (login > 30 hari lalu)',
  'Baru daftar': 'Baru daftar (<= 7 hari, belum login lagi)',
  'Belum kembali': 'Belum kembali (daftar 8-30 hari lalu)',
  'Kemungkinan lupa': 'Kemungkinan lupa (daftar > 30 hari lalu, belum login lagi)',
};
const URUTAN_RETENSI = Object.keys(LABEL_RETENSI);
const hariWib = (v) => Math.round((Date.parse(tanggalWib(new Date())) - Date.parse(tanggalWib(v))) / 86400000);
const teksHari = (n) => (n <= 0 ? 'hari ini' : `${n} hari lalu`);

export default function LunaAnalytic({ navigate, isEmbedded }) {
  const [data, setData] = useState([]);
  const [lowonganLuna, setLowonganLuna] = useState([]); // semua lowongan buatan Luna, untuk tren posisi dan daftar lowongan
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedChannel, setSelectedChannel] = useState('ALL');
  const [selectedDevice, setSelectedDevice] = useState('ALL');
  const [selectedRetention, setSelectedRetention] = useState('ALL');
  const [datePreset, setDatePreset] = useState('first_release'); // 'all', 'first_release', 'today', 'this_week', 'this_month', 'custom'
  const [startDate, setStartDate] = useState('2026-08-01');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState('newest'); // 'newest', 'jobs_desc', 'candidates_desc', 'active_first'
  const [sortColumn, setSortColumn] = useState('tanggal_daftar');
  const [sortDirection, setSortDirection] = useState('desc'); // 'asc' or 'desc'
  const [activeUserDetail, setActiveUserDetail] = useState(null);

  // Advanced Query Builder Filter States (GA4 / SQL style)
  const [showAdvancedFilter, setShowAdvancedFilter] = useState(false);
  const [filterConjunction, setFilterConjunction] = useState('AND'); // 'AND' | 'OR'
  const [customRules, setCustomRules] = useState([]);
  const [applyToCharts, setApplyToCharts] = useState(true);

  // Available Dimensions / Columns for Advanced Query Filter
  const FILTER_COLUMNS = [
    { key: 'nama_pengguna', label: 'Nama Pengguna', type: 'text' },
    { key: 'nama_perusahaan', label: 'Nama Perusahaan', type: 'text' },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'no_kontak', label: 'Nomor WhatsApp / HP', type: 'text' },
    { key: 'kota', label: 'Domisili / Kota', type: 'text' },
    { key: 'industri', label: 'Sektor Industri', type: 'text' },
    { key: 'jabatan', label: 'Jabatan Recruiter', type: 'text' },
    { key: 'channel_akuisisi', label: 'Channel Akuisisi (UTM)', type: 'text' },
    { key: 'kategori_perangkat', label: 'Kategori Perangkat', type: 'text' },
    { key: 'sistem_operasi', label: 'Sistem Operasi', type: 'text' },
    { key: 'segmen_retensi', label: 'Status Retensi', type: 'text' },
    { key: 'total_lowongan_asli', label: 'Total Lowongan Asli', type: 'number' },
    { key: 'lowongan_terbit_asli', label: 'Lowongan Terbit Asli', type: 'number' },
    { key: 'total_kandidat', label: 'Total Kandidat Riil', type: 'number' },
    { key: 'umur_akun_hari', label: 'Umur Akun (Hari)', type: 'number' }
  ];

  const TEXT_OPERATORS = [
    { key: 'contains', label: 'Berisi (Contains)' },
    { key: 'not_contains', label: 'Tidak Berisi (Does not contain)' },
    { key: 'equals', label: 'Sama Persis (Exact match)' },
    { key: 'not_equals', label: 'Tidak Sama Dengan (!=)' },
    { key: 'starts_with', label: 'Diawali Dengan (Starts with)' },
    { key: 'ends_with', label: 'Diakhiri Dengan (Ends with)' },
    { key: 'is_empty', label: 'Kosong / Belum Diisi (Is empty)' },
    { key: 'is_not_empty', label: 'Ada Isinya (Is not empty)' }
  ];

  const NUMBER_OPERATORS = [
    { key: 'equals', label: '= Sama Dengan' },
    { key: 'not_equals', label: '!= Tidak Sama Dengan' },
    { key: 'greater_than', label: '> Lebih Dari' },
    { key: 'greater_or_equal', label: '>= Lebih Dari Sama Dengan' },
    { key: 'less_than', label: '< Kurang Dari' },
    { key: 'less_or_equal', label: '<= Kurang Dari Sama Dengan' },
    { key: 'is_zero', label: '= 0 (Nol / Belum Ada)' },
    { key: 'is_not_zero', label: '> 0 (Ada Data)' }
  ];

  // Helper to evaluate a single rule on an item
  const evaluateCustomRule = (item, rule) => {
    const colDef = FILTER_COLUMNS.find((c) => c.key === rule.column) || { type: 'text' };
    const rawVal = item[rule.column];

    if (colDef.type === 'number') {
      const numVal = Number(rawVal) || 0;
      const targetNum = Number(rule.value) || 0;

      switch (rule.operator) {
        case 'equals': return numVal === targetNum;
        case 'not_equals': return numVal !== targetNum;
        case 'greater_than': return numVal > targetNum;
        case 'greater_or_equal': return numVal >= targetNum;
        case 'less_than': return numVal < targetNum;
        case 'less_or_equal': return numVal <= targetNum;
        case 'is_zero': return numVal === 0;
        case 'is_not_zero': return numVal > 0;
        default: return true;
      }
    } else {
      // String / Text evaluation
      const strVal = (rawVal || '').toString().trim().toLowerCase();
      const targetStr = (rule.value || '').toString().trim().toLowerCase();
      const isEmpty = !rawVal || strVal === '' || strVal === '-' || strVal === 'belum ditentukan';

      switch (rule.operator) {
        case 'contains':
          return !targetStr ? true : strVal.includes(targetStr);
        case 'not_contains':
          return !targetStr ? true : !strVal.includes(targetStr);
        case 'equals':
          return strVal === targetStr;
        case 'not_equals':
          return strVal !== targetStr;
        case 'starts_with':
          return strVal.startsWith(targetStr);
        case 'ends_with':
          return strVal.endsWith(targetStr);
        case 'is_empty':
          return isEmpty;
        case 'is_not_empty':
          return !isEmpty;
        default:
          return true;
      }
    }
  };

  // Helper to evaluate all active custom rules
  const matchesCustomFilter = (item) => {
    if (!customRules || customRules.length === 0) return true;

    if (filterConjunction === 'AND') {
      return customRules.every((rule) => evaluateCustomRule(item, rule));
    } else {
      // OR conjunction
      return customRules.some((rule) => evaluateCustomRule(item, rule));
    }
  };

  // Add a new empty rule
  const handleAddRule = () => {
    const newRule = {
      id: Date.now().toString(),
      column: 'nama_perusahaan',
      operator: 'contains',
      value: ''
    };
    setCustomRules([...customRules, newRule]);
    setShowAdvancedFilter(true);
  };

  // Update a specific rule
  const handleUpdateRule = (ruleId, field, value) => {
    setCustomRules((prev) =>
      prev.map((r) => {
        if (r.id !== ruleId) return r;
        const updated = { ...r, [field]: value };
        // If column changed, reset operator and value appropriately
        if (field === 'column') {
          const colDef = FILTER_COLUMNS.find((c) => c.key === value);
          updated.operator = colDef?.type === 'number' ? 'greater_than' : 'contains';
          updated.value = '';
        }
        return updated;
      })
    );
  };

  // Remove a specific rule
  const handleRemoveRule = (ruleId) => {
    setCustomRules((prev) => prev.filter((r) => r.id !== ruleId));
  };

  // Clear all rules
  const handleResetRules = () => {
    setCustomRules([]);
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Tarik tabel-tabel data produksi langsung secara paralel tanpa bergantung pada DB View
      const [
        usersRes,
        orgsRes,
        utmRes,
        jobsRes,
        candsRes
      ] = await Promise.all([
        // 1. live_users
        ambilSemua(() => supabaseProd
          .from('live_users')
          .select('id, nama, email, no_hp, whatsapp_number, jabatan, oauth_provider, luna_reference_from, organization_id, nama_perusahaan, industri, jumlah_karyawan, lokasi, is_deleted, created_at, last_login_at')
          .eq('is_deleted', false)
          .order('id')),

        // 2. organizations
        ambilSemua(() => supabaseProd
          .from('organizations')
          .select('id, company_name, company_industry, company_size, business_type, founded_year, location_city, location_address, office_address, website_url, social_instagram, social_linkedin')
          .order('id')),

        // 3. utm_tracking (hanya user_type = live)
        ambilSemua(() => supabaseProd
          .from('utm_tracking')
          .select('user_id, user_device, referrer, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, created_at')
          .eq('user_type', 'live')
          .order('created_at', { ascending: true })
          .order('user_id')),

        // 4. lowongan (termasuk yang diarsipkan: pelamarnya tetap dihitung)
        ambilSemua(() => supabaseProd
          .from('lowongan')
          .select('id, user_id, nama_jabatan, status, is_published, created_by_ai, jumlah_rekrut, is_archived, source_host, page_views, created_at, lokasi, upah_minimum, upah_maksimum')
          .order('id')),

        // 5. luna_candidates_lowongan (pelamar per lowongan). Tabel luna_candidates tidak lagi bisa
        //    dibaca dengan anon key (mengembalikan 0 baris tanpa error).
        ambilSemua(() => supabaseProd
          .from('luna_candidates_lowongan')
          .select('id, candidate_id, lowongan_id, created_at')
          .order('id'))
      ]);

      const gagal = [usersRes, orgsRes, utmRes, jobsRes, candsRes].find(r => r.error);
      if (gagal) throw gagal.error;

      const rawUsers = utcKan(usersRes.data, 'created_at', 'last_login_at');
      const orgs = orgsRes.data || [];
      const utmRows = utmRes.data || [];
      const jobs = utcKan(jobsRes.data, 'created_at');
      const cands = utcKan(candsRes.data, 'created_at');

      // Map organizations by id
      const orgMap = new Map();
      orgs.forEach(o => orgMap.set(Number(o.id), o));

      // Map utm (ambil jejak paling awal per user_id)
      const utmMap = new Map();
      utmRows.forEach(u => {
        const uid = Number(u.user_id);
        if (uid > 0 && !utmMap.has(uid)) {
          utmMap.set(uid, u);
        }
      });

      // Agregasi lowongan asli per user_id (bukan Contoh - %)
      const jobMap = new Map();
      jobs.forEach(j => {
        if (j.is_archived !== false) return;
        const title = (j.nama_jabatan || '').toLowerCase();
        if (title.startsWith('contoh -')) return;

        const uid = Number(j.user_id);
        if (!jobMap.has(uid)) {
          jobMap.set(uid, {
            total_lowongan_asli: 0,
            lowongan_aktif_asli: 0,
            lowongan_terbit_asli: 0,
            lowongan_via_ai: 0,
            total_kuota_rekrut: 0,
            lowongan_impor: 0,
            lowongan_impor_terbit: 0
          });
        }
        const m = jobMap.get(uid);
        // Lowongan hasil impor job portal (punya sumber luar) dihitung terpisah dari lowongan buatan Luna.
        if (j.source_host) {
          m.lowongan_impor += 1;
          if (j.is_published === true) m.lowongan_impor_terbit += 1;
          return;
        }
        m.total_lowongan_asli += 1;
        if ((j.status || '').toLowerCase() === 'aktif') m.lowongan_aktif_asli += 1;
        if (j.is_published === true) m.lowongan_terbit_asli += 1;
        if (j.created_by_ai === true) m.lowongan_via_ai += 1;
        m.total_kuota_rekrut += (Number(j.jumlah_rekrut) || 0);
      });

      // Agregasi pelamar per pemilik lowongan (di luar lowongan contoh). Satu orang yang melamar
      // ke beberapa lowongan milik recruiter yang sama dihitung sekali.
      const jobById = new Map(jobs.map(j => [String(j.id), j]));
      const candUserSetMap = new Map();
      cands.forEach(c => {
        const job = jobById.get(String(c.lowongan_id));
        if (!job || (job.nama_jabatan || '').toLowerCase().startsWith('contoh -')) return;
        const uid = String(job.user_id);
        if (!candUserSetMap.has(uid)) candUserSetMap.set(uid, new Set());
        candUserSetMap.get(uid).add(String(c.candidate_id));
      });

      // Filter anti-tester & susun dataset analitik
      const filteredUsers = rawUsers.filter(u => {
        const email = (u.email || '').toLowerCase();
        const nama = (u.nama || '').toLowerCase();
        const org = orgMap.get(Number(u.organization_id));
        const comp = (org?.company_name || u.nama_perusahaan || '').toLowerCase();

        const isTesterEmail = 
          email.endsWith('@murkstar.com') ||
          email.endsWith('@mailinator.com') ||
          email.endsWith('@fidhost.com') ||
          email.endsWith('@neowd.com') ||
          email.endsWith('@prorises.com') ||
          email.endsWith('@soppat.com') ||
          email.includes('test');

        const isTesterNama = nama.includes('test');
        const isTesterComp = comp.includes('test') || comp.includes('slythrn') || comp.includes('404 not found');

        return !isTesterEmail && !isTesterNama && !isTesterComp;
      });

      const now = new Date();
      const compiledRows = filteredUsers.map(u => {
        const org = orgMap.get(Number(u.organization_id));
        const utm = utmMap.get(Number(u.id));
        const jm = jobMap.get(Number(u.id)) || {
          total_lowongan_asli: 0,
          lowongan_aktif_asli: 0,
          lowongan_terbit_asli: 0,
          lowongan_via_ai: 0,
          total_kuota_rekrut: 0,
          lowongan_impor: 0,
          lowongan_impor_terbit: 0
        };

        // Pelamar pada lowongan milik recruiter ini
        const total_kandidat = candUserSetMap.get(String(u.id))?.size || 0;

        // Klasifikasi Perangkat & OS
        const dev = (utm?.user_device || '').toLowerCase();
        let kategori_perangkat = 'Unknown / Direct';
        if (dev.includes('mobile') || dev.includes('android') || dev.includes('iphone')) kategori_perangkat = 'Mobile';
        else if (dev.includes('tablet') || dev.includes('ipad')) kategori_perangkat = 'Tablet';
        else if (dev.includes('windows') || dev.includes('macintosh') || dev.includes('linux')) kategori_perangkat = 'Desktop';

        let sistem_operasi = '-';
        if (dev.includes('windows')) sistem_operasi = 'Windows';
        else if (dev.includes('android')) sistem_operasi = 'Android';
        else if (dev.includes('iphone') || dev.includes('ipad')) sistem_operasi = 'iOS';
        else if (dev.includes('macintosh')) sistem_operasi = 'macOS';
        else if (dev.includes('linux')) sistem_operasi = 'Linux';

        // Channel Akuisisi
        let channel_akuisisi = 'Direct / Organic';
        if (utm?.gclid || (utm?.utm_source || '').toLowerCase().includes('google')) {
          channel_akuisisi = 'Google Ads (Paid Search)';
        } else if (
          utm?.fbclid ||
          (utm?.utm_source || '').toLowerCase().includes('meta') ||
          (utm?.utm_source || '').toLowerCase().includes('facebook') ||
          (utm?.utm_source || '').toLowerCase().includes('instagram')
        ) {
          channel_akuisisi = 'Meta Ads (Paid Social)';
        } else if (utm?.utm_source) {
          channel_akuisisi = utm.utm_source;
        }

        // Umur akun dan status kembali (hanya dari last_login_at)
        const createdAtDate = u.created_at ? new Date(u.created_at) : now;
        const umur_akun_hari = hariWib(createdAtDate);
        const sudah_kembali = !!u.last_login_at && tanggalWib(u.last_login_at) > tanggalWib(createdAtDate);
        const hari_sejak_login = sudah_kembali ? hariWib(u.last_login_at) : null;
        let segmen_retensi;
        if (sudah_kembali) segmen_retensi = hari_sejak_login <= 7 ? 'Aktif' : hari_sejak_login <= 30 ? 'Mulai menjauh' : 'Lama tidak kembali';
        else segmen_retensi = umur_akun_hari <= 7 ? 'Baru daftar' : umur_akun_hari <= 30 ? 'Belum kembali' : 'Kemungkinan lupa';

        return {
          user_id: u.id,
          nama_pengguna: u.nama || '-',
          email: u.email || '-',
          no_kontak: u.no_hp || u.whatsapp_number || '-',
          jabatan: u.jabatan || '-',
          metode_login: u.oauth_provider || 'email_password',
          sumber_info_kuesioner: u.luna_reference_from || '-',

          organization_id: u.organization_id,
          company_id: u.organization_id,
          nama_perusahaan: org?.company_name || u.nama_perusahaan || '-',
          industri: org?.company_industry || u.industri || '-',
          ukuran_perusahaan: org?.company_size || u.jumlah_karyawan || '-',
          tipe_bisnis: org?.business_type || '-',
          tahun_berdiri: org?.founded_year || null,
          kota: org?.location_city || u.lokasi || '-',
          alamat_kantor: org?.location_address || org?.office_address || '-',
          website_url: org?.website_url || '-',
          instagram: org?.social_instagram || '-',
          linkedin: org?.social_linkedin || '-',

          kategori_perangkat,
          sistem_operasi,

          channel_akuisisi,
          kampanye_iklan: utm?.utm_campaign || '-',
          materi_iklan: utm?.utm_content || '-',
          kata_kunci_iklan: utm?.utm_term || '-',

          total_lowongan_asli: jm.total_lowongan_asli,
          lowongan_aktif_asli: jm.lowongan_aktif_asli,
          lowongan_terbit_asli: jm.lowongan_terbit_asli,
          lowongan_via_ai: jm.lowongan_via_ai,
          total_kuota_rekrut: jm.total_kuota_rekrut,
          lowongan_impor: jm.lowongan_impor,
          lowongan_impor_terbit: jm.lowongan_impor_terbit,

          total_kandidat,
          total_pelamar_asli: total_kandidat,

          tanggal_daftar: u.created_at,
          umur_akun_hari,
          terakhir_login: u.last_login_at,
          sudah_kembali,
          hari_sejak_login,
          segmen_retensi
        };
      });

      // Urutkan default: tanggal daftar terbaru
      compiledRows.sort((a, b) => new Date(b.tanggal_daftar) - new Date(a.tanggal_daftar));

      setData(compiledRows);

      // Waktu melamar per lowongan; satu orang dihitung sekali per lowongan.
      const lamaranPerJob = new Map();
      cands.forEach(c => {
        const key = String(c.lowongan_id);
        if (!lamaranPerJob.has(key)) lamaranPerJob.set(key, new Map());
        lamaranPerJob.get(key).set(String(c.candidate_id), c.created_at);
      });
      const perusahaanByUser = new Map(compiledRows.map(r => [Number(r.user_id), r.nama_perusahaan]));
      setLowonganLuna(jobs
        .filter(j => !j.source_host
          && !(j.nama_jabatan || '').toLowerCase().startsWith('contoh -')
          && perusahaanByUser.has(Number(j.user_id)))
        .map(j => ({
          id: j.id,
          user_id: Number(j.user_id),
          judul: j.nama_jabatan || '',
          perusahaan: perusahaanByUser.get(Number(j.user_id)),
          dilihat: j.page_views || 0,
          dibuat: j.created_at,
          terbit: j.is_published === true,
          arsip: j.is_archived !== false,
          lokasi: j.lokasi || '',
          gajiMin: j.upah_minimum || 0,
          gajiMaks: j.upah_maksimum || 0,
          pelamar: [...(lamaranPerJob.get(String(j.id))?.values() || [])],
        })));
    } catch (err) {
      console.error('Error fetching analytics:', err);
      setError(err.message || 'Gagal memuat data analitik dari DB Production');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Handle clickable column header sorting (3 states: desc -> asc -> default/deselect)
  const handleSortHeader = (columnKey) => {
    if (sortColumn === columnKey) {
      if (sortDirection === 'desc') {
        setSortDirection('asc');
      } else if (sortDirection === 'asc') {
        // Deselect / Reset to default
        setSortColumn('tanggal_daftar');
        setSortDirection('desc');
        setSortBy('newest');
      }
    } else {
      setSortColumn(columnKey);
      setSortDirection('desc');
      if (columnKey === 'total_lowongan_asli') setSortBy('jobs_desc');
      else if (columnKey === 'total_kandidat') setSortBy('candidates_desc');
      else if (columnKey === 'segmen_retensi') setSortBy('active_first');
      else setSortBy('custom');
    }
  };

  // Synchronize dropdown sort with column sort
  const handleDropdownSortChange = (val) => {
    setSortBy(val);
    if (val === 'newest') {
      setSortColumn('tanggal_daftar');
      setSortDirection('desc');
    } else if (val === 'jobs_desc') {
      setSortColumn('total_lowongan_asli');
      setSortDirection('desc');
    } else if (val === 'candidates_desc') {
      setSortColumn('total_kandidat');
      setSortDirection('desc');
    } else if (val === 'active_first') {
      setSortColumn('segmen_retensi');
      setSortDirection('asc'); // Active starts with A, so asc puts Active first
    }
  };

  // Handle Date Preset Changes
  const handleDatePresetChange = (preset) => {
    setDatePreset(preset);
    const today = new Date();
    const formatDate = (d) => tanggalWib(d);

    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'first_release') {
      setStartDate('2026-08-01');
      setEndDate('');
    } else if (preset === 'today') {
      const todayStr = formatDate(today);
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'this_week') {
      const day = today.getDay(); // 0 is Sunday
      const diff = today.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(today.setDate(diff));
      setStartDate(formatDate(monday));
      setEndDate(formatDate(new Date()));
    } else if (preset === 'this_month') {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(formatDate(firstDay));
      setEndDate(formatDate(new Date()));
    }
  };

  // Filtered and Sorted dataset (for Table)
  const processedData = useMemo(() => {
    // 1. Filter
    const filtered = data.filter((item) => {
      const matchSearch =
        !search ||
        (item.nama_pengguna && item.nama_pengguna.toLowerCase().includes(search.toLowerCase())) ||
        (item.email && item.email.toLowerCase().includes(search.toLowerCase())) ||
        (item.no_kontak && item.no_kontak.toLowerCase().includes(search.toLowerCase())) ||
        (item.nama_perusahaan && item.nama_perusahaan.toLowerCase().includes(search.toLowerCase())) ||
        (item.kota && item.kota.toLowerCase().includes(search.toLowerCase())) ||
        (item.industri && item.industri.toLowerCase().includes(search.toLowerCase()));

      const matchChannel =
        selectedChannel === 'ALL' || item.channel_akuisisi.startsWith(selectedChannel);
      const matchDevice =
        selectedDevice === 'ALL' || item.kategori_perangkat === selectedDevice;
      const matchRetention =
        selectedRetention === 'ALL' || item.segmen_retensi === selectedRetention;

      // Date Range Match
      let matchDate = true;
      if (item.tanggal_daftar) {
        const itemDateStr = tanggalWib(item.tanggal_daftar);
        if (startDate && itemDateStr < startDate) matchDate = false;
        if (endDate && itemDateStr > endDate) matchDate = false;
      }

      // Advanced Custom Query Filter Match
      const matchCustom = matchesCustomFilter(item);

      return matchSearch && matchChannel && matchDevice && matchRetention && matchDate && matchCustom;
    });

    // 2. Sort
    return [...filtered].sort((a, b) => {
      let valA = a[sortColumn];
      let valB = b[sortColumn];

      // Custom priority for retention status
      if (sortColumn === 'segmen_retensi') {
        const rankA = URUTAN_RETENSI.indexOf(valA) + 1 || 99;
        const rankB = URUTAN_RETENSI.indexOf(valB) + 1 || 99;
        return sortDirection === 'asc' ? rankA - rankB : rankB - rankA;
      }

      // Numeric comparison
      if (typeof valA === 'number' || typeof valB === 'number') {
        valA = Number(valA) || 0;
        valB = Number(valB) || 0;
        return sortDirection === 'asc' ? valA - valB : valB - valA;
      }

      // String or Date comparison
      valA = (valA || '').toString().toLowerCase();
      valB = (valB || '').toString().toLowerCase();
      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [data, search, selectedChannel, selectedDevice, selectedRetention, startDate, endDate, sortColumn, sortDirection, customRules, filterConjunction]);

  // Dataset filtered strictly by Date Range (Periode Pendaftaran) - Basis angka total recruiter periode
  const periodData = useMemo(() => {
    return data.filter((item) => {
      if (item.tanggal_daftar) {
        const itemDateStr = tanggalWib(item.tanggal_daftar);
        if (startDate && itemDateStr < startDate) return false;
        if (endDate && itemDateStr > endDate) return false;
      }
      return true;
    });
  }, [data, startDate, endDate]);

  const periodTotalRecruiters = periodData.length;

  // Dataset filtered by Date Range (and optionally Advanced Query Filter) for Top Metrics & Charts
  const dateFilteredData = useMemo(() => {
    return periodData.filter((item) => {
      if (applyToCharts) {
        return matchesCustomFilter(item);
      }
      return true;
    });
  }, [periodData, customRules, filterConjunction, applyToCharts]);

  // Aggregate Top Metrics (Reflects selected Date Range)
  const metrics = useMemo(() => {
    const totalRecruiters = dateFilteredData.length;
    const totalPublishedJobs = dateFilteredData.reduce((acc, curr) => acc + (curr.lowongan_terbit_asli || 0), 0);
    const totalCompanyCandidates = dateFilteredData.reduce((acc, curr) => acc + (curr.total_kandidat || 0), 0);
    const activeUsers = dateFilteredData.filter((item) => item.segmen_retensi === 'Aktif').length;
    const activeRate = totalRecruiters > 0 ? Math.round((activeUsers / totalRecruiters) * 100) : 0;

    // Drop out: belum login lagi sejak daftar. Hanya akun yang daftar lebih dari 7 hari lalu yang dinilai,
    // karena akun yang lebih baru belum sempat kembali.
    const layak = dateFilteredData.filter((item) => item.umur_akun_hari > 7);
    const dropOffUsers = layak.filter((item) => !item.sudah_kembali).length;
    const dropOffLupa = layak.filter((item) => !item.sudah_kembali && item.umur_akun_hari > 30).length;
    const dropOffRate = layak.length > 0 ? Math.round((dropOffUsers / layak.length) * 100) : 0;

    const totalImportedJobs = dateFilteredData.reduce((acc, curr) => acc + (curr.lowongan_impor_terbit || 0), 0);

    return { totalImportedJobs, totalRecruiters, totalPublishedJobs, totalCompanyCandidates, activeUsers, activeRate, dropOffUsers, dropOffLupa, dropOffEligible: layak.length, dropOffRate };
  }, [dateFilteredData]);

  // Tren posisi mengikuti recruiter yang lolos filter di atas
  const trenLowongan = useMemo(() => {
    const ids = new Set(dateFilteredData.map((item) => Number(item.user_id)));
    return lowonganLuna.filter((j) => j.terbit && !j.arsip && ids.has(j.user_id));
  }, [lowonganLuna, dateFilteredData]);

  // Chart: Acquisition Channel Breakdown
  const channelChartData = useMemo(() => {
    const counts = {};
    dateFilteredData.forEach((item) => {
      const ch = item.channel_akuisisi || 'Other';
      counts[ch] = (counts[ch] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [dateFilteredData]);

  // Chart: Device Preference Breakdown
  const deviceChartData = useMemo(() => {
    const counts = {};
    dateFilteredData.forEach((item) => {
      const dev = item.kategori_perangkat || 'Other';
      counts[dev] = (counts[dev] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [dateFilteredData]);

  // Chart: Top Industries
  const industryChartData = useMemo(() => {
    const counts = {};
    dateFilteredData.forEach((item) => {
      const ind = item.industri && item.industri !== '-' ? item.industri : 'Belum Ditentukan';
      counts[ind] = (counts[ind] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [dateFilteredData]);

  // Chart 1: City / Kota Distribution (Top Cities)
  const cityChartData = useMemo(() => {
    const counts = {};
    dateFilteredData.forEach((item) => {
      let city = item.kota && item.kota !== '-' ? item.kota.trim() : 'Belum Ditentukan';
      // Clean long addresses to readable city names if needed
      if (city.includes('Jakarta') || city.includes('Setiabudi')) city = 'Jakarta';
      else if (city.toLowerCase().includes('sidoarjo')) city = 'Sidoarjo';
      else if (city.toLowerCase().includes('bekasi')) city = 'Bekasi';
      else if (city.toLowerCase().includes('bogor')) city = 'Bogor';
      else if (city.toLowerCase().includes('bandung')) city = 'Bandung';
      else if (city.toLowerCase().includes('malang')) city = 'Malang';
      else if (city.toLowerCase().includes('surabaya')) city = 'Surabaya';
      else if (city.toLowerCase().includes('tasikmalaya')) city = 'Tasikmalaya';
      else if (city.toLowerCase().includes('bantul')) city = 'Bantul';
      else if (city.toLowerCase().includes('papua')) city = 'Papua';
      else if (city.toLowerCase().includes('jawa barat')) city = 'Jawa Barat';

      counts[city] = (counts[city] || 0) + 1;
    });

    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
  }, [dateFilteredData]);

  // Chart 2: Job Count Distribution (0 Lowongan, 1 Lowongan, > 1 Lowongan)
  const jobDistributionData = useMemo(() => {
    let zero = 0;
    let one = 0;
    let moreThanOne = 0;

    dateFilteredData.forEach((item) => {
      const count = Number(item.total_lowongan_asli) || 0;
      if (count === 0) zero += 1;
      else if (count === 1) one += 1;
      else moreThanOne += 1;
    });

    return [
      { name: '0 Lowongan (Belum Buat)', value: zero },
      { name: '1 Lowongan', value: one },
      { name: '> 1 Lowongan (Multi-Job)', value: moreThanOne }
    ];
  }, [dateFilteredData]);

  // Chart 3: status kembali recruiter (dari login terakhir)
  const activeDaysData = useMemo(() => (
    URUTAN_RETENSI.map((name) => ({ name, value: dateFilteredData.filter((item) => item.segmen_retensi === name).length }))
  ), [dateFilteredData]);

  // Chart: Monthly Cohort Conversion Funnel (Agustus 2026 ke atas, termasuk data perangkat)
  const monthlyChartData = useMemo(() => {
    // Map to group by YYYY-MM
    const monthMap = {};

    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];

    data.forEach((item) => {
      if (!item.tanggal_daftar) return;
      const d = new Date(item.tanggal_daftar);
      if (isNaN(d.getTime())) return;

      const year = d.getFullYear();
      const monthIdx = d.getMonth();
      const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;

      // Filter: Hanya tampilkan mulai Agustus 2026 ke atas (hilangkan yang di bawah Agustus)
      if (key < '2026-08') return;

      const label = `${monthNames[monthIdx]} ${year}`;

      if (!monthMap[key]) {
        monthMap[key] = {
          key,
          label,
          total_daftar: 0,
          punya_lowongan: 0,
          ada_kandidat: 0,
          desktop: 0,
          mobile: 0,
          other_device: 0,
          mobile_punya_lowongan: 0,
          desktop_punya_lowongan: 0,
          mobile_ada_kandidat: 0,
          desktop_ada_kandidat: 0
        };
      }

      // 1. Akun Terdaftar
      monthMap[key].total_daftar += 1;

      // Perangkat Pengguna
      const device = (item.kategori_perangkat || '').toLowerCase();
      const isDesktop = device.includes('desktop');
      const isMobile = device.includes('mobile');

      if (isDesktop) {
        monthMap[key].desktop += 1;
      } else if (isMobile) {
        monthMap[key].mobile += 1;
      } else {
        monthMap[key].other_device += 1;
      }

      // 2. Punya Minimal 1 Lowongan Asli
      const hasJob = (Number(item.total_lowongan_asli) || 0) >= 1;
      if (hasJob) {
        monthMap[key].punya_lowongan += 1;
        if (isMobile) monthMap[key].mobile_punya_lowongan += 1;
        if (isDesktop) monthMap[key].desktop_punya_lowongan += 1;
      }

      // 3. Lowongan Ada Kandidat Riil
      const hasCand = (Number(item.total_kandidat) || 0) >= 1;
      if (hasCand) {
        monthMap[key].ada_kandidat += 1;
        if (isMobile) monthMap[key].mobile_ada_kandidat += 1;
        if (isDesktop) monthMap[key].desktop_ada_kandidat += 1;
      }
    });

    // Sort chronologically by YYYY-MM key
    return Object.keys(monthMap)
      .sort()
      .map((k) => monthMap[k]);
  }, [data]);

  // Precomputed totals for accurate percentage calculation in tooltips
  const totalChannels = useMemo(() => channelChartData.reduce((acc, c) => acc + c.value, 0), [channelChartData]);
  const totalDevices = useMemo(() => deviceChartData.reduce((acc, c) => acc + c.value, 0), [deviceChartData]);
  const totalIndustries = useMemo(() => industryChartData.reduce((acc, c) => acc + c.value, 0), [industryChartData]);
  const totalCities = useMemo(() => cityChartData.reduce((acc, c) => acc + c.value, 0), [cityChartData]);
  const totalJobs = useMemo(() => jobDistributionData.reduce((acc, c) => acc + c.value, 0), [jobDistributionData]);
  const totalActiveDays = useMemo(() => activeDaysData.reduce((acc, c) => acc + c.value, 0), [activeDaysData]);

  const PIE_COLORS_CHANNEL = ['#0284c7', '#a855f7', '#64748b', '#f59e0b'];
  const PIE_COLORS_DEVICE = ['#3b82f6', '#10b981', '#f97316', '#64748b'];
  const PIE_COLORS_JOBS = ['#94a3b8', '#0ea5e9', '#10b981'];
  const BAR_COLORS_DAYS = ['#4f46e5', '#818cf8', '#c7d2fe', '#e2e8f0', '#94a3b8', '#64748b'];

  const renderSortArrow = (columnKey) => {
    if (sortColumn !== columnKey) return <span className="luna-sort-icon">⇅</span>;
    return <span className="luna-sort-icon active">{sortDirection === 'asc' ? '▲' : '▼'}</span>;
  };

  return (
    <div className="luna-analytic-container">
      {/* Header */}
      <div className="luna-analytic-header">
        <div className="luna-analytic-title-area">
          <h1>
            Luna Analytic Dashboard
            <span className="luna-analytic-badge-prod">DB Production</span>
          </h1>
          <p className="luna-analytic-subtitle">
            Analisis persona recruiter riil, atribusi iklan, adopsi lowongan asli, dan basis kandidat perusahaan.
          </p>
        </div>
        <div className="luna-analytic-actions">
          <button
            className="luna-analytic-btn-refresh"
            onClick={fetchData}
            disabled={loading}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
            </svg>
            {loading ? 'Menyinkronkan...' : 'Refresh Data'}
          </button>
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <div className="luna-analytic-daterange-bar">
        <div className="luna-daterange-presets">
          <span className="luna-daterange-label">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
              <line x1="16" y1="2" x2="16" y2="6"/>
              <line x1="8" y1="2" x2="8" y2="6"/>
              <line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            Periode Pendaftaran:
          </span>
          <button
            type="button"
            className={`luna-daterange-pill ${datePreset === 'all' ? 'active' : ''}`}
            onClick={() => handleDatePresetChange('all')}
          >
            Semua (All Time)
          </button>
          <button
            type="button"
            className={`luna-daterange-pill ${datePreset === 'first_release' ? 'active' : ''}`}
            onClick={() => handleDatePresetChange('first_release')}
          >
            Release (1 Agt 2026 - Sekarang)
          </button>
          <button
            type="button"
            className={`luna-daterange-pill ${datePreset === 'today' ? 'active' : ''}`}
            onClick={() => handleDatePresetChange('today')}
          >
            Hari Ini
          </button>
          <button
            type="button"
            className={`luna-daterange-pill ${datePreset === 'this_week' ? 'active' : ''}`}
            onClick={() => handleDatePresetChange('this_week')}
          >
            Minggu Ini
          </button>
          <button
            type="button"
            className={`luna-daterange-pill ${datePreset === 'this_month' ? 'active' : ''}`}
            onClick={() => handleDatePresetChange('this_month')}
          >
            Bulan Ini
          </button>
        </div>

        {/* Custom Calendar Inputs */}
        <div className="luna-daterange-custom">
          <div className="luna-date-input-group">
            <span>Dari:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDatePreset('custom');
              }}
              className="luna-date-input"
            />
          </div>
          <div className="luna-date-input-group">
            <span>Sampai:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDatePreset('custom');
              }}
              className="luna-date-input"
            />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              className="luna-date-btn-clear"
              onClick={() => handleDatePresetChange('all')}
              title="Reset ke Semua Periode"
            >
              ✕ Reset
            </button>
          )}
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px 18px', background: '#fee2e2', color: '#991b1b', borderRadius: '8px', marginBottom: '20px', fontSize: '13px' }}>
          ⚠️ <strong>Peringatan:</strong> {error}
        </div>
      )}

      {/* Metric Cards */}
      <div className="luna-analytic-cards-grid">
        <div className="luna-analytic-card">
          <div className="luna-analytic-card-header">
            <span>Recruiter Riil (Non-Tester)</span>
            <div className="luna-analytic-card-icon" style={{ color: '#6366f1' }}>👥</div>
          </div>
          <div className="luna-analytic-card-value">{loading ? '...' : metrics.totalRecruiters}</div>
          <div className="luna-analytic-card-footer">Terverifikasi murni akun pengguna nyata</div>
        </div>

        <div className="luna-analytic-card">
          <div className="luna-analytic-card-header">
            <span>Lowongan Terbit di Luna</span>
            <div className="luna-analytic-card-icon" style={{ color: '#10b981' }}>📢</div>
          </div>
          <div className="luna-analytic-card-value">{loading ? '...' : metrics.totalPublishedJobs}</div>
          <div className="luna-analytic-card-footer">
            Dibuat di Luna{metrics.totalImportedJobs > 0 ? ` · + ${metrics.totalImportedJobs.toLocaleString('id-ID')} impor job portal` : ''}
          </div>
        </div>

        <div className="luna-analytic-card">
          <div className="luna-analytic-card-header">
            <span>Total Kandidat di Perusahaan</span>
            <div className="luna-analytic-card-icon" style={{ color: '#0284c7' }}>📄</div>
          </div>
          <div className="luna-analytic-card-value">{loading ? '...' : metrics.totalCompanyCandidates.toLocaleString()}</div>
          <div className="luna-analytic-card-footer">Hanya pelamar riil (eksklusif non-contoh)</div>
        </div>

        <div className="luna-analytic-card">
          <div className="luna-analytic-card-header">
            <span>Tingkat Retensi Aktif</span>
            <div className="luna-analytic-card-icon" style={{ color: '#10b981' }}>⚡</div>
          </div>
          <div className="luna-analytic-card-value">{loading ? '...' : `${metrics.activeRate}%`}</div>
          <div className="luna-analytic-card-footer">
            {metrics.activeUsers} recruiter login dalam 7 hari terakhir (setelah hari daftarnya)
          </div>
        </div>

        <div className="luna-analytic-card">
          <div className="luna-analytic-card-header">
            <span>Belum Kembali Sejak Daftar</span>
            <div className="luna-analytic-card-icon" style={{ color: '#ef4444' }}>🚪</div>
          </div>
          <div className="luna-analytic-card-value" style={{ color: '#dc2626' }}>{loading ? '...' : `${metrics.dropOffRate}%`}</div>
          <div className="luna-analytic-card-footer" title="Dari kolom last_login_at. Akun yang daftar 7 hari terakhir tidak dihitung karena belum sempat kembali.">
            {metrics.dropOffUsers} dari {metrics.dropOffEligible} recruiter (daftar &gt; 7 hari lalu) belum login lagi · {metrics.dropOffLupa} di antaranya sudah &gt; 30 hari, kemungkinan lupa
          </div>
        </div>
      </div>

      <TrenLowongan lowongan={trenLowongan} loading={loading} />

      <DaftarLowongan lowongan={lowonganLuna} dari={startDate} sampai={endDate} loading={loading} />

      {/* Visual Charts Grid */}
      <div className="luna-analytic-charts-grid">
        {/* Acquisition Channel Pie Chart */}
        <div className="luna-analytic-chart-card">
          <div className="luna-analytic-chart-title">
            <span>Sumber Akuisisi & Iklan</span>
            <span style={{ fontSize: '12px', color: '#64748b' }}>UTM Attribution</span>
          </div>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={channelChartData}
                  cx="50%"
                  cy="46%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {channelChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS_CHANNEL[index % PIE_COLORS_CHANNEL.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val, name) => {
                    const pct = totalChannels > 0 ? ((val / totalChannels) * 100).toFixed(1) : 0;
                    return [`${val} Pengguna (${pct}%)`, name];
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  align="center"
                  iconType="circle"
                  wrapperStyle={{ paddingTop: '10px', fontSize: '11px', lineHeight: '18px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Device Preference Chart */}
        <div className="luna-analytic-chart-card">
          <div className="luna-analytic-chart-title">
            <span>Perangkat yang Digunakan</span>
            <span style={{ fontSize: '12px', color: '#64748b' }}>User-Agent</span>
          </div>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={deviceChartData}
                  cx="50%"
                  cy="46%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {deviceChartData.map((entry, index) => (
                    <Cell key={`cell-dev-${index}`} fill={PIE_COLORS_DEVICE[index % PIE_COLORS_DEVICE.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val, name) => {
                    const pct = totalDevices > 0 ? ((val / totalDevices) * 100).toFixed(1) : 0;
                    return [`${val} Pengguna (${pct}%)`, name];
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  align="center"
                  iconType="circle"
                  wrapperStyle={{ paddingTop: '10px', fontSize: '11px', lineHeight: '18px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Industries Bar Chart */}
        <div className="luna-analytic-chart-card">
          <div className="luna-analytic-chart-title">
            <span>Top Sektor Industri</span>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Firmographics</span>
          </div>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={industryChartData} layout="vertical" margin={{ top: 5, right: 20, left: 25, bottom: 5 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val) => {
                    const pct = totalIndustries > 0 ? ((val / totalIndustries) * 100).toFixed(1) : 0;
                    return [`${val} Perusahaan (${pct}%)`, 'Jumlah'];
                  }}
                />
                <Bar dataKey="value" fill="#6366f1" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 1. City / Kota Distribution Bar Chart */}
        <div className="luna-analytic-chart-card">
          <div className="luna-analytic-chart-title">
            <span>Persebaran Kota Pengguna</span>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Geografis Perusahaan</span>
          </div>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cityChartData} layout="vertical" margin={{ top: 5, right: 20, left: 25, bottom: 5 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val) => {
                    const pct = totalCities > 0 ? ((val / totalCities) * 100).toFixed(1) : 0;
                    return [`${val} Akun (${pct}%)`, 'Jumlah Pengguna'];
                  }}
                />
                <Bar dataKey="value" fill="#0284c7" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Job Count Distribution (0, 1, >1) Donut Chart */}
        <div className="luna-analytic-chart-card">
          <div className="luna-analytic-chart-title">
            <span>Adopsi Pembuatan Lowongan</span>
            <span style={{ fontSize: '12px', color: '#64748b' }}>0, 1, & &gt; 1 Lowongan</span>
          </div>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={jobDistributionData}
                  cx="50%"
                  cy="46%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {jobDistributionData.map((entry, index) => (
                    <Cell key={`cell-job-${index}`} fill={PIE_COLORS_JOBS[index % PIE_COLORS_JOBS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val, name) => {
                    const pct = totalJobs > 0 ? ((val / totalJobs) * 100).toFixed(1) : 0;
                    return [`${val} Akun (${pct}%)`, name];
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  align="center"
                  iconType="circle"
                  wrapperStyle={{ paddingTop: '10px', fontSize: '11px', lineHeight: '18px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Retention Opening Apps (Hari Aktif / Login) Bar Chart */}
        <div className="luna-analytic-chart-card">
          <div className="luna-analytic-chart-title">
            <span>Status Kembali Recruiter</span>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Dari login terakhir</span>
          </div>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeDaysData} margin={{ top: 10, right: 15, left: -20, bottom: 25 }}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val) => {
                    const pct = totalActiveDays > 0 ? ((val / totalActiveDays) * 100).toFixed(1) : 0;
                    return [`${val} Pengguna (${pct}%)`, 'Jumlah Pengguna'];
                  }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={32}>
                  {activeDaysData.map((entry, index) => (
                    <Cell key={`cell-day-${index}`} fill={BAR_COLORS_DAYS[index % BAR_COLORS_DAYS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Monthly Cohort Conversion Funnel (All-Time / Independent) */}
        <div className="luna-analytic-chart-card luna-chart-card-full">
          <div className="luna-analytic-chart-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>Tren Pertumbuhan & Funnel Konversi Bulanan</span>
              <span className="luna-badge-all-time" title="Chart ini merangkum seluruh kohort historis bulanan secara utuh, tidak dipotong oleh filter tanggal/query di atas">
                All-Time Cohort (Independen)
              </span>
            </div>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Pendaftaran vs Buat Lowongan vs Punya Kandidat</span>
          </div>
          <div style={{ height: '320px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyChartData}
                margin={{ top: 20, right: 30, left: 10, bottom: 25 }}
                barGap={8}
                barCategoryGap="25%"
              >
                <XAxis dataKey="label" tick={{ fontSize: 12, fontWeight: 600, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const row = payload[0].payload;
                      const totalDaftar = row.total_daftar || 0;
                      const punyaLowongan = row.punya_lowongan || 0;
                      const adaKandidat = row.ada_kandidat || 0;
                      const pctJob = totalDaftar > 0 ? ((punyaLowongan / totalDaftar) * 100).toFixed(1) : 0;
                      const pctCand = punyaLowongan > 0 ? ((adaKandidat / punyaLowongan) * 100).toFixed(1) : 0;
                      const pctTotalCand = totalDaftar > 0 ? ((adaKandidat / totalDaftar) * 100).toFixed(1) : 0;

                      return (
                        <div style={{
                          background: 'rgba(255, 255, 255, 0.98)',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          padding: '12px 14px',
                          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.12)',
                          fontSize: '12px',
                          minWidth: '260px'
                        }}>
                          <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '8px', borderBottom: '1px solid #f1f5f9', paddingBottom: '4px' }}>
                            📅 Periode: {label}
                          </div>
                          
                          {/* 1. Akun Terdaftar & Rincian Perangkat */}
                          <div style={{ marginBottom: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0284c7', fontWeight: 600 }}>
                              <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0284c7' }} />
                              <span>Akun Terdaftar: <strong>{totalDaftar} Akun</strong></span>
                            </div>
                            <div style={{ paddingLeft: '18px', fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                              <span>📱 Mobile: <strong>{row.mobile || 0}</strong> ({totalDaftar > 0 ? (((row.mobile || 0) / totalDaftar) * 100).toFixed(1) : 0}%)</span>
                              <span style={{ margin: '0 6px' }}>•</span>
                              <span>💻 Desktop: <strong>{row.desktop || 0}</strong> ({totalDaftar > 0 ? (((row.desktop || 0) / totalDaftar) * 100).toFixed(1) : 0}%)</span>
                              {row.other_device > 0 && (
                                <>
                                  <span style={{ margin: '0 6px' }}>•</span>
                                  <span>Lainnya: <strong>{row.other_device}</strong></span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* 2. Punya Minimal 1 Lowongan & Konversi Perangkat */}
                          <div style={{ marginBottom: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#6366f1', fontWeight: 600 }}>
                              <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#6366f1' }} />
                              <span>Punya Lowongan: <strong>{punyaLowongan} Akun</strong> ({pctJob}% dari pendaftar)</span>
                            </div>
                            <div style={{ paddingLeft: '18px', fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                              <span>📱 Mobile: <strong>{row.mobile_punya_lowongan || 0} akun</strong> ({row.mobile > 0 ? (((row.mobile_punya_lowongan || 0) / row.mobile) * 100).toFixed(1) : 0}% konversi)</span>
                              <span style={{ margin: '0 6px' }}>•</span>
                              <span>💻 Desktop: <strong>{row.desktop_punya_lowongan || 0} akun</strong> ({row.desktop > 0 ? (((row.desktop_punya_lowongan || 0) / row.desktop) * 100).toFixed(1) : 0}% konversi)</span>
                            </div>
                          </div>

                          {/* 3. Ada Kandidat Masuk & Konversi Perangkat */}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#10b981', fontWeight: 600 }}>
                              <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#10b981' }} />
                              <span>Ada Kandidat Riil: <strong>{adaKandidat} Akun</strong> ({pctTotalCand}% dari pendaftar)</span>
                            </div>
                            <div style={{ paddingLeft: '18px', fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                              <span>📱 Mobile: <strong>{row.mobile_ada_kandidat || 0} akun</strong></span>
                              <span style={{ margin: '0 6px' }}>•</span>
                              <span>💻 Desktop: <strong>{row.desktop_ada_kandidat || 0} akun</strong></span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  align="center"
                  iconType="circle"
                  wrapperStyle={{ paddingTop: '15px', fontSize: '12px' }}
                />
                <Bar
                  dataKey="total_daftar"
                  name="Akun Terdaftar"
                  fill="#0284c7"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="punya_lowongan"
                  name="Punya Minimal 1 Lowongan"
                  fill="#6366f1"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="ada_kandidat"
                  name="Lowongan Ada Kandidat"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Filter, Search & Sort Bar */}
      <div className="luna-analytic-filter-bar">
        <div className="luna-analytic-search-box">
          <svg className="luna-analytic-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            placeholder="Cari nama, email, no hp, perusahaan, kota..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="luna-analytic-filters-group">
          {/* Fitur Sort By */}
          <select
            className={`luna-analytic-select ${sortBy !== 'newest' ? 'luna-analytic-select-sort' : ''}`}
            value={sortBy}
            onChange={(e) => handleDropdownSortChange(e.target.value)}
          >
            <option value="newest">Sort: Default (Terbaru Terdaftar)</option>
            <option value="jobs_desc">Sort: Jumlah Lowongan Terbanyak</option>
            <option value="candidates_desc">Sort: Jumlah Kandidat Terbanyak</option>
            <option value="active_first">Sort: Status Aktif Dahulu</option>
            {sortBy === 'custom' && <option value="custom">Sort: Kustom (Header)</option>}
          </select>
          {sortBy !== 'newest' && (
            <button
              style={{
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                color: '#64748b',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
              onClick={() => {
                setSortColumn('tanggal_daftar');
                setSortDirection('desc');
                setSortBy('newest');
              }}
              title="Reset ke urutan default"
            >
              ✕ Reset Sort
            </button>
          )}

          <select
            className="luna-analytic-select"
            value={selectedChannel}
            onChange={(e) => setSelectedChannel(e.target.value)}
          >
            <option value="ALL">Semua Channel</option>
            <option value="Google Ads">Google Ads</option>
            <option value="Meta Ads">Meta Ads</option>
            <option value="Direct / Organic">Direct / Organic</option>
          </select>

          <select
            className="luna-analytic-select"
            value={selectedDevice}
            onChange={(e) => setSelectedDevice(e.target.value)}
          >
            <option value="ALL">Semua Perangkat</option>
            <option value="Desktop">Desktop (PC/Laptop)</option>
            <option value="Mobile">Mobile (HP)</option>
            <option value="Tablet">Tablet</option>
          </select>

          <select
            className="luna-analytic-select"
            value={selectedRetention}
            onChange={(e) => setSelectedRetention(e.target.value)}
          >
            <option value="ALL">Semua Status Retensi</option>
            {URUTAN_RETENSI.map((k) => <option key={k} value={k}>{LABEL_RETENSI[k]}</option>)}
          </select>

          {/* Toggle Button for GA4-Style Advanced Query Filter */}
          <button
            type="button"
            className={`luna-query-filter-toggle-btn ${customRules.length > 0 || showAdvancedFilter ? 'active' : ''}`}
            onClick={() => setShowAdvancedFilter(!showAdvancedFilter)}
            title="Buka / Tutup Filter Query Lanjutan (Logika AND / OR)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            Query Filter {customRules.length > 0 && <span className="luna-query-badge-count">{customRules.length}</span>}
          </button>
        </div>
      </div>

      {/* Advanced Query Builder Filter Panel (GA4 / SQL Style) */}
      {showAdvancedFilter && (
        <div className="luna-query-builder-panel">
          <div className="luna-query-builder-header">
            <div className="luna-query-builder-title-group">
              <span className="luna-query-builder-icon">🔍</span>
              <div>
                <div className="luna-query-builder-title">Filter Query Lanjutan (GA4 Style)</div>
                <div className="luna-query-builder-desc">
                  Susun aturan logika pencarian multi-kondisi dengan operator teks, perbandingan angka, dan logika AND / OR.
                </div>
              </div>
            </div>

            <div className="luna-query-builder-actions">
              {/* Conjunction Selector (AND / OR) */}
              <div className="luna-query-conjunction-wrap">
                <span className="luna-query-conjunction-label">Kondisi:</span>
                <select
                  className="luna-query-conjunction-select"
                  value={filterConjunction}
                  onChange={(e) => setFilterConjunction(e.target.value)}
                >
                  <option value="AND">AND (Semua aturan harus cocok)</option>
                  <option value="OR">OR (Salah satu aturan cocok)</option>
                </select>
              </div>

              {/* Checkbox Apply to Charts */}
              <label className="luna-query-chart-sync-label" title="Jika dicentang, angka pada kartu metrik dan grafik di atas akan ikut tersaring">
                <input
                  type="checkbox"
                  checked={applyToCharts}
                  onChange={(e) => setApplyToCharts(e.target.checked)}
                />
                <span>Terapkan juga ke Grafik & Metrik</span>
              </label>

              {customRules.length > 0 && (
                <button
                  type="button"
                  className="luna-query-btn-reset"
                  onClick={handleResetRules}
                  title="Hapus semua aturan filter kustom"
                >
                  ✕ Reset Filter
                </button>
              )}
            </div>
          </div>

          {/* List of Filter Rules */}
          <div className="luna-query-rules-list">
            {customRules.length === 0 ? (
              <div className="luna-query-rules-empty">
                Belum ada aturan filter aktif. Klik tombol <strong>"+ Tambah Aturan Filter"</strong> di bawah untuk mulai memfilter data berdasarkan nama, perusahaan, kota, kuota lowongan, hari aktif, dll.
              </div>
            ) : (
              customRules.map((rule, idx) => {
                const colDef = FILTER_COLUMNS.find((c) => c.key === rule.column) || { type: 'text' };
                const isNumeric = colDef.type === 'number';
                const operators = isNumeric ? NUMBER_OPERATORS : TEXT_OPERATORS;
                const noInputRequired = ['is_empty', 'is_not_empty', 'is_zero', 'is_not_zero'].includes(rule.operator);

                return (
                  <div key={rule.id} className="luna-query-rule-row">
                    <span className="luna-query-rule-index">
                      {idx === 0 ? 'Where' : filterConjunction}
                    </span>

                    {/* Column Select */}
                    <select
                      className="luna-query-select luna-query-col-select"
                      value={rule.column}
                      onChange={(e) => handleUpdateRule(rule.id, 'column', e.target.value)}
                    >
                      {FILTER_COLUMNS.map((col) => (
                        <option key={col.key} value={col.key}>
                          {col.label} {col.type === 'number' ? '(Angka)' : ''}
                        </option>
                      ))}
                    </select>

                    {/* Operator Select */}
                    <select
                      className="luna-query-select luna-query-op-select"
                      value={rule.operator}
                      onChange={(e) => handleUpdateRule(rule.id, 'operator', e.target.value)}
                    >
                      {operators.map((op) => (
                        <option key={op.key} value={op.key}>
                          {op.label}
                        </option>
                      ))}
                    </select>

                    {/* Value Input (Hidden if operator doesn't need value) */}
                    {!noInputRequired ? (
                      <input
                        type={isNumeric ? 'number' : 'text'}
                        className="luna-query-input"
                        placeholder={isNumeric ? 'Nilai angka...' : 'Ketik nilai pencarian...'}
                        value={rule.value}
                        onChange={(e) => handleUpdateRule(rule.id, 'value', e.target.value)}
                      />
                    ) : (
                      <div className="luna-query-no-input-placeholder">
                        (Tidak memerlukan input teks/angka tambahan)
                      </div>
                    )}

                    {/* Remove Rule Button */}
                    <button
                      type="button"
                      className="luna-query-btn-delete"
                      onClick={() => handleRemoveRule(rule.id)}
                      title="Hapus aturan ini"
                    >
                      ✕
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer of Query Builder: Add Rule & Summary */}
          <div className="luna-query-builder-footer">
            <button
              type="button"
              className="luna-query-btn-add"
              onClick={handleAddRule}
            >
              + Tambah Aturan Filter
            </button>

            <div className="luna-query-result-count">
              {customRules.length > 0 ? (
                <>
                  Menampilkan <strong>{processedData.length}</strong> dari <strong>{periodTotalRecruiters}</strong> recruiter periode ini{' '}
                  <span className="luna-query-result-pct">
                    ({periodTotalRecruiters > 0 ? ((processedData.length / periodTotalRecruiters) * 100).toFixed(1) : 0}%)
                  </span>
                </>
              ) : (
                <>
                  Menampilkan <strong>{processedData.length}</strong> dari <strong>{periodTotalRecruiters}</strong> recruiter
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Table Summary Count Bar (Visible when Query Builder is closed or active) */}
      <div className="luna-analytic-table-info-bar">
        <div className="luna-analytic-table-info-text">
          {customRules.length > 0 ? (
            <>
              Menampilkan <strong>{processedData.length}</strong> dari <strong>{periodTotalRecruiters}</strong> recruiter{' '}
              <span className="luna-query-result-pct">
                ({periodTotalRecruiters > 0 ? ((processedData.length / periodTotalRecruiters) * 100).toFixed(1) : 0}%)
              </span>
              <span className="luna-analytic-filter-active-tag">
                ⚡ Query Aktif ({customRules.length} aturan)
              </span>
            </>
          ) : (
            <>
              Menampilkan <strong>{processedData.length}</strong> dari <strong>{periodTotalRecruiters}</strong> recruiter
            </>
          )}
        </div>
      </div>

      {/* Data Table */}
      <div className="luna-analytic-table-wrapper">
        <table className="luna-analytic-table">
          <thead>
            <tr>
              <th>Recruiter / Perusahaan</th>
              <th
                className="luna-th-sortable"
                onClick={() => handleSortHeader('tanggal_daftar')}
                title="Klik untuk urutkan berdasarkan tanggal daftar"
              >
                Tanggal Daftar {renderSortArrow('tanggal_daftar')}
              </th>
              <th>No. HP / WA</th>
              <th>Industri & Kota</th>
              <th>Channel Iklan</th>
              <th>Perangkat</th>
              <th
                className="luna-th-sortable"
                style={{ textAlign: 'center' }}
                onClick={() => handleSortHeader('total_lowongan_asli')}
                title="Klik untuk urutkan berdasarkan jumlah lowongan"
              >
                Lowongan Asli {renderSortArrow('total_lowongan_asli')}
              </th>
              <th
                className="luna-th-sortable"
                style={{ textAlign: 'center' }}
                onClick={() => handleSortHeader('total_kandidat')}
                title="Klik untuk urutkan berdasarkan jumlah kandidat"
              >
                Jumlah Kandidat {renderSortArrow('total_kandidat')}
              </th>
              <th
                className="luna-th-sortable"
                onClick={() => handleSortHeader('segmen_retensi')}
                title="Klik untuk urutkan berdasarkan status retensi"
              >
                Status Retensi {renderSortArrow('segmen_retensi')}
              </th>
              <th style={{ textAlign: 'center' }}>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  Memuat data persona dari DB Production...
                </td>
              </tr>
            ) : processedData.length === 0 ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  Tidak ada data yang sesuai filter pencarian.
                </td>
              </tr>
            ) : (
              processedData.map((item) => {
                const getChannelBadge = (ch) => {
                  if (ch.includes('Google')) return 'luna-badge-google';
                  if (ch.includes('Meta')) return 'luna-badge-meta';
                  return 'luna-badge-direct';
                };

                const getRetentionBadge = (ret) => {
                  if (ret === 'Aktif') return 'luna-badge-active';
                  if (ret === 'Mulai menjauh') return 'luna-badge-atrisk';
                  if (ret === 'Baru daftar') return 'luna-badge-direct';
                  return 'luna-badge-dormant';
                };

                return (
                  <tr
                    key={item.user_id}
                    onClick={() => setActiveUserDetail(item)}
                    style={{ cursor: 'pointer' }}
                    title="Klik untuk melihat persona lengkap"
                  >
                    <td>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.nama_pengguna}</div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>{item.nama_perusahaan}</div>
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>{item.email}</div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {item.tanggal_daftar ? (
                        <>
                          <div style={{ fontWeight: 500 }}>
                            {new Date(item.tanggal_daftar).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            {new Date(item.tanggal_daftar).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB
                          </div>
                        </>
                      ) : '—'}
                    </td>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontSize: '12px', color: item.no_kontak !== '-' ? '#0f172a' : '#94a3b8', fontWeight: item.no_kontak !== '-' ? 600 : 400 }}>
                        {item.no_kontak}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{item.industri !== '-' ? item.industri : '—'}</div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>{item.kota !== '-' ? item.kota : '—'}</div>
                    </td>
                    <td>
                      <span className={`luna-badge ${getChannelBadge(item.channel_akuisisi)}`}>
                        {item.channel_akuisisi}
                      </span>
                    </td>
                    <td>
                      <span className={`luna-badge ${item.kategori_perangkat === 'Desktop' ? 'luna-badge-desktop' : 'luna-badge-mobile'}`}>
                        {item.kategori_perangkat} ({item.sistem_operasi})
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span style={{ fontWeight: 700, color: item.lowongan_terbit_asli > 0 ? '#10b981' : '#64748b' }}>
                        {item.lowongan_terbit_asli}
                      </span>
                      <span style={{ fontSize: '11px', color: '#94a3b8' }}> / {item.total_lowongan_asli}</span>
                      {item.lowongan_impor > 0 && (
                        <div style={{ fontSize: '10px', color: '#94a3b8' }}>+ {item.lowongan_impor.toLocaleString('id-ID')} impor</div>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span style={{ fontWeight: 700, color: item.total_kandidat > 0 ? '#0284c7' : '#94a3b8' }}>
                        {item.total_kandidat.toLocaleString()}
                      </span>
                    </td>
                    <td>
                      <span className={`luna-badge ${getRetentionBadge(item.segmen_retensi)}`} title={LABEL_RETENSI[item.segmen_retensi]}>
                        {item.segmen_retensi}
                      </span>
                      <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '3px' }}>
                        {item.sudah_kembali ? `login terakhir ${teksHari(item.hari_sejak_login)}` : `daftar ${teksHari(item.umur_akun_hari)}, belum login lagi`}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          color: '#475569'
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveUserDetail(item);
                        }}
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Detail Drawer */}
      {activeUserDetail && (
        <div className="luna-analytic-modal-overlay" onClick={() => setActiveUserDetail(null)}>
          <div className="luna-analytic-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="luna-analytic-modal-header">
              <h2 className="luna-analytic-modal-title">
                Detail Persona: {activeUserDetail.nama_pengguna}
              </h2>
              <button className="luna-analytic-modal-close" onClick={() => setActiveUserDetail(null)}>
                &times;
              </button>
            </div>

            <div className="luna-analytic-modal-body">
              <div>
                <h3 style={{ fontSize: '13px', textTransform: 'uppercase', color: '#6366f1', marginBottom: '12px' }}>
                  1. Informasi Kontak & Akun
                </h3>
                <div className="luna-analytic-detail-grid">
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Email</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.email}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">No. Kontak / WhatsApp</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.no_kontak}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Jabatan Pembuat</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.jabatan}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Metode Login</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.metode_login}</span>
                  </div>
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: '13px', textTransform: 'uppercase', color: '#6366f1', marginBottom: '12px' }}>
                  2. Profil Perusahaan
                </h3>
                <div className="luna-analytic-detail-grid">
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Nama Perusahaan</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.nama_perusahaan}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Sektor Industri</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.industri}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Ukuran Karyawan</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.ukuran_perusahaan}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Domisili Kota</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.kota}</span>
                  </div>
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: '13px', textTransform: 'uppercase', color: '#6366f1', marginBottom: '12px' }}>
                  3. Jejak Kampanye Iklan & Perangkat
                </h3>
                <div className="luna-analytic-detail-grid">
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Channel Akuisisi</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.channel_akuisisi}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Perangkat & OS</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.kategori_perangkat} ({activeUserDetail.sistem_operasi})</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Nama Kampanye (Campaign)</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.kampanye_iklan}</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Materi Iklan (Creative/Content)</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.materi_iklan}</span>
                  </div>
                  <div className="luna-analytic-detail-item" style={{ gridColumn: 'span 2' }}>
                    <span className="luna-analytic-detail-label">Kata Kunci Iklan (Search Keyword)</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.kata_kunci_iklan}</span>
                  </div>
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: '13px', textTransform: 'uppercase', color: '#6366f1', marginBottom: '12px' }}>
                  4. Ringkasan Basis Data Rekrutmen
                </h3>
                <div className="luna-analytic-detail-grid">
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Total Lowongan Asli</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.total_lowongan_asli} ({activeUserDetail.lowongan_terbit_asli} Terbit)</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Total Kuota Dibuka</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.total_kuota_rekrut} orang</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Jumlah Pelamar Asli</span>
                    <span className="luna-analytic-detail-value">{activeUserDetail.total_kandidat} kandidat</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Status Keaktifan</span>
                    <span className="luna-analytic-detail-value">{LABEL_RETENSI[activeUserDetail.segmen_retensi]} (Umur akun: {activeUserDetail.umur_akun_hari} hari)</span>
                  </div>
                  <div className="luna-analytic-detail-item">
                    <span className="luna-analytic-detail-label">Login Terakhir</span>
                    <span className="luna-analytic-detail-value">
                      {activeUserDetail.sudah_kembali
                        ? `${new Date(activeUserDetail.terakhir_login).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })} (${teksHari(activeUserDetail.hari_sejak_login)})`
                        : 'Belum login lagi setelah hari daftar'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 5. LOWONGAN & PELAMARNYA */}
              <RincianLowongan userId={activeUserDetail.user_id} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
