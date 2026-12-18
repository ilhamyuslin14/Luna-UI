import React, { useState, useEffect, useMemo } from 'react';
import { supabaseProd } from '../../config/supabaseProduction.js';
import '../../../css/analytic/analytic.css';
import { utcKan } from './waktu.js';
import { FilterPeriode, GrafikHarian, dalamPeriode, PERIODE_AWAL } from './PeriodeJobSeeker.jsx';

// Kata umum yang dibuang oleh algoritma sistem eksisting
const KATA_UMUM = new Set([
  'staf', 'staff', 'senior', 'junior', 'jr', 'sr', 'lead', 'head', 'manager', 'manajer',
  'officer', 'executive', 'asisten', 'assistant', 'dan', 'and', 'di', 'untuk', 'the', 'of'
]);

function rapikan(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function kataInti(frasa) {
  return rapikan(frasa).split(/[^a-z0-9+#.]+/).filter((k) => k.length > 1 && !KATA_UMUM.has(k));
}

// Menghitung berapa lowongan yang lolos matching sistem eksisting untuk daftar posisi user
function countMatchingSystem(titles, userPositions) {
  if (!userPositions || userPositions.length === 0 || !titles || titles.length === 0) return 0;
  let count = 0;
  for (let i = 0; i < titles.length; i++) {
    const t = titles[i];
    let matched = false;
    for (let p = 0; p < userPositions.length; p++) {
      const frasa = rapikan(userPositions[p]);
      if (!frasa) continue;
      if (t.includes(frasa)) {
        matched = true;
        break;
      }
      const inti = kataInti(frasa);
      if (inti.length > 0 && inti.every((k) => t.includes(k))) {
        matched = true;
        break;
      }
    }
    if (matched) count++;
  }
  return count;
}

// Menghitung berapa lowongan terkait (Related supply) untuk daftar posisi user
function countMatchingRelated(titles, userPositions) {
  if (!userPositions || userPositions.length === 0 || !titles || titles.length === 0) return 0;
  let count = 0;
  for (let i = 0; i < titles.length; i++) {
    const t = titles[i];
    let matched = false;
    for (let p = 0; p < userPositions.length; p++) {
      const frasa = rapikan(userPositions[p]);
      if (!frasa) continue;
      const parts = frasa.split(/\s+/).filter(Boolean);
      const p1 = parts[0];
      const p2 = parts[1];
      if ((p1 && t.includes(p1)) || (p2 && t.includes(p2))) {
        matched = true;
        break;
      }
    }
    if (matched) count++;
  }
  return count;
}

export default function JobSeekerAnalytic() {
  const [semuaData, setSemuaData] = useState([]);
  const [periode, setPeriode] = useState(PERIODE_AWAL);
  const [portalSummary, setPortalSummary] = useState([]);
  const [categorySummary, setCategorySummary] = useState([]);
  const [semuaDemand, setSemuaDemand] = useState([]);
  const [allJobTitles, setAllJobTitles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [bagianGagal, setBagianGagal] = useState([]); // bagian pelengkap yang belum berhasil dimuat

  // Toggle Tampilkan / Sembunyikan (Default 1 baris)
  const [isPortalExpanded, setIsPortalExpanded] = useState(false);
  const [isCategoryExpanded, setIsCategoryExpanded] = useState(false);
  const [isDemandExpanded, setIsDemandExpanded] = useState(false);

  // Demand vs Supply Sorting & Detail Modal / Expand State
  const [demandSortField, setDemandSortField] = useState('total_pencari'); // 'total_pencari' | 'exact_supply_count' | 'related_supply_count' | 'target_position'
  const [demandSortOrder, setDemandSortOrder] = useState('desc'); // 'asc' | 'desc'
  const [selectedDemandDetail, setSelectedDemandDetail] = useState(null); // Item object currently viewed in detail modal

  // Filters
  const [search, setSearch] = useState('');
  const [ukuranHalaman, setUkuranHalaman] = useState(20); // 20 | 50 | 100 | 'semua'
  const [halaman, setHalaman] = useState(1);
  const [cvFilter, setCvFilter] = useState('ALL');
  const [otpFilter, setOtpFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Advanced Multi-Condition Filter State
  const [isAdvFilterOpen, setIsAdvFilterOpen] = useState(false);
  const [advFilters, setAdvFilters] = useState([
    { id: 1, field: 'posisi_diinginkan', operator: 'contains', value: '' }
  ]);

  // Options definition for advanced filtering
  const ADV_FILTER_COLUMNS = [
    { value: 'posisi_diinginkan', label: 'Posisi Yang Diinginkan', type: 'array' },
    { value: 'nama_lengkap', label: 'Nama User', type: 'string' },
    { value: 'email', label: 'Email', type: 'string' },
    { value: 'user_id', label: 'User ID', type: 'string' },
    { value: 'cv_status', label: 'Status CV (Yes/No)', type: 'select', options: ['Yes', 'No'] },
    { value: 'klik', label: 'Jumlah Klik', type: 'number' },
    { value: 'unik_click', label: 'Unik Klik', type: 'number' },
    { value: 'sys_count', label: 'Loker Pola Sistem', type: 'number' },
    { value: 'rel_count', label: 'Total Related Loker', type: 'number' },
    { value: 'gap_count', label: 'Gap Supply (Related - Sistem)', type: 'number' },
    { value: 'utm_source', label: 'UTM Source', type: 'string' },
    { value: 'tipe', label: 'Tipe (Paid/Organik)', type: 'select', options: ['Paid', 'Organik'] },
    { value: 'utm_campaign', label: 'UTM Campaign', type: 'string' },
    { value: 'device', label: 'Device', type: 'string' },
    { value: 'status_otp', label: 'Status OTP', type: 'select', options: ['Verified', 'Pending'] }
  ];

  const addAdvFilter = () => {
    setAdvFilters(prev => [
      ...prev,
      { id: Date.now(), field: 'unik_click', operator: 'gte', value: '1' }
    ]);
  };

  const removeAdvFilter = (id) => {
    setAdvFilters(prev => prev.filter(f => f.id !== id));
  };

  const updateAdvFilter = (id, key, val) => {
    setAdvFilters(prev => prev.map(f => {
      if (f.id !== id) return f;
      const updated = { ...f, [key]: val };
      if (key === 'field') {
        const colDef = ADV_FILTER_COLUMNS.find(c => c.value === val);
        if (colDef?.type === 'number') {
          updated.operator = 'gte';
          updated.value = '0';
        } else if (colDef?.type === 'select') {
          updated.operator = 'eq';
          updated.value = colDef.options[0];
        } else {
          updated.operator = 'contains';
          updated.value = '';
        }
      }
      return updated;
    }));
  };

  const clearAdvFilters = () => {
    setAdvFilters([]);
  };

  // Satu permintaan dengan satu kali coba ulang. Batas waktu akses anon di production pendek (± 3 detik), jadi
  // permintaan berat yang jalan bersamaan saling memperlambat dan gagal acak.
  const denganUlang = async (jalan) => {
    let hasil = await jalan();
    if (hasil?.error) {
      await new Promise((r) => setTimeout(r, 800));
      hasil = await jalan();
    }
    return hasil;
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      setBagianGagal([]);

      // 1. Daftar pendaftar dulu: inilah isi utama halaman. Dibaca per 1.000 baris supaya tidak terpotong.
      const seekerRes = await (async () => {
        const rows = [];
        for (let from = 0; ; from += 1000) {
          const res = await denganUlang(() => supabaseProd.rpc('get_job_seeker_analytics_v3').range(from, from + 999));
          if (res.error) return res;
          rows.push(...(res.data || []));
          if (!res.data || res.data.length < 1000) return { data: rows, error: null };
        }
      })();
      if (seekerRes.error) throw seekerRes.error;
      setSemuaData(utcKan(seekerRes.data, 'created_at', 'tgl_verifikasi_otp'));
      setLoading(false); // halaman sudah bisa dipakai; bagian lain menyusul satu per satu

      // 2. Bagian pelengkap, SATU PER SATU. Yang gagal ditandai, tidak menjatuhkan halaman.
      const gagal = [];
      const portalRes = await denganUlang(() => supabaseProd.rpc('get_job_portal_summary'));
      if (portalRes.data) setPortalSummary(portalRes.data); else gagal.push('ringkasan portal');

      const categoryRes = await denganUlang(() => supabaseProd.rpc('get_job_category_distribution'));
      if (categoryRes.data) setCategorySummary(categoryRes.data); else gagal.push('sebaran kategori');

      const demandRes = await denganUlang(() => supabaseProd.rpc('get_job_seeker_position_demand_v2'));
      if (demandRes.data) setSemuaDemand(demandRes.data); else gagal.push('peminat per posisi');

      // Seluruh judul lowongan aktif (dibaca per 1.000 baris karena batas bawaan Supabase)
      const allTitles = [];
      let judulGagal = false;
      for (let from = 0; ; from += 1000) {
        const { data, error } = await denganUlang(() => supabaseProd
          .from('lowongan')
          .select('nama_jabatan')
          .eq('is_archived', false)
          .order('id')
          .range(from, from + 999));
        if (error) { console.error('Error fetching jobs batch:', error); judulGagal = true; break; }
        if (!data || data.length === 0) break;
        for (let i = 0; i < data.length; i++) {
          if (data[i].nama_jabatan) allTitles.push(data[i].nama_jabatan.toLowerCase());
        }
        if (data.length < 1000) break;
      }
      if (judulGagal) gagal.push('daftar judul lowongan');
      if (allTitles.length > 0) setAllJobTitles(allTitles);

      setBagianGagal(gagal);
    } catch (err) {
      console.error('Error fetching job seeker analytics:', err);
      setError(err.message || 'Gagal memuat data Job Seeker dari DB Production');
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Pendaftar pada periode terpilih: dasar untuk funnel, kartu, tabel, dan sisi peminat.
  const data = useMemo(() => semuaData.filter((item) => dalamPeriode(item.created_at, periode)), [semuaData, periode]);

  // Peminat per posisi ikut periode; jumlah lowongan tersedia tidak berubah.
  const positionDemand = useMemo(() => {
    if (!periode.dari && !periode.sampai) return semuaDemand;
    // Dicocokkan lewat email: user_id di fungsi peminat formatnya berbeda dari user_id di daftar pendaftar.
    const kunci = (v) => String(v || '').trim().toLowerCase();
    const emails = new Set(data.map((item) => kunci(item.email)));
    return semuaDemand
      .map((row) => {
        const peminat = (row.job_seekers || []).filter((s) => emails.has(kunci(s.email)));
        return { ...row, job_seekers: peminat, total_pencari: peminat.length };
      })
      .filter((row) => row.total_pencari > 0);
  }, [semuaDemand, data, periode]);

  // Pre-compute lookup cache per user positions combination (agar tidak menghitung ulang jutaan kali di render)
  const jobStatsCache = useMemo(() => {
    if (!allJobTitles || allJobTitles.length === 0 || !data || data.length === 0) return new Map();
    const map = new Map();
    data.forEach(item => {
      const posList = item.posisi_diinginkan;
      if (!posList || posList.length === 0) return;
      const key = posList.slice().sort().join('|');
      if (!map.has(key)) {
        const sys = countMatchingSystem(allJobTitles, posList);
        const rel = countMatchingRelated(allJobTitles, posList);
        map.set(key, { sys, rel, gap: rel - sys });
      }
    });
    return map;
  }, [allJobTitles, data]);

  // Filtered dataset
  const filteredData = useMemo(() => {
    return data.filter((item) => {
      const s = search.toLowerCase();
      const matchSearch =
        !search ||
        (item.nama_lengkap && item.nama_lengkap.toLowerCase().includes(s)) ||
        (item.email && item.email.toLowerCase().includes(s)) ||
        (item.user_id && item.user_id.toLowerCase().includes(s)) ||
        (item.utm_campaign && item.utm_campaign.toLowerCase().includes(s)) ||
        (item.posisi_diinginkan && item.posisi_diinginkan.some((pos) => pos.toLowerCase().includes(s)));

      const matchCv =
        cvFilter === 'ALL' ||
        (cvFilter === 'YES' && item.cv_status === 'Yes') ||
        (cvFilter === 'NO' && item.cv_status === 'No');

      const matchOtp =
        otpFilter === 'ALL' ||
        (otpFilter === 'VERIFIED' && item.status_otp === 'Verified') ||
        (otpFilter === 'PENDING' && item.status_otp === 'Pending');

      const matchType =
        typeFilter === 'ALL' ||
        (item.tipe && item.tipe.toLowerCase() === typeFilter.toLowerCase());

      if (!matchSearch || !matchCv || !matchOtp || !matchType) return false;

      // Evaluation of Advanced Custom Filters
      if (advFilters.length > 0) {
        // Ambil dari precomputed cache (O(1) instan!)
        const posKey = (item.posisi_diinginkan || []).slice().sort().join('|');
        const stats = jobStatsCache.get(posKey) || { sys: 0, rel: 0, gap: 0 };
        const sysCount = stats.sys;
        const relCount = stats.rel;
        const gapCount = stats.gap;

        for (const f of advFilters) {
          if (!f.value && f.operator !== 'is_empty' && f.operator !== 'is_not_empty') continue;
          const valStr = String(f.value || '').trim().toLowerCase();

          if (f.field === 'posisi_diinginkan') {
            const posList = item.posisi_diinginkan || [];
            if (f.operator === 'contains') {
              const matched = posList.some(p => p.toLowerCase().includes(valStr));
              if (!matched) return false;
            } else if (f.operator === 'not_contains') {
              const matched = posList.some(p => p.toLowerCase().includes(valStr));
              if (matched) return false;
            } else if (f.operator === 'is_empty') {
              if (posList.length > 0) return false;
            } else if (f.operator === 'is_not_empty') {
              if (posList.length === 0) return false;
            }
          } else if (['klik', 'unik_click', 'sys_count', 'rel_count', 'gap_count'].includes(f.field)) {
            let numVal = 0;
            if (f.field === 'klik') numVal = Number(item.klik) || 0;
            else if (f.field === 'unik_click') numVal = Number(item.unik_click) || 0;
            else if (f.field === 'sys_count') numVal = sysCount;
            else if (f.field === 'rel_count') numVal = relCount;
            else if (f.field === 'gap_count') numVal = gapCount;

            const targetNum = Number(f.value) || 0;
            if (f.operator === 'eq' && numVal !== targetNum) return false;
            if (f.operator === 'neq' && numVal === targetNum) return false;
            if (f.operator === 'gt' && numVal <= targetNum) return false;
            if (f.operator === 'gte' && numVal < targetNum) return false;
            if (f.operator === 'lt' && numVal >= targetNum) return false;
            if (f.operator === 'lte' && numVal > targetNum) return false;
          } else {
            // String / Select fields
            const itemVal = String(item[f.field] || '').toLowerCase();
            if (f.operator === 'eq' && itemVal !== valStr) return false;
            if (f.operator === 'neq' && itemVal === valStr) return false;
            if (f.operator === 'contains' && !itemVal.includes(valStr)) return false;
            if (f.operator === 'not_contains' && itemVal.includes(valStr)) return false;
          }
        }
      }

      return true;
    });
  }, [data, search, cvFilter, otpFilter, typeFilter, advFilters, jobStatsCache]);

  // Pagination tabel pendaftar. Kembali ke halaman 1 saat hasil penyaringan atau ukuran halaman berubah.
  useEffect(() => { setHalaman(1); }, [filteredData, ukuranHalaman]);
  const semuaHalaman = ukuranHalaman === 'semua';
  const jumlahHalaman = semuaHalaman ? 1 : Math.max(1, Math.ceil(filteredData.length / ukuranHalaman));
  const halamanAktif = Math.min(halaman, jumlahHalaman);
  const mulaiBaris = semuaHalaman ? 0 : (halamanAktif - 1) * ukuranHalaman;
  const barisHalaman = semuaHalaman ? filteredData : filteredData.slice(mulaiBaris, mulaiBaris + ukuranHalaman);

  // Demand data sorted
  const sortedPositionDemand = useMemo(() => {
    const list = [...positionDemand];
    return list.sort((a, b) => {
      let aVal = a[demandSortField];
      let bVal = b[demandSortField];

      if (typeof aVal === 'string') {
        aVal = aVal.toLowerCase();
        bVal = (bVal || '').toLowerCase();
        return demandSortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }

      aVal = Number(aVal) || 0;
      bVal = Number(bVal) || 0;
      return demandSortOrder === 'asc' ? aVal - bVal : bVal - aVal;
    });
  }, [positionDemand, demandSortField, demandSortOrder]);

  const handleDemandSort = (field) => {
    if (demandSortField === field) {
      setDemandSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setDemandSortField(field);
      // default to desc for numeric, asc for string
      setDemandSortOrder(field === 'target_position' ? 'asc' : 'desc');
    }
  };

  // Metrik & Analisis Funnel
  const analyticsSummary = useMemo(() => {
    const totalDaftar = data.length;
    if (totalDaftar === 0) {
      return {
        totalDaftar: 0,
        verifOtp: 0,
        pctVerif: 0,
        unggahCv: 0,
        pctCv: 0,
        klikUnik: 0,
        pctKlikUnik: 0,
        verifNoCv: 0,
        pctVerifNoCv: 0,
        cvNoClick: 0,
        pctCvNoClick: 0,
        totalClicksSum: 0,
        avgClickPerActive: 0,
        avgClickAll: 0,
        maxClick: 0,
        activeClickersCount: 0
      };
    }

    const verifOtp = data.filter((x) => x.status_otp === 'Verified').length;
    const pctVerif = ((verifOtp / totalDaftar) * 100).toFixed(1);
    const pctVerifStep = pctVerif; // step 2 vs step 1

    const unggahCv = data.filter((x) => x.cv_status === 'Yes').length;
    const pctCv = ((unggahCv / totalDaftar) * 100).toFixed(1);
    const pctCvStep = verifOtp > 0 ? ((unggahCv / verifOtp) * 100).toFixed(1) : '0'; // step 3 vs step 2

    const klikUnik = data.filter((x) => (x.unik_click || 0) > 0).length;
    const pctKlikUnik = ((klikUnik / totalDaftar) * 100).toFixed(1);
    const pctKlikUnikStep = unggahCv > 0 ? ((klikUnik / unggahCv) * 100).toFixed(1) : '0'; // step 4 vs step 3

    // Device breakdown per tahap Funnel
    const step1List = data;
    const s1Mobile = step1List.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const s1Desktop = step1List.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const s1MobilePct = totalDaftar > 0 ? Math.round((s1Mobile / totalDaftar) * 100) : 0;
    const s1DesktopPct = totalDaftar > 0 ? Math.round((s1Desktop / totalDaftar) * 100) : 0;

    const step2List = data.filter((x) => x.status_otp === 'Verified');
    const s2Mobile = step2List.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const s2Desktop = step2List.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const s2MobilePct = verifOtp > 0 ? Math.round((s2Mobile / verifOtp) * 100) : 0;
    const s2DesktopPct = verifOtp > 0 ? Math.round((s2Desktop / verifOtp) * 100) : 0;

    const step3List = data.filter((x) => x.cv_status === 'Yes');
    const s3Mobile = step3List.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const s3Desktop = step3List.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const s3MobilePct = unggahCv > 0 ? Math.round((s3Mobile / unggahCv) * 100) : 0;
    const s3DesktopPct = unggahCv > 0 ? Math.round((s3Desktop / unggahCv) * 100) : 0;

    const step4List = data.filter((x) => (x.unik_click || 0) > 0);
    const s4Mobile = step4List.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const s4Desktop = step4List.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const s4MobilePct = klikUnik > 0 ? Math.round((s4Mobile / klikUnik) * 100) : 0;
    const s4DesktopPct = klikUnik > 0 ? Math.round((s4Desktop / klikUnik) * 100) : 0;

    // 1. Verif OTP tapi tidak unggah CV & breakdown device
    const verifNoCvList = data.filter((x) => x.status_otp === 'Verified' && x.cv_status !== 'Yes');
    const verifNoCv = verifNoCvList.length;
    const pctVerifNoCv = verifOtp > 0 ? ((verifNoCv / verifOtp) * 100).toFixed(1) : 0;
    const d1Mobile = verifNoCvList.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const d1Desktop = verifNoCvList.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const d1Other = verifNoCv - d1Mobile - d1Desktop;
    const d1MobilePct = verifNoCv > 0 ? Math.round((d1Mobile / verifNoCv) * 100) : 0;
    const d1DesktopPct = verifNoCv > 0 ? Math.round((d1Desktop / verifNoCv) * 100) : 0;

    // 2. Unggah CV tapi tidak klik lowongan sama sekali (klik = 0 & unik_click = 0) & breakdown device
    const cvNoClickList = data.filter((x) => x.cv_status === 'Yes' && (x.klik || 0) === 0 && (x.unik_click || 0) === 0);
    const cvNoClick = cvNoClickList.length;
    const pctCvNoClick = unggahCv > 0 ? ((cvNoClick / unggahCv) * 100).toFixed(1) : 0;
    const d2Mobile = cvNoClickList.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const d2Desktop = cvNoClickList.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const d2Other = cvNoClick - d2Mobile - d2Desktop;
    const d2MobilePct = cvNoClick > 0 ? Math.round((d2Mobile / cvNoClick) * 100) : 0;
    const d2DesktopPct = cvNoClick > 0 ? Math.round((d2Desktop / cvNoClick) * 100) : 0;

    // 3. Rata-rata dan Maksimum Klik Lowongan & breakdown device
    const allClicks = data.map((x) => x.klik || 0);
    const totalClicksSum = allClicks.reduce((a, b) => a + b, 0);
    const avgClickAll = (totalClicksSum / totalDaftar).toFixed(1);

    const clickers = data.filter((x) => (x.klik || 0) > 0);
    const activeClickersCount = clickers.length;
    const avgClickPerActive = clickers.length > 0 ? (clickers.reduce((a, b) => a + b.klik, 0) / clickers.length).toFixed(1) : 0;
    const maxClick = Math.max(...allClicks, 0);
    const clickMobile = clickers.filter((x) => (x.device || '').toLowerCase().includes('mobile')).length;
    const clickDesktop = clickers.filter((x) => (x.device || '').toLowerCase().includes('desktop')).length;
    const clickMobilePct = activeClickersCount > 0 ? Math.round((clickMobile / activeClickersCount) * 100) : 0;
    const clickDesktopPct = activeClickersCount > 0 ? Math.round((clickDesktop / activeClickersCount) * 100) : 0;

    return {
      totalDaftar,
      s1Mobile,
      s1Desktop,
      s1MobilePct,
      s1DesktopPct,
      verifOtp,
      pctVerif,
      pctVerifStep,
      s2Mobile,
      s2Desktop,
      s2MobilePct,
      s2DesktopPct,
      unggahCv,
      pctCv,
      pctCvStep,
      s3Mobile,
      s3Desktop,
      s3MobilePct,
      s3DesktopPct,
      klikUnik,
      pctKlikUnik,
      pctKlikUnikStep,
      s4Mobile,
      s4Desktop,
      s4MobilePct,
      s4DesktopPct,
      verifNoCv,
      pctVerifNoCv,
      d1Mobile,
      d1Desktop,
      d1Other,
      d1MobilePct,
      d1DesktopPct,
      cvNoClick,
      pctCvNoClick,
      d2Mobile,
      d2Desktop,
      d2Other,
      d2MobilePct,
      d2DesktopPct,
      totalClicksSum,
      avgClickPerActive,
      avgClickAll,
      maxClick,
      activeClickersCount,
      clickMobile,
      clickDesktop,
      clickMobilePct,
      clickDesktopPct
    };
  }, [data]);

  // Format tanggal WIB
  const formatTglWib = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).replace(',', ' -');
  };

  return (
    <div style={{ padding: '28px 36px', background: '#f8fafc', minHeight: '100vh', color: '#0f172a' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '10px' }}>
            Job Seeker Analytics
            <span style={{ fontSize: '11px', fontWeight: 600, background: '#e0e7ff', color: '#3730a3', padding: '3px 8px', borderRadius: '999px' }}>
              DB PRODUCTION
            </span>
          </h1>
          <p style={{ color: '#64748b', fontSize: '13px', margin: 0 }}>
            Monitoring pendaftaran pencari kerja, funnel konversi, verifikasi OTP, kelengkapan CV, dan analitik interaksi klik lamaran.
          </p>
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 14px',
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 500,
            cursor: loading ? 'not-allowed' : 'pointer'
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
          </svg>
          {loading ? 'Menyinkronkan...' : 'Refresh Data'}
        </button>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', background: '#fee2e2', color: '#b91c1c', borderRadius: '6px', marginBottom: '20px', fontSize: '13px' }}>
          {error}
        </div>
      )}

      {bagianGagal.length > 0 && (
        <div style={{ padding: '12px 16px', background: '#fef3c7', color: '#92400e', borderRadius: '6px', marginBottom: '20px', fontSize: '13px' }}>
          Sebagian data belum bisa dimuat: {bagianGagal.join(', ')}. Bagian lain tetap benar. Klik Refresh Data untuk mencoba lagi.
        </div>
      )}

      <FilterPeriode periode={periode} onChange={setPeriode} jumlah={data.length} total={semuaData.length} />

      <GrafikHarian pendaftar={data} periode={periode} />

      {/* ========================================================
          1. CARD FUNNEL KONVERSI PENDAFTAR UTAMA
          ======================================================== */}
      <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '22px 24px', marginBottom: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Funnel Konversi Pendaftar (Job Seeker Journey)
            </h2>
            <p style={{ fontSize: '12px', color: '#64748b', margin: '3px 0 0 0' }}>
              Perjalanan tahap pelamar dari registrasi hingga eksekusi klik lowongan
            </p>
          </div>
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#3b82f6', background: '#eff6ff', padding: '4px 10px', borderRadius: '999px' }}>
            Total {analyticsSummary.totalDaftar} Pendaftar
          </span>
        </div>

        {/* 4 Tahap Funnel Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '16px' }}>
          {/* Step 1: Daftar */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: '#3b82f6' }}></div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>1. Akun Terdaftar</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '6px 0 4px 0' }}>
                <span style={{ fontSize: '24px', fontWeight: 800, color: '#0f172a' }}>{analyticsSummary.totalDaftar}</span>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#3b82f6' }}>100%</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', color: '#94a3b8', marginBottom: '10px' }}>
                <span>Total seluruh pendaftar</span>
                <span style={{ color: '#64748b', fontWeight: 500 }}>Base: 100% (Baseline)</span>
              </div>
            </div>

            {/* Device breakdown */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px', fontSize: '11px', display: 'flex', gap: '8px', color: '#64748b' }}>
              <span>Mobile: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s1Mobile}</strong> ({analyticsSummary.s1MobilePct}%)</span>
              <span>•</span>
              <span>Desktop: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s1Desktop}</strong> ({analyticsSummary.s1DesktopPct}%)</span>
            </div>
          </div>

          {/* Step 2: Verif OTP */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: '#6366f1' }}></div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>2. Verifikasi OTP</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '6px 0 4px 0' }}>
                <span style={{ fontSize: '24px', fontWeight: 800, color: '#6366f1' }}>{analyticsSummary.verifOtp}</span>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#6366f1' }} title="Persentase dari total pendaftar">
                  {analyticsSummary.pctVerif}% <span style={{ fontSize: '10px', fontWeight: 500, color: '#94a3b8' }}>to total</span>
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', color: '#94a3b8', marginBottom: '10px' }}>
                <span>Akun lolos verifikasi</span>
                <span style={{ color: '#4f46e5', fontWeight: 600 }}>↳ {analyticsSummary.pctVerifStep}% dari tahap daftar</span>
              </div>
            </div>

            {/* Device breakdown */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px', fontSize: '11px', display: 'flex', gap: '8px', color: '#64748b' }}>
              <span>Mobile: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s2Mobile}</strong> ({analyticsSummary.s2MobilePct}%)</span>
              <span>•</span>
              <span>Desktop: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s2Desktop}</strong> ({analyticsSummary.s2DesktopPct}%)</span>
            </div>
          </div>

          {/* Step 3: Unggah CV */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: '#10b981' }}></div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>3. Unggah CV</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '6px 0 4px 0' }}>
                <span style={{ fontSize: '24px', fontWeight: 800, color: '#10b981' }}>{analyticsSummary.unggahCv}</span>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#10b981' }} title="Persentase dari total pendaftar">
                  {analyticsSummary.pctCv}% <span style={{ fontSize: '10px', fontWeight: 500, color: '#94a3b8' }}>to total</span>
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', color: '#94a3b8', marginBottom: '10px' }}>
                <span>Profil siap dilamar</span>
                <span style={{ color: '#059669', fontWeight: 600 }}>↳ {analyticsSummary.pctCvStep}% dari yang verif OTP</span>
              </div>
            </div>

            {/* Device breakdown */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px', fontSize: '11px', display: 'flex', gap: '8px', color: '#64748b' }}>
              <span>Mobile: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s3Mobile}</strong> ({analyticsSummary.s3MobilePct}%)</span>
              <span>•</span>
              <span>Desktop: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s3Desktop}</strong> ({analyticsSummary.s3DesktopPct}%)</span>
            </div>
          </div>

          {/* Step 4: Klik Unik Lowongan */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: '#f59e0b' }}></div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>4. Klik Unik Lowongan</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '6px 0 4px 0' }}>
                <span style={{ fontSize: '24px', fontWeight: 800, color: '#f59e0b' }}>{analyticsSummary.klikUnik}</span>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#f59e0b' }} title="Persentase dari total pendaftar">
                  {analyticsSummary.pctKlikUnik}% <span style={{ fontSize: '10px', fontWeight: 500, color: '#94a3b8' }}>to total</span>
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', color: '#94a3b8', marginBottom: '10px' }}>
                <span>User aktif melamar</span>
                <span style={{ color: '#d97706', fontWeight: 600 }}>↳ {analyticsSummary.pctKlikUnikStep}% dari yang unggah CV</span>
              </div>
            </div>

            {/* Device breakdown */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px', fontSize: '11px', display: 'flex', gap: '8px', color: '#64748b' }}>
              <span>Mobile: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s4Mobile}</strong> ({analyticsSummary.s4MobilePct}%)</span>
              <span>•</span>
              <span>Desktop: <strong style={{ color: '#0f172a' }}>{analyticsSummary.s4Desktop}</strong> ({analyticsSummary.s4DesktopPct}%)</span>
            </div>
          </div>
        </div>

        {/* Visual Progress Bar Funnel Berjenjang */}
        <div style={{ background: '#f1f5f9', borderRadius: '8px', padding: '12px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
            <span>Visualisasi Drop-off Funnel</span>
            <span>Konversi Akhir (Daftar &rarr; Klik Unik): {analyticsSummary.pctKlikUnik}%</span>
          </div>
          <div style={{ display: 'flex', height: '14px', borderRadius: '7px', overflow: 'hidden', background: '#e2e8f0', gap: '2px' }}>
            <div style={{ width: `${analyticsSummary.pctKlikUnik}%`, background: '#f59e0b', transition: 'width 0.3s' }} title={`Klik Unik: ${analyticsSummary.pctKlikUnik}%`} />
            <div style={{ width: `${Math.max(0, analyticsSummary.pctCv - analyticsSummary.pctKlikUnik)}%`, background: '#10b981', transition: 'width 0.3s' }} title={`Unggah CV: ${analyticsSummary.pctCv}%`} />
            <div style={{ width: `${Math.max(0, analyticsSummary.pctVerif - analyticsSummary.pctCv)}%`, background: '#6366f1', transition: 'width 0.3s' }} title={`Verif OTP: ${analyticsSummary.pctVerif}%`} />
            <div style={{ width: `${Math.max(0, 100 - analyticsSummary.pctVerif)}%`, background: '#94a3b8', transition: 'width 0.3s' }} title="Drop-off di Awal" />
          </div>
        </div>
      </div>

      {/* ========================================================
          2. KARTU ANALISIS DROP-OFF & POLA KLIK (DENGAN BREAKDOWN DEVICE)
          ======================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {/* Drop-off Card 1: Verif OTP tapi tidak unggah CV */}
        <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#b91c1c', background: '#fee2e2', padding: '3px 8px', borderRadius: '4px' }}>
                Drop-off di CV
              </span>
              <span style={{ fontSize: '12px', color: '#64748b' }}>{analyticsSummary.verifNoCv} dari {analyticsSummary.verifOtp} akun</span>
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
              Verif OTP tapi Tidak Unggah CV
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
              <span style={{ fontSize: '28px', fontWeight: 800, color: '#b91c1c' }}>{analyticsSummary.pctVerifNoCv}%</span>
              <span style={{ fontSize: '13px', color: '#64748b' }}>({analyticsSummary.verifNoCv} orang)</span>
            </div>
            <p style={{ fontSize: '12px', color: '#94a3b8', margin: '6px 0 14px 0' }}>
              Pengguna sudah memverifikasi OTP namun belum mengunggah CV.
            </p>
          </div>

          {/* Device Breakdown Pill */}
          <div style={{ background: '#f8fafc', border: '1px solid #f1f5f9', borderRadius: '8px', padding: '10px 12px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
              Distribusi Perangkat Drop-off:
            </div>
            <div style={{ display: 'flex', gap: '10px', fontSize: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#334155', fontWeight: 600 }}>
                Mobile: <strong style={{ color: '#b91c1c' }}>{analyticsSummary.d1Mobile} akun</strong> ({analyticsSummary.d1MobilePct}%)
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#64748b' }}>
                Desktop: <strong>{analyticsSummary.d1Desktop} akun</strong> ({analyticsSummary.d1DesktopPct}%)
              </span>
            </div>
          </div>
        </div>

        {/* Drop-off Card 2: Unggah CV tapi tidak klik lowongan sama sekali */}
        <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#c2410c', background: '#ffedd5', padding: '3px 8px', borderRadius: '4px' }}>
                Drop-off di Lamaran
              </span>
              <span style={{ fontSize: '12px', color: '#64748b' }}>{analyticsSummary.cvNoClick} dari {analyticsSummary.unggahCv} akun</span>
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
              Unggah CV tapi Tidak Klik Lowongan
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
              <span style={{ fontSize: '28px', fontWeight: 800, color: '#ea580c' }}>{analyticsSummary.pctCvNoClick}%</span>
              <span style={{ fontSize: '13px', color: '#64748b' }}>({analyticsSummary.cvNoClick} orang)</span>
            </div>
            <p style={{ fontSize: '12px', color: '#94a3b8', margin: '6px 0 14px 0' }}>
              Pelamar pasif: CV sudah siap namun belum pernah klik tombol lamar.
            </p>
          </div>

          {/* Device Breakdown Pill */}
          <div style={{ background: '#f8fafc', border: '1px solid #f1f5f9', borderRadius: '8px', padding: '10px 12px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
              Distribusi Perangkat Drop-off:
            </div>
            <div style={{ display: 'flex', gap: '10px', fontSize: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#334155', fontWeight: 600 }}>
                Mobile: <strong style={{ color: '#ea580c' }}>{analyticsSummary.d2Mobile} akun</strong> ({analyticsSummary.d2MobilePct}%)
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#64748b' }}>
                Desktop: <strong>{analyticsSummary.d2Desktop} akun</strong> ({analyticsSummary.d2DesktopPct}%)
              </span>
            </div>
          </div>
        </div>

        {/* Behavior Card 3: Rata-rata dan Paling Banyak Klik */}
        <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '3px 8px', borderRadius: '4px' }}>
                Perilaku Lamar
              </span>
              <span style={{ fontSize: '12px', color: '#64748b' }}>Total {analyticsSummary.totalClicksSum} klik</span>
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '8px' }}>
              Rata-rata &amp; Maksimum Klik Lowongan
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '10px 14px', borderRadius: '8px', border: '1px solid #f1f5f9', marginBottom: '14px' }}>
              <div>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>Rata-rata (Per Akun Aktif)</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#0284c7' }}>
                  {analyticsSummary.avgClickPerActive} <span style={{ fontSize: '12px', fontWeight: 500 }}>loker</span>
                </div>
                <div style={{ fontSize: '10px', color: '#94a3b8' }}>({analyticsSummary.avgClickAll} dari semua user)</div>
              </div>
              <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: '16px' }}>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>Paling Banyak Diklik</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#15803d' }}>
                  {analyticsSummary.maxClick} <span style={{ fontSize: '12px', fontWeight: 500 }}>loker</span>
                </div>
                <div style={{ fontSize: '10px', color: '#94a3b8' }}>Maksimum per 1 orang</div>
              </div>
            </div>
          </div>

          {/* Device Breakdown Pill */}
          <div style={{ background: '#f8fafc', border: '1px solid #f1f5f9', borderRadius: '8px', padding: '10px 12px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
              Perangkat Pelamar yang Aktif Klik:
            </div>
            <div style={{ display: 'flex', gap: '10px', fontSize: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#334155', fontWeight: 600 }}>
                Mobile: <strong style={{ color: '#0284c7' }}>{analyticsSummary.clickMobile} akun</strong> ({analyticsSummary.clickMobilePct}%)
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#64748b' }}>
                Desktop: <strong>{analyticsSummary.clickDesktop} akun</strong> ({analyticsSummary.clickDesktopPct}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          3. KATALOG & DISTRIBUSI LOWONGAN BERDASARKAN SUMBER PORTAL
          ======================================================== */}
      <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '22px 24px', marginBottom: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              Distribusi Lowongan Berdasarkan Sumber Portal
              <span style={{ fontSize: '11px', fontWeight: 600, background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '999px' }}>
                Semua waktu · tidak ikut filter periode
              </span>
              <span style={{ fontSize: '11px', fontWeight: 600, background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '999px' }}>
                Total Supply
              </span>
            </h2>
            <p style={{ fontSize: '12px', color: '#64748b', margin: '3px 0 0 0' }}>
              Rincian ketersediaan lowongan, transparansi informasi gaji, dan 5 persebaran kota terbesar per portal
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', background: '#f8fafc', padding: '6px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              Total Seluruh Lowongan: <span style={{ color: '#2563eb' }}>{portalSummary.reduce((acc, curr) => acc + (Number(curr.total_lowongan) || 0), 0).toLocaleString('id-ID')}</span> loker
            </span>
            {portalSummary.length > 4 && (
              <button
                type="button"
                onClick={() => setIsPortalExpanded(!isPortalExpanded)}
                style={{
                  background: isPortalExpanded ? '#f1f5f9' : '#eff6ff',
                  color: isPortalExpanded ? '#475569' : '#2563eb',
                  border: `1px solid ${isPortalExpanded ? '#cbd5e1' : '#bfdbfe'}`,
                  borderRadius: '8px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                {isPortalExpanded ? 'Sembunyikan' : `Tampilkan Semua (${portalSummary.length})`}
                <span>{isPortalExpanded ? '▲' : '▼'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Grid Card per Portal (Default 1 baris / 4 portal) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
          {(isPortalExpanded ? portalSummary : portalSummary.slice(0, 4)).map((item, idx) => {
            const total = Number(item.total_lowongan) || 0;
            const gaji = Number(item.ada_gaji) || 0;
            const pctGaji = total > 0 ? Math.round((gaji / total) * 100) : 0;
            const portalName = item.portal === 'luna' ? 'Luna (Direct Recruiter)' : item.portal.charAt(0).toUpperCase() + item.portal.slice(1);

            return (
              <div
                key={idx}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                }}
              >
                <div>
                  {/* Header Portal */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                    <div>
                      <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                        {portalName}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 700, background: '#ffffff', color: '#475569', padding: '2px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      #{idx + 1}
                    </span>
                  </div>

                  {/* Metrik Total & Gaji */}
                  <div style={{ display: 'flex', gap: '12px', background: '#ffffff', padding: '10px 12px', borderRadius: '8px', border: '1px solid #f1f5f9', marginBottom: '14px' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>Total Lowongan</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                        {total.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: '12px', flex: 1.2 }}>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>Cantumkan Gaji</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#10b981' }}>
                        {gaji.toLocaleString('id-ID')} <span style={{ fontSize: '11px', fontWeight: 600, color: '#059669' }}>({pctGaji}%)</span>
                      </div>
                    </div>
                  </div>

                  {/* 5 Persebaran Kota Terbesar */}
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                      Top 5 Persebaran Kota:
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      {item.top_cities && item.top_cities.length > 0 ? (
                        item.top_cities.map((c, cIdx) => (
                          <div
                            key={cIdx}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '11px',
                              background: '#ffffff',
                              padding: '5px 8px',
                              borderRadius: '6px',
                              border: '1px solid #f1f5f9'
                            }}
                          >
                            <span style={{ color: '#334155', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '190px' }} title={c.city}>
                              {cIdx + 1}. {c.city}
                            </span>
                            <span style={{ fontWeight: 700, color: '#2563eb', whiteSpace: 'nowrap' }}>
                              {Number(c.count).toLocaleString('id-ID')} loker
                            </span>
                          </div>
                        ))
                      ) : (
                        <span style={{ fontSize: '11px', color: '#94a3b8' }}>Tidak ada data lokasi</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================
          4. PERSEBARAN KATEGORI PROFESI LOWONGAN (OTOMATIS TERKLASIFIKASI)
          ======================================================== */}
      <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '22px 24px', marginBottom: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              Persebaran Kategori Profesi Lowongan
              <span style={{ fontSize: '11px', fontWeight: 600, background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '999px' }}>
                Semua waktu · tidak ikut filter periode
              </span>
              <span style={{ fontSize: '11px', fontWeight: 600, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '999px' }}>
                Auto-Classified (Live DB)
              </span>
            </h2>
            <p style={{ fontSize: '12px', color: '#64748b', margin: '3px 0 0 0' }}>
              Pengelompokan otomatis berdasarkan kata kunci posisi lowongan, rincian transparansi upah, top kota, dan jabatan paling populer
            </p>
          </div>
          <div>
            {categorySummary.length > 4 && (
              <button
                type="button"
                onClick={() => setIsCategoryExpanded(!isCategoryExpanded)}
                style={{
                  background: isCategoryExpanded ? '#f1f5f9' : '#eff6ff',
                  color: isCategoryExpanded ? '#475569' : '#2563eb',
                  border: `1px solid ${isCategoryExpanded ? '#cbd5e1' : '#bfdbfe'}`,
                  borderRadius: '8px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                {isCategoryExpanded ? 'Sembunyikan' : `Tampilkan Semua (${categorySummary.length})`}
                <span>{isCategoryExpanded ? '▲' : '▼'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Grid Card per Kategori Profesi (Default 1 baris / 4 kategori) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
          {(isCategoryExpanded ? categorySummary : categorySummary.slice(0, 4)).map((cat, idx) => {
            const total = Number(cat.total_lowongan) || 0;
            const gaji = Number(cat.ada_gaji) || 0;
            const pctGaji = total > 0 ? Math.round((gaji / total) * 100) : 0;

            return (
              <div
                key={idx}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                }}
              >
                <div>
                  {/* Header Kategori */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                        {cat.kategori}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>
                        Porsi Supply: <strong style={{ color: '#2563eb' }}>{cat.persentase}%</strong>
                      </div>
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 700, background: '#ffffff', color: '#475569', padding: '2px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      #{idx + 1}
                    </span>
                  </div>

                  {/* Metrik Total & Gaji */}
                  <div style={{ display: 'flex', gap: '12px', background: '#ffffff', padding: '10px 12px', borderRadius: '8px', border: '1px solid #f1f5f9', marginBottom: '12px' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>Total Loker</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                        {total.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: '12px', flex: 1.2 }}>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>Ada Gaji</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#10b981' }}>
                        {gaji.toLocaleString('id-ID')} <span style={{ fontSize: '11px', fontWeight: 600, color: '#059669' }}>({pctGaji}%)</span>
                      </div>
                    </div>
                  </div>

                  {/* Top 3 Jabatan Terpopuler */}
                  <div style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                      Jabatan Populer:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                      {cat.top_titles && cat.top_titles.length > 0 ? (
                        cat.top_titles.map((t, tIdx) => (
                          <span
                            key={tIdx}
                            style={{
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              color: '#334155',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 500
                            }}
                            title={`${t.count} loker`}
                          >
                            {t.title} <span style={{ color: '#94a3b8', fontSize: '10px' }}>({t.count})</span>
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: '11px', color: '#94a3b8' }}>-</span>
                      )}
                    </div>
                  </div>

                  {/* Top 3 Persebaran Kota */}
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                      Top 3 Kota Terbesar:
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {cat.top_cities && cat.top_cities.length > 0 ? (
                        cat.top_cities.map((c, cIdx) => (
                          <div
                            key={cIdx}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '11px',
                              background: '#ffffff',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              border: '1px solid #f1f5f9'
                            }}
                          >
                            <span style={{ color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '190px' }} title={c.city}>
                              {cIdx + 1}. {c.city}
                            </span>
                            <span style={{ fontWeight: 700, color: '#2563eb' }}>
                              {Number(c.count).toLocaleString('id-ID')}
                            </span>
                          </div>
                        ))
                      ) : (
                        <span style={{ fontSize: '11px', color: '#94a3b8' }}>-</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================
          5. ANALISIS KEBUTUHAN POSISI (DEMAND VS SUPPLY LOWONGAN)
          ======================================================== */}
      <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '22px 24px', marginBottom: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              Posisi / Keyword Yang Dicari User vs Ketersediaan Lowongan
              <span style={{ fontSize: '11px', fontWeight: 600, background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '999px' }}>
                Demand vs Supply Mismatch Analysis
              </span>
            </h2>
            <p style={{ fontSize: '12px', color: '#64748b', margin: '3px 0 0 0' }}>
              Perbandingan posisi pekerjaan yang dicari kandidat dengan ketersediaan lowongan nyata di database (apakah drop-off terjadi karena stok lowongan yang dicari kosong?)
            </p>
          </div>
          <div>
            {positionDemand.length > 5 && (
              <button
                type="button"
                onClick={() => setIsDemandExpanded(!isDemandExpanded)}
                style={{
                  background: isDemandExpanded ? '#f1f5f9' : '#eff6ff',
                  color: isDemandExpanded ? '#475569' : '#2563eb',
                  border: `1px solid ${isDemandExpanded ? '#cbd5e1' : '#bfdbfe'}`,
                  borderRadius: '8px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                {isDemandExpanded ? 'Sembunyikan' : `Tampilkan Semua (${positionDemand.length} Posisi)`}
                <span>{isDemandExpanded ? '▲' : '▼'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tabel / List Demand vs Supply */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600, fontSize: '12px', userSelect: 'none' }}>
              <tr>
                <th style={{ padding: '10px 14px', width: '50px' }}>#</th>
                <th 
                  onClick={() => handleDemandSort('target_position')}
                  style={{ padding: '10px 14px', cursor: 'pointer', transition: 'color 0.15s' }}
                  title="Klik untuk mengurutkan berdasarkan Nama Posisi"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>Posisi Yang Dicari Job Seeker</span>
                    <span style={{ fontSize: '11px', color: demandSortField === 'target_position' ? '#2563eb' : '#94a3b8' }}>
                      {demandSortField === 'target_position' ? (demandSortOrder === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </div>
                </th>
                <th 
                  onClick={() => handleDemandSort('total_pencari')}
                  style={{ padding: '10px 14px', textAlign: 'center', cursor: 'pointer' }}
                  title="Klik untuk mengurutkan berdasarkan Jumlah Peminat"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <span>Peminat (Demand)</span>
                    <span style={{ fontSize: '11px', color: demandSortField === 'total_pencari' ? '#2563eb' : '#94a3b8' }}>
                      {demandSortField === 'total_pencari' ? (demandSortOrder === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </div>
                </th>
                <th 
                  onClick={() => handleDemandSort('exact_supply_count')}
                  style={{ padding: '10px 14px', textAlign: 'center', cursor: 'pointer' }}
                  title="Klik untuk mengurutkan berdasarkan Stok Lowongan Persis"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <span>Stok Judul Persis (Exact)</span>
                    <span style={{ fontSize: '11px', color: demandSortField === 'exact_supply_count' ? '#2563eb' : '#94a3b8' }}>
                      {demandSortField === 'exact_supply_count' ? (demandSortOrder === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </div>
                </th>
                <th 
                  onClick={() => handleDemandSort('related_supply_count')}
                  style={{ padding: '10px 14px', textAlign: 'center', cursor: 'pointer' }}
                  title="Klik untuk mengurutkan berdasarkan Stok Lowongan Terkait"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <span>Stok Terkait (Related)</span>
                    <span style={{ fontSize: '11px', color: demandSortField === 'related_supply_count' ? '#2563eb' : '#94a3b8' }}>
                      {demandSortField === 'related_supply_count' ? (demandSortOrder === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </div>
                </th>
                <th style={{ padding: '10px 14px', textAlign: 'center' }}>Status Ketersediaan</th>
                <th style={{ padding: '10px 14px' }}>Insight &amp; Pengaruh Drop-off</th>
                <th style={{ padding: '10px 14px', textAlign: 'center', width: '100px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody style={{ divideY: '1px solid #f1f5f9' }}>
              {(isDemandExpanded ? sortedPositionDemand : sortedPositionDemand.slice(0, 5)).map((item, idx) => {
                const pencari = Number(item.total_pencari) || 0;
                const exact = Number(item.exact_supply_count) || 0;
                const related = Number(item.related_supply_count) || 0;

                // Status logic
                let badgeBg = '#dcfce7';
                let badgeColor = '#15803d';
                let statusLabel = 'Melimpah';
                let insight = 'Stok lowongan aman & relevan tersedia banyak.';

                if (exact === 0 && related === 0) {
                  badgeBg = '#fee2e2';
                  badgeColor = '#b91c1c';
                  statusLabel = 'Kosong (Gap Fatal)';
                  insight = 'Penyebab drop-off tinggi! Pengguna tidak menemukan satupun loker.';
                } else if (exact === 0 && related > 0) {
                  badgeBg = '#ffedd5';
                  badgeColor = '#c2410c';
                  statusLabel = 'Perlu Keyword Mapping';
                  insight = `Judul persis 0, namun ada ${related.toLocaleString('id-ID')} lowongan serupa (contoh sinonim/English).`;
                } else if (exact < 5) {
                  badgeBg = '#fef3c7';
                  badgeColor = '#b45309';
                  statusLabel = 'Pilihan Terbatas';
                  insight = `Hanya ada ${exact} lowongan persis, berpotensi membuat pelamar cepat selesai/keluar.`;
                }

                return (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                    <td style={{ padding: '12px 14px', fontWeight: 600, color: '#64748b' }}>#{idx + 1}</td>
                    <td style={{ padding: '12px 14px' }}>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>{item.target_position}</span>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <span style={{ fontWeight: 700, color: '#2563eb', background: '#eff6ff', padding: '3px 10px', borderRadius: '999px', fontSize: '12px' }}>
                        {pencari} pencari
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <strong style={{ color: exact > 0 ? '#0f172a' : '#b91c1c' }}>
                        {exact.toLocaleString('id-ID')}
                      </strong>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <span style={{ color: '#059669', fontWeight: 600 }}>
                        {related.toLocaleString('id-ID')} loker
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <span style={{ fontSize: '11px', fontWeight: 700, background: badgeBg, color: badgeColor, padding: '3px 8px', borderRadius: '6px', whiteSpace: 'nowrap' }}>
                        {statusLabel}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', fontSize: '12px', color: '#475569' }}>
                      {insight}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedDemandDetail(item)}
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          color: '#2563eb',
                          borderRadius: '6px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          whiteSpace: 'nowrap'
                        }}
                        title={`Lihat detail ${pencari} pelamar`}
                      >
                        Lihat Detail ({pencari})
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================
          MODAL DETAIL JOB SEEKER PEMINAT POSISI
          ======================================================== */}
      {selectedDemandDetail && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
          onClick={() => setSelectedDemandDetail(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '14px',
              maxWidth: '750px',
              width: '100%',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                    {selectedDemandDetail.target_position}
                  </h3>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: '999px' }}>
                    {selectedDemandDetail.total_pencari} Pencari
                  </span>
                </div>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  Daftar pelamar yang memilih posisi ini pada preferensi kerja, beserta status aktivitas lamarannya
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDemandDetail(null)}
                style={{
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px',
                  color: '#64748b',
                  cursor: 'pointer'
                }}
              >
                ✕
              </button>
            </div>

            {/* Modal Sub-metric Summary */}
            <div style={{ background: '#f8fafc', padding: '12px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '16px', fontSize: '12px', flexWrap: 'wrap' }}>
              <div style={{ color: '#475569' }}>
                Stok Loker Persis: <strong style={{ color: '#0f172a' }}>{Number(selectedDemandDetail.exact_supply_count).toLocaleString('id-ID')}</strong>
              </div>
              <div style={{ color: '#475569' }}>
                Stok Terkait: <strong style={{ color: '#059669' }}>{Number(selectedDemandDetail.related_supply_count).toLocaleString('id-ID')}</strong>
              </div>
              <div style={{ color: '#475569' }}>
                Aktif Klik: <strong style={{ color: '#2563eb' }}>
                  {(selectedDemandDetail.job_seekers || []).filter(s => (s.unik_click || 0) > 0).length} dari {selectedDemandDetail.total_pencari} orang
                </strong>
              </div>
            </div>

            {/* Modal Table / List */}
            <div style={{ padding: '0', overflowY: 'auto', flex: 1 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
                <thead style={{ background: '#f8fafc', position: 'sticky', top: 0, borderBottom: '1px solid #e2e8f0', color: '#64748b', fontWeight: 600 }}>
                  <tr>
                    <th style={{ padding: '10px 18px', width: '40px' }}>#</th>
                    <th style={{ padding: '10px 18px' }}>Nama Lengkap</th>
                    <th style={{ padding: '10px 18px' }}>Email</th>
                    <th style={{ padding: '10px 18px', textAlign: 'center' }}>Unik Klik Lowongan</th>
                    <th style={{ padding: '10px 18px', textAlign: 'center' }}>Status CV</th>
                    <th style={{ padding: '10px 18px', textAlign: 'center' }}>Device</th>
                  </tr>
                </thead>
                <tbody style={{ divideY: '1px solid #f1f5f9' }}>
                  {selectedDemandDetail.job_seekers && selectedDemandDetail.job_seekers.length > 0 ? (
                    selectedDemandDetail.job_seekers.map((seeker, sIdx) => {
                      const uClick = seeker.unik_click || 0;
                      return (
                        <tr key={sIdx} style={{ borderBottom: '1px solid #f1f5f9', background: sIdx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                          <td style={{ padding: '10px 18px', color: '#94a3b8', fontWeight: 600 }}>{sIdx + 1}</td>
                          <td style={{ padding: '10px 18px' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{seeker.nama_lengkap || '-'}</div>
                            <div style={{ fontSize: '10px', color: '#94a3b8' }}>ID: {seeker.user_id ? `${seeker.user_id.slice(0, 8)}...` : '-'}</div>
                          </td>
                          <td style={{ padding: '10px 18px', color: '#334155' }}>
                            {seeker.email || '-'}
                          </td>
                          <td style={{ padding: '10px 18px', textAlign: 'center' }}>
                            <span style={{
                              fontWeight: 700,
                              fontSize: '12px',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: uClick > 0 ? '#fef3c7' : '#f1f5f9',
                              color: uClick > 0 ? '#b45309' : '#94a3b8'
                            }}>
                              {uClick} unik klik
                            </span>
                          </td>
                          <td style={{ padding: '10px 18px', textAlign: 'center' }}>
                            <span style={{
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 600,
                              background: seeker.cv_status === 'Yes' ? '#dcfce7' : '#fee2e2',
                              color: seeker.cv_status === 'Yes' ? '#15803d' : '#b91c1c'
                            }}>
                              {seeker.cv_status === 'Yes' ? 'CV Ada' : 'Belum Upload'}
                            </span>
                          </td>
                          <td style={{ padding: '10px 18px', textAlign: 'center', color: '#64748b' }}>
                            {seeker.device || '-'}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="6" style={{ padding: '30px', textAlign: 'center', color: '#94a3b8' }}>
                        Tidak ada detail job seeker yang ditemukan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Modal Footer */}
            <div style={{ padding: '14px 24px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setSelectedDemandDetail(null)}
                style={{
                  background: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '7px 18px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      <div style={{ background: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
        {/* Table Filter Bar Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontWeight: 700, fontSize: '15px' }}>Daftar Jobseeker</span>
            <span style={{ fontSize: '12px', background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '999px', fontWeight: 600 }}>
              {filteredData.length} baris
            </span>
            <span style={{ fontSize: '11px', color: '#94a3b8' }}>Pencarian dan filter di sini hanya untuk tabel</span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Search */}
            <input
              type="text"
              placeholder="Cari user, email, campaign..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                padding: '6px 12px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                fontSize: '12px',
                width: '180px'
              }}
            />

            {/* Filter CV */}
            <select
              value={cvFilter}
              onChange={(e) => setCvFilter(e.target.value)}
              style={{ padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', background: '#fff' }}
            >
              <option value="ALL">Semua CV</option>
              <option value="YES">CV: Yes</option>
              <option value="NO">CV: No</option>
            </select>

            {/* Filter OTP */}
            <select
              value={otpFilter}
              onChange={(e) => setOtpFilter(e.target.value)}
              style={{ padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', background: '#fff' }}
            >
              <option value="ALL">Semua OTP</option>
              <option value="VERIFIED">OTP: Verified</option>
              <option value="PENDING">OTP: Pending</option>
            </select>

            {/* Filter Tipe */}
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              style={{ padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', background: '#fff' }}
            >
              <option value="ALL">Semua Tipe</option>
              <option value="PAID">Paid</option>
              <option value="ORGANIK">Organik</option>
            </select>

            {/* Tombol Toggle Filter Query Builder (Advance) */}
            <button
              type="button"
              onClick={() => setIsAdvFilterOpen(!isAdvFilterOpen)}
              style={{
                background: isAdvFilterOpen || advFilters.some(f => f.value) ? '#eff6ff' : '#f8fafc',
                border: `1px solid ${isAdvFilterOpen || advFilters.some(f => f.value) ? '#93c5fd' : '#cbd5e1'}`,
                color: isAdvFilterOpen || advFilters.some(f => f.value) ? '#2563eb' : '#475569',
                borderRadius: '6px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <span>⚙️ Filter Lanjutan</span>
              {advFilters.filter(f => f.value || f.operator === 'is_empty' || f.operator === 'is_not_empty').length > 0 && (
                <span style={{
                  background: '#2563eb',
                  color: '#fff',
                  borderRadius: '999px',
                  padding: '1px 6px',
                  fontSize: '10px'
                }}>
                  {advFilters.filter(f => f.value || f.operator === 'is_empty' || f.operator === 'is_not_empty').length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Panel Filter Lanjutan (Query Builder Bar) */}
        {isAdvFilterOpen && (
          <div style={{ background: '#f8fafc', padding: '16px 20px', borderBottom: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Custom Query Filter (Kombinasi Kondisi):</span>
                <span style={{ fontSize: '11px', fontWeight: 500, color: '#64748b' }}>
                  Filter data berdasarkan kolom tertentu (angka =, &gt;, &lt;, teks mengandung kata, dsb)
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={addAdvFilter}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    padding: '4px 10px',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#2563eb',
                    cursor: 'pointer'
                  }}
                >
                  + Tambah Kondisi
                </button>
                {advFilters.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAdvFilters}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#b91c1c',
                      fontSize: '11px',
                      cursor: 'pointer',
                      fontWeight: 600
                    }}
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            </div>

            {advFilters.length === 0 ? (
              <div style={{ fontSize: '12px', color: '#94a3b8', fontStyle: 'italic', padding: '6px 0' }}>
                Belum ada filter khusus yang aktif. Klik "+ Tambah Kondisi" untuk memfilter kolom tertentu.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {advFilters.map((f, fIdx) => {
                  const colDef = ADV_FILTER_COLUMNS.find(c => c.value === f.field) || ADV_FILTER_COLUMNS[0];
                  return (
                    <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#94a3b8', width: '24px' }}>
                        {fIdx === 0 ? 'WHERE' : 'AND'}
                      </span>

                      {/* Dropdown Kolom */}
                      <select
                        value={f.field}
                        onChange={(e) => updateAdvFilter(f.id, 'field', e.target.value)}
                        style={{
                          padding: '5px 8px',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          fontSize: '12px',
                          background: '#fff',
                          fontWeight: 600
                        }}
                      >
                        {ADV_FILTER_COLUMNS.map(col => (
                          <option key={col.value} value={col.value}>{col.label}</option>
                        ))}
                      </select>

                      {/* Dropdown Operator Sesuai Tipe Kolom */}
                      <select
                        value={f.operator}
                        onChange={(e) => updateAdvFilter(f.id, 'operator', e.target.value)}
                        style={{
                          padding: '5px 8px',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          fontSize: '12px',
                          background: '#fff'
                        }}
                      >
                        {colDef.type === 'number' ? (
                          <>
                            <option value="eq">sama dengan (=)</option>
                            <option value="gte">lebih besar sama dengan (&gt;=)</option>
                            <option value="lte">lebih kecil sama dengan (&lt;=)</option>
                            <option value="gt">lebih besar (&gt;)</option>
                            <option value="lt">lebih kecil (&lt;)</option>
                            <option value="neq">tidak sama dengan (!=)</option>
                          </>
                        ) : colDef.type === 'array' ? (
                          <>
                            <option value="contains">mengandung kata / posisi</option>
                            <option value="not_contains">tidak mengandung kata</option>
                            <option value="is_empty">kosong (belum pilih posisi)</option>
                            <option value="is_not_empty">sudah pilih posisi</option>
                          </>
                        ) : colDef.type === 'select' ? (
                          <>
                            <option value="eq">sama dengan (=)</option>
                            <option value="neq">tidak sama dengan (!=)</option>
                          </>
                        ) : (
                          <>
                            <option value="contains">mengandung kata (contains)</option>
                            <option value="not_contains">tidak mengandung kata</option>
                            <option value="eq">sama persis (=)</option>
                            <option value="neq">tidak sama persis (!=)</option>
                          </>
                        )}
                      </select>

                      {/* Input Nilai / Select Option */}
                      {f.operator !== 'is_empty' && f.operator !== 'is_not_empty' && (
                        colDef.type === 'select' ? (
                          <select
                            value={f.value}
                            onChange={(e) => updateAdvFilter(f.id, 'value', e.target.value)}
                            style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', background: '#fff' }}
                          >
                            {colDef.options.map(opt => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={colDef.type === 'number' ? 'number' : 'text'}
                            placeholder={colDef.type === 'number' ? '0' : 'Ketik nilai pencarian...'}
                            value={f.value}
                            onChange={(e) => updateAdvFilter(f.id, 'value', e.target.value)}
                            style={{
                              padding: '5px 10px',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              fontSize: '12px',
                              width: colDef.type === 'number' ? '100px' : '220px',
                              background: '#fff'
                            }}
                          />
                        )
                      )}

                      {/* Tombol Hapus Kondisi */}
                      <button
                        type="button"
                        onClick={() => removeAdvFilter(f.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#94a3b8',
                          fontSize: '14px',
                          cursor: 'pointer',
                          padding: '2px 6px'
                        }}
                        title="Hapus filter ini"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tabel Data Persis Format Screenshot & Query Terakhir */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: '12px', fontWeight: 600 }}>
                <th style={{ padding: '12px 14px', width: '40px', textAlign: 'center' }}>#</th>
                <th style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>Tgl Daftar</th>
                <th style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>User ID</th>
                <th style={{ padding: '12px 14px' }}>Nama User</th>
                <th style={{ padding: '12px 14px' }}>Email</th>
                <th style={{ padding: '12px 14px', textAlign: 'center', background: '#fef3c7' }}>CV</th>
                <th style={{ padding: '12px 14px', textAlign: 'center', background: '#fef3c7' }}>Klik</th>
                <th style={{ padding: '12px 14px', textAlign: 'center', background: '#fef3c7' }}>Unik Klik</th>
                <th style={{ padding: '12px 14px', minWidth: '180px' }}>Posisi Yang Diinginkan</th>
                <th style={{ padding: '12px 14px', textAlign: 'center', background: '#eff6ff', whiteSpace: 'nowrap' }} title="Estimasi jumlah lowongan yang muncul di portal pelamar dengan algoritma pencarian sistem eksisting">
                  Loker Pola Sistem
                </th>
                <th style={{ padding: '12px 14px', textAlign: 'center', background: '#f0fdf4', whiteSpace: 'nowrap' }} title="Total ketersediaan lowongan terkait (related supply) di database untuk kata kunci posisi tersebut">
                  Total Related
                </th>
                <th style={{ padding: '12px 14px', textAlign: 'center', background: '#f8fafc', whiteSpace: 'nowrap' }} title="Selisih perbandingan antara Total Related Supply dengan Lowongan yang ditangkap sistem">
                  Gap Supply
                </th>
                <th style={{ padding: '12px 14px' }}>UTM Source</th>
                <th style={{ padding: '12px 14px', textAlign: 'center' }}>Tipe</th>
                <th style={{ padding: '12px 14px' }}>UTM Medium</th>
                <th style={{ padding: '12px 14px' }}>UTM Campaign</th>
                <th style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>Device</th>
                <th style={{ padding: '12px 14px', textAlign: 'center' }}>Status OTP</th>
                <th style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>Tgl Verifikasi OTP</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="15" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                    Sedang memuat data dari DB Production...
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan="15" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                    Tidak ada data pendaftar yang cocok.
                  </td>
                </tr>
              ) : (
                barisHalaman.map((item, idx) => (
                  <tr key={mulaiBaris + idx} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s ease' }}>
                    <td style={{ padding: '12px 14px', textAlign: 'center', color: '#94a3b8', fontSize: '11px' }}>{mulaiBaris + idx + 1}</td>
                    <td style={{ padding: '12px 14px', whiteSpace: 'nowrap', fontSize: '12px', color: '#334155' }}>
                      {formatTglWib(item.created_at)}
                    </td>
                    <td style={{ padding: '12px 14px', fontFamily: 'monospace', fontWeight: 600, color: '#6366f1' }}>
                      {item.user_id}
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 600, color: '#0f172a' }}>
                      {item.nama_lengkap}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px' }}>
                      {item.email}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', background: '#fffbeb' }}>
                      <span style={{
                        fontWeight: 700,
                        fontSize: '12px',
                        color: item.cv_status === 'Yes' ? '#15803d' : '#94a3b8'
                      }}>
                        {item.cv_status}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', background: '#fffbeb', fontWeight: 700, color: item.klik > 0 ? '#b45309' : '#94a3b8' }}>
                      {item.klik}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', background: '#fffbeb', fontWeight: 700, color: item.unik_click > 0 ? '#b45309' : '#94a3b8' }}>
                      {item.unik_click ?? 0}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {item.posisi_diinginkan && item.posisi_diinginkan.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxWidth: '240px' }}>
                          {item.posisi_diinginkan.map((pos, pIdx) => (
                            <span
                              key={pIdx}
                              style={{
                                background: '#f1f5f9',
                                color: '#1e293b',
                                border: '1px solid #e2e8f0',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: 500,
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {pos}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: '#cbd5e1', fontSize: '12px' }}>—</span>
                      )}
                    </td>
                    {/* Kolom Loker Pola Sistem */}
                    <td style={{ padding: '12px 14px', textAlign: 'center', background: '#f8fafc' }}>
                      {item.posisi_diinginkan && item.posisi_diinginkan.length > 0 ? (
                        (() => {
                          const posKey = item.posisi_diinginkan.slice().sort().join('|');
                          const stats = jobStatsCache.get(posKey) || { sys: 0, rel: 0, gap: 0 };
                          const sysCount = stats.sys;
                          return (
                            <span style={{
                              fontWeight: 700,
                              fontSize: '12px',
                              padding: '3px 8px',
                              borderRadius: '4px',
                              background: sysCount === 0 ? '#fee2e2' : '#eff6ff',
                              color: sysCount === 0 ? '#b91c1c' : '#2563eb'
                            }}>
                              {sysCount.toLocaleString('id-ID')} loker
                            </span>
                          );
                        })()
                      ) : (
                        <span style={{ color: '#cbd5e1' }}>—</span>
                      )}
                    </td>
                    {/* Kolom Total Related */}
                    <td style={{ padding: '12px 14px', textAlign: 'center', background: '#f8fafc' }}>
                      {item.posisi_diinginkan && item.posisi_diinginkan.length > 0 ? (
                        (() => {
                          const posKey = item.posisi_diinginkan.slice().sort().join('|');
                          const stats = jobStatsCache.get(posKey) || { sys: 0, rel: 0, gap: 0 };
                          const relCount = stats.rel;
                          return (
                            <span style={{
                              fontWeight: 700,
                              fontSize: '12px',
                              padding: '3px 8px',
                              borderRadius: '4px',
                              background: '#f0fdf4',
                              color: '#15803d'
                            }}>
                              {relCount.toLocaleString('id-ID')} loker
                            </span>
                          );
                        })()
                      ) : (
                        <span style={{ color: '#cbd5e1' }}>—</span>
                      )}
                    </td>
                    {/* Kolom Gap Supply */}
                    <td style={{ padding: '12px 14px', textAlign: 'center', background: '#f8fafc' }}>
                      {item.posisi_diinginkan && item.posisi_diinginkan.length > 0 ? (
                        (() => {
                          const posKey = item.posisi_diinginkan.slice().sort().join('|');
                          const stats = jobStatsCache.get(posKey) || { sys: 0, rel: 0, gap: 0 };
                          const gap = stats.gap;
                          return (
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              color: gap > 500 ? '#b91c1c' : gap > 0 ? '#b45309' : '#64748b'
                            }} title={`Selisih ${gap.toLocaleString('id-ID')} lowongan terkait yang tidak tertangkap sistem`}>
                              {gap > 0 ? `+${gap.toLocaleString('id-ID')}` : `${gap}`}
                            </span>
                          );
                        })()
                      ) : (
                        <span style={{ color: '#cbd5e1' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {item.utm_source !== '-' ? (
                        <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '11px', background: '#f1f5f9', color: '#475569', fontWeight: 500 }}>
                          • {item.utm_source}
                        </span>
                      ) : (
                        <span style={{ color: '#cbd5e1' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: item.tipe === 'Paid' ? '#ffedd5' : '#dcfce7',
                        color: item.tipe === 'Paid' ? '#c2410c' : '#15803d'
                      }}>
                        • {item.tipe}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px' }}>
                      {item.utm_medium}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#475569', fontSize: '12px', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.utm_campaign}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {item.device}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: item.status_otp === 'Verified' ? '#dcfce7' : '#fee2e2',
                        color: item.status_otp === 'Verified' ? '#15803d' : '#b91c1c'
                      }}>
                        {item.status_otp}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {item.tgl_verifikasi_otp}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!loading && filteredData.length > 0 && (
          <div style={{ padding: '12px 20px', borderTop: '1px solid #f1f5f9', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '12px', color: '#475569' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              Tampilkan
              <select
                value={ukuranHalaman}
                onChange={(e) => setUkuranHalaman(e.target.value === 'semua' ? 'semua' : Number(e.target.value))}
                style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '4px 8px', fontSize: '12px', background: '#ffffff', color: '#0f172a' }}
              >
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value="semua">Semua</option>
              </select>
              baris per halaman
            </label>

            <span>
              Baris <strong style={{ color: '#0f172a' }}>{mulaiBaris + 1}-{mulaiBaris + barisHalaman.length}</strong> dari <strong style={{ color: '#0f172a' }}>{filteredData.length}</strong>
            </span>

            {!semuaHalaman && jumlahHalaman > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {[
                  ['« Awal', 1, halamanAktif === 1],
                  ['‹ Sebelumnya', halamanAktif - 1, halamanAktif === 1],
                  ['Berikutnya ›', halamanAktif + 1, halamanAktif === jumlahHalaman],
                  ['Akhir »', jumlahHalaman, halamanAktif === jumlahHalaman],
                ].map(([label, tujuan, mati], i) => (
                  <React.Fragment key={label}>
                    {i === 2 && <span style={{ padding: '0 6px' }}>Halaman <strong style={{ color: '#0f172a' }}>{halamanAktif}</strong> dari {jumlahHalaman}</span>}
                    <button
                      type="button"
                      disabled={mati}
                      onClick={() => setHalaman(tujuan)}
                      style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '4px 10px', fontSize: '12px', background: '#ffffff', color: mati ? '#cbd5e1' : '#334155', cursor: mati ? 'not-allowed' : 'pointer' }}
                    >
                      {label}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
