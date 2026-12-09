import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import useSemuaLowonganData, { PENGALAMAN_BUCKETS, GAJI_BUCKETS } from '../../hooks/lowongan/useSemuaLowonganData.js';
import { DROPDOWN_OPTIONS } from '../../utils/dropdownOptions.js';
import { LAMARAN_SAYA_AKTIF } from '../../utils/fiturPelamar.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PelamarNavMenu from '../../components/pelamar/PelamarNavMenu.jsx';
import CompanyLogoBox from '../../components/lowongan/CompanyLogoBox.jsx';
import LowonganDrawer from '../../components/lowongan/LowonganDrawer.jsx';
import KartuLowonganC from '../../components/lowongan/KartuLowonganC.jsx';
import { VARIAN_KARTU } from '../../data/kartuLowonganConfig.js';
import MemuatLowongan from '../../components/lowongan/MemuatLowongan.jsx';
import MuatLainnya from '../../components/lowongan/MuatLainnya.jsx';
import KecocokanMini from '../../components/lowongan/KecocokanMini.jsx';
import useHitungOtomatis from '../../hooks/lowongan/useHitungOtomatis.js';
import useKecocokanSkor from '../../hooks/lowongan/useKecocokanSkor.js';
import { bukaLamar } from '../../utils/lamarLowongan.js';
import LamarCepatModal from '../../components/lowongan/LamarCepatModal.jsx';
import { ID_REGIONS } from '../../utils/idRegions.js';
import { bukaLegal } from '../../utils/bukaLegal.js';
import { formatWaktuPosting } from '../../utils/tanggalPosting.js';
import { GAJI_TIDAK_DITAMPILKAN } from '../../utils/siklusUpah.js';
import '../../../css/lowongan/lowongan-laman-karir_001.css';
import '../../../css/lowongan/semua-lowongan_002.css';
import '../../../css/pelamar/profil-pelamar_001.css';

const IconBriefcase = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
  </svg>
);
const IconSearch = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
);
const IconLinkedIn = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="9" width="4" height="12" /><circle cx="4" cy="4" r="2" /><path d="M10 9v12M10 13a4 4 0 0 1 8 0v8" /></svg>
);
const IconInstagram = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /></svg>
);
const IconArrowRight = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
const IconPin = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" /></svg>
);
const IconFilter = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <line x1="4" y1="7" x2="20" y2="7" /><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none" />
    <line x1="4" y1="12" x2="20" y2="12" /><circle cx="16" cy="12" r="2" fill="currentColor" stroke="none" />
    <line x1="4" y1="17" x2="20" y2="17" /><circle cx="11" cy="17" r="2" fill="currentColor" stroke="none" />
  </svg>
);
const IconReset = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12a9 9 0 1 1 3 6.7" /><path d="M3 21v-6h6" />
  </svg>
);

// Palet avatar inisial (fallback saat perusahaan belum punya logo_url) —
// sama persis dengan SemuaLowongan.jsx lama, deterministik dari nama
// perusahaan supaya konsisten lintas halaman.
const AVATAR_COLORS = ['#2F5D8A', '#2F7A4F', '#B5482B', '#6B4C8A', '#1F6F72'];
function avatarColor(seed) {
  let hash = 0;
  for (let i = 0; i < (seed || '').length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
function initials(name) {
  const parts = (name || 'P').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
// Revamp "Opsi 1 — Trusted & Structured" dari artifact review (search-forward
// hero, kategori populer, kartu lowongan lebih informatif, footer lengkap).
// Sengaja dibuat sebagai KOMPONEN BARU (bukan timpa SemuaLowongan.jsx) atas
// permintaan user — biar versi lama tetap ada & bisa dibandingkan. Header
// TIDAK diubah, tetap pakai lk-header/lk-brand yang sudah ada.
export default function SemuaLowongan_002({ navigate }) {
  const { companyId, pelamarProfile, isPelamar } = useAuth() || {};
  const goMasuk = () => navigate ? navigate('pelamar-masuk') : (window.location.href = '/?view=pelamar-masuk');
  const goProfilSaya = () => isPelamar ? navigate?.('profil-pelamar_001') : goMasuk();
  const goLamaranSaya = () => isPelamar ? navigate?.('status-lamaran_001') : goMasuk();
  const goPerusahaan = () => {
    const target = companyId ? 'beranda_002' : 'landingpage_003';
    if (navigate) navigate(target); else window.location.href = `/?view=${target}`;
  };
  // Skor dibaca lebih dulu: daftar diurutkan dari skor tertinggi untuk pelamar yang login.
  const { skorMap, setSkor, prosesMap, siap: skorSiap } = useKecocokanSkor();
  // Urutan memakai skor yang "dibekukan" selama hitung otomatis berjalan, supaya kartu tidak berpindah-pindah
  // tiap satu hasil masuk; urutan baru diterapkan sekali setelah semuanya selesai.
  const [otomatisBerjalan, setOtomatisBerjalan] = useState(false);
  const skorBeku = useRef(skorMap);
  if (!otomatisBerjalan) skorBeku.current = skorMap;
  const {
    loading, progresMuat, search, setSearch, sort, setSort, sortOptions, page, setPage,
    tipeKerja, toggleTipeKerja,
    pengalamanBucket, togglePengalamanBucket,
    gajiBucket, toggleGajiBucket,
    sumber, toggleSumber, sumberOptions,
    kota, setKota,
    resetFilters, activeFilterCount,
    sortedJobs, pagedJobs, masihAda, muatLagi, pinKeys,
  } = useSemuaLowonganData(10, { bertahap: true, includeExternal: true, skorMap: skorBeku.current, urutKecocokan: !!isPelamar, posisiPref: pelamarProfile?.pref_posisi, lokasiPref: pelamarProfile?.pref_lokasi });

  // Datang dari landing pelamar: ?q= (posisi) dan ?kota= mengisi pencarian dan filter kota.
  const { search: urlSearch } = useLocation();
  useEffect(() => {
    const p = new URLSearchParams(urlSearch);
    const q = p.get('q');
    const k = p.get('kota');
    if (q !== null) setSearch(q);
    setKota(k || '');
  }, [urlSearch]);

  const mainRef = useRef(null);
  const otomatis = useHitungOtomatis({ jobs: pagedJobs, skorMap, prosesMap, siap: skorSiap });
  if (otomatis.berjalan !== otomatisBerjalan) setOtomatisBerjalan(otomatis.berjalan);

  const scrollToListing = () => mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Klik kartu membuka panel detail di sisi kanan (tanpa pindah halaman). "Lamar Sekarang"
  // langsung ke tujuan lamaran: halaman asli (eksternal) atau laman karir di tab baru (Luna).
  const [drawerJob, setDrawerJob] = useState(null);
  const openJob = (job) => setDrawerJob(job);
  // Lowongan Luna + pelamar login: popup lamar dengan profil. Selain itu langsung ke tujuan lamaran (tab baru).
  const [lamarJob, setLamarJob] = useState(null);
  const lamarSekarang = (job) => (isPelamar && !job.is_external ? setLamarJob(job) : bukaLamar(job));
  const lamar = (e, job) => { e.stopPropagation(); lamarSekarang(job); };

  // Kolom kota: daftar saran muncul begitu mulai mengetik; sama dengan landing pelamar.
  const [kotaInput, setKotaInput] = useState('');
  const [saranTerbuka, setSaranTerbuka] = useState(false);
  const [saranAktif, setSaranAktif] = useState(-1);
  useEffect(() => { setKotaInput(kota || ''); }, [kota]);
  const saran = useMemo(() => {
    const kotaList = ID_REGIONS.filter((r) => r.type === 'city');
    const q = kotaInput.trim().toLowerCase();
    if (!q) return [];
    const cocok = kotaList.filter((r) => r.name.toLowerCase().includes(q));
    return [...cocok.filter((r) => r.name.toLowerCase().startsWith(q)), ...cocok.filter((r) => !r.name.toLowerCase().startsWith(q))].slice(0, 8);
  }, [kotaInput]);
  const pilihKota = (nama) => { setKotaInput(nama); setKota(nama); setSaranTerbuka(false); setSaranAktif(-1); };
  const kotaKeyDown = (e) => {
    if (!saranTerbuka || saran.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSaranAktif((i) => (i + 1) % saran.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSaranAktif((i) => (i <= 0 ? saran.length - 1 : i - 1)); }
    else if (e.key === 'Enter' && saranAktif >= 0) { e.preventDefault(); pilihKota(saran[saranAktif].name); }
    else if (e.key === 'Escape') { setSaranTerbuka(false); setSaranAktif(-1); }
  };
  const kirimCari = (e) => { e.preventDefault(); setKota(kotaInput.trim()); setSaranTerbuka(false); };

  // Saat kotak pencarian di hero tergulir keluar layar (di balik navbar 72px), bar pencarian ringkas muncul
  // menempel di bawah navbar dan sidebar filter berganti ke mode ringkas. State awal halaman tidak berubah.
  const heroCariRef = useRef(null);
  const [menempel, setMenempel] = useState(false);
  useEffect(() => {
    const el = heroCariRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      ([e]) => setMenempel(!e.isIntersecting && e.boundingClientRect.top < 72),
      { rootMargin: '-72px 0px 0px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Kota dipakai di hero dan di bar ringkas; daftar saran hanya tampil di kotak yang sedang dipakai.
  const [saranDi, setSaranDi] = useState('hero');
  const kotaField = (tempat) => (
    <label className="sl2-field sl2-field-kota">
      <IconPin />
      <input
        type="text"
        placeholder="Kota"
        aria-label="Kota"
        autoComplete="off"
        role="combobox"
        aria-expanded={saranTerbuka && saran.length > 0 && saranDi === tempat}
        aria-autocomplete="list"
        value={kotaInput}
        onFocus={() => setSaranDi(tempat)}
        onChange={e => { setSaranDi(tempat); setKotaInput(e.target.value); if (!e.target.value.trim()) setKota(''); setSaranTerbuka(true); setSaranAktif(-1); }}
        onBlur={() => setSaranTerbuka(false)}
        onKeyDown={kotaKeyDown}
      />
      {saranTerbuka && saran.length > 0 && saranDi === tempat && (
        <ul className="sl2-saran" role="listbox">
          {saran.map((r, i) => (
            <li key={r.name} role="option" aria-selected={i === saranAktif}>
              <button type="button" className={i === saranAktif ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pilihKota(r.name); }}>
                <span>{r.name}</span><small>{r.province}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );

  // Grup filter selalu ringkas: tiap grup dilipat dan menampilkan pilihannya, satu grup terbuka.
  const [grupBuka, setGrupBuka] = useState('tipe');
  const ringkasPilihan = (dipilih, label = (v) => v) => {
    if (!dipilih.length) return '';
    return dipilih.length === 1 ? label(dipilih[0]) : `${label(dipilih[0])} +${dipilih.length - 1}`;
  };
  const grupFilter = (id, judul, ringkasan, isi) => (
    <div className="sl2-acc" key={id}>
      <button type="button" className="sl2-acc-head" aria-expanded={grupBuka === id} onClick={() => setGrupBuka(grupBuka === id ? null : id)}>
        <span className="sl2-acc-title">{judul}</span>
        <span className={`sl2-acc-val${ringkasan ? '' : ' kosong'}`}>{ringkasan || 'Semua'}</span>
        <svg className={`sl2-acc-chev${grupBuka === id ? ' open' : ''}`} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {grupBuka === id && <div className="sl2-acc-body">{isi}</div>}
    </div>
  );

  const popularSearches = ['Content Writer', 'Frontend Developer', 'Admin Operasional'];

  return (
    <div className="sl2-page">
      {lamarJob && <LamarCepatModal job={lamarJob} onClose={() => setLamarJob(null)} />}
      {drawerJob && (
        <LowonganDrawer job={drawerJob} navigate={navigate} onClose={() => setDrawerJob(null)} onHasilKecocokan={setSkor} onLamar={lamarSekarang} />
      )}
      {/* Header — navbar ala ProfilPelamar_001 (nav-links Cari Lowongan /
          Profil Saya / Lamaran Saya). State kanan ikut auth sungguhan
          (isPelamar dari pelamar_profiles): sudah login -> avatar pill,
          belum -> CTA "Masuk" seperti biasa. Navigasi antar halaman TIDAK
          lagi memutus sesi — cuma lk-header yang berubah tampilan sesuai
          status login, logout tetap cuma lewat halaman Profil. */}
      <header className="lk-header">
        <div className="lk-header-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="sl2-nav-left">
            <a className="lk-brand" href="/?view=landingpage-pelamar" onClick={(e) => { if (navigate) { e.preventDefault(); navigate('landingpage-pelamar'); } }}>
              <img src="/assets/logos/luna-logo-clean.png" alt="Luna UI" className="lk-brand-logo" />
              <span className="lk-brand-divider" />
              <span className="lk-brand-badge">PORTAL KARIER</span>
            </a>
            <nav className="sl2-nav-links">
              <span className="sl2-nav-link active">Cari Lowongan</span>
              <span className="sl2-nav-link" onClick={goProfilSaya}>Profil Saya</span>
              {LAMARAN_SAYA_AKTIF && <span className="sl2-nav-link" onClick={goLamaranSaya}>Lamaran Saya</span>}
            </nav>
          </div>
          <div className="lk-header-actions">
            {isPelamar ? (
              <PelamarNavMenu navigate={navigate} pelamarProfile={pelamarProfile} />
            ) : (
              <button className="lk-link-masuk" onClick={goMasuk}>Masuk</button>
            )}
          </div>
        </div>
      </header>

      <div className={`sl2-stickybar${menempel ? ' on' : ''}`} inert={!menempel}>
        <form className="sl2-stickybar-inner" onSubmit={kirimCari} role="search" aria-label="Cari lowongan">
          <label className="sl2-field">
            <IconSearch />
            <input type="text" placeholder="Posisi, bidang, atau perusahaan" aria-label="Posisi, bidang, atau perusahaan" autoComplete="off" value={search} onChange={e => setSearch(e.target.value)} />
          </label>
          {kotaField('bar')}
          <button type="submit">Cari Lowongan</button>
        </form>
      </div>

      {/* Hero — search-forward, copy "kecocokan" (hasil review Opsi 1 + 2) */}
      <section className="sl2-hero">
        <div className="sl2-hero-inner">
          <h1>Temukan lowongan yang benar-benar cocok buat kamu.</h1>
          <p>Bukan sekadar daftar lowongan — cari berdasarkan posisi, lokasi, atau bidang, biar yang kamu temu memang pas sama yang kamu cari.</p>

          <form className="sl2-search" onSubmit={kirimCari} role="search" ref={heroCariRef}>
            <label className="sl2-field">
              <IconSearch />
              <input type="text" placeholder="Posisi, bidang, atau perusahaan" aria-label="Posisi, bidang, atau perusahaan" autoComplete="off" value={search} onChange={e => setSearch(e.target.value)} />
            </label>
            <span className="sl2-sep" aria-hidden="true" />
            {kotaField('hero')}
            <button type="submit">Cari Lowongan</button>
          </form>

          <div className="sl2-trending">
            <span>Pencarian populer:</span>
            {popularSearches.map(term => (
              <button type="button" key={term} className="sl2-chip" onClick={() => setSearch(term)}>{term}</button>
            ))}
          </div>
        </div>
      </section>

      {/* Listing — 2 kolom: sidebar filter ("Opsi 3 — Pill Toggle & Segmented"
          dari artifact review) + daftar lowongan */}
      <section className="sl2-body">
        <aside className={`sl2-sidebar ringkas${menempel ? ' di-bawah-bar' : ''}`}>
          <div className="sl2-sidebar-head">
            <div className="sl2-sidebar-title">
              <span className="sl2-sidebar-ic"><IconFilter /></span>
              <h3>Filter</h3>
            </div>
            <button type="button" className="sl2-reset-btn" onClick={resetFilters} aria-label="Reset semua filter">
              <IconReset />
            </button>
          </div>

          {grupFilter('tipe', 'Tipe Pekerjaan', ringkasPilihan(tipeKerja), (
            <div className="sl2-pill-group">
              {DROPDOWN_OPTIONS.ikatanKerja.map(opt => (
                <button
                  type="button"
                  key={opt}
                  className={`sl2-pill${tipeKerja.includes(opt) ? ' active' : ''}`}
                  onClick={() => toggleTipeKerja(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          ))}

          {grupFilter('pengalaman', 'Pengalaman', ringkasPilihan(pengalamanBucket, (v) => PENGALAMAN_BUCKETS.find(b => b.value === v)?.label || v), (
            <div className="sl2-pill-group">
              {PENGALAMAN_BUCKETS.map(b => (
                <button
                  type="button"
                  key={b.value}
                  className={`sl2-pill${pengalamanBucket.includes(b.value) ? ' active' : ''}`}
                  onClick={() => togglePengalamanBucket(b.value)}
                >
                  {b.label}
                </button>
              ))}
            </div>
          ))}

          {grupFilter('gaji', 'Rentang Gaji', ringkasPilihan(gajiBucket, (v) => GAJI_BUCKETS.find(b => b.value === v)?.label || v), (
            <div className="sl2-seg-group">
              {GAJI_BUCKETS.map(b => (
                <button
                  type="button"
                  key={b.value}
                  className={`sl2-seg${gajiBucket.includes(b.value) ? ' active' : ''}`}
                  onClick={() => toggleGajiBucket(b.value)}
                >
                  <span className="sl2-seg-bar" />
                  {b.label}
                </button>
              ))}
            </div>
          ))}

          {sumberOptions.length > 1 && grupFilter('sumber', 'Lamar Lewat', ringkasPilihan(sumber, (v) => sumberOptions.find(o => o.value === v)?.label || v), (
            <div className="sl2-pill-group">
              {sumberOptions.map(o => (
                <button type="button" key={o.value} className={`sl2-pill${sumber.includes(o.value) ? ' active' : ''}`} onClick={() => toggleSumber(o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          ))}

          <button type="button" className="sl2-apply-btn" onClick={scrollToListing}>
            Terapkan Filter
            {activeFilterCount > 0 && <span className="sl2-apply-count">{activeFilterCount}</span>}
          </button>
        </aside>

        <div className="sl2-main" ref={mainRef}>
          <div className={`sl2-listing-head${menempel ? ' menempel' : ''}`}>
            <h2>{loading ? 'Memuat lowongan…' : <>Terdapat <b>{sortedJobs.length.toLocaleString('id-ID')}</b> lowongan untuk kamu</>}</h2>
            <div className="sl2-sort-box">
              Urutkan
              <select value={sort} onChange={e => setSort(e.target.value)}>
                {sortOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          {otomatis.berjalan && <div className="sl2-auto-note">Menghitung kecocokan CV kamu dengan lowongan di halaman ini…</div>}
          {!otomatis.berjalan && otomatis.berhenti === 'kuota' && <div className="sl2-auto-note warn">Batas pengecekan kecocokan hari ini sudah tercapai. Sisanya dihitung besok, atau buka detail lowongan setelah kuota kembali.</div>}
          {!isPelamar && (
            <div className="sl2-guest">
              <div>
                <b>Daftar untuk lihat skor kecocokan</b>
                <span>Skor muncul setelah kamu punya profil dan CV.</span>
              </div>
              <div className="sl2-guest-aksi">
                <button type="button" className="sl2-guest-daftar" onClick={() => navigate?.('pelamar-daftar')}>Daftar untuk Lihat Skor</button>
                <button type="button" className="sl2-guest-masuk" onClick={goMasuk}>Sudah punya akun? Masuk</button>
              </div>
            </div>
          )}

          {kota && (
            <div className="sl2-kota-chip">
              Kota: <b>{kota}</b>
              <button type="button" onClick={() => setKota('')} aria-label="Hapus filter kota">×</button>
            </div>
          )}

          {loading ? (
            <MemuatLowongan progres={progresMuat} />
          ) : pagedJobs.length > 0 ? (
            pagedJobs.map(job => {
              const companyName = job.company_name;
              const skorNode = prosesMap[job.key] || (otomatis.memeriksa && skorMap[job.key] == null)
                ? <KecocokanMini loading />
                : skorMap[job.key] != null
                  ? <KecocokanMini score={skorMap[job.key]} />
                  : isPelamar
                    ? <KecocokanMini ghost />
                    : <KecocokanMini terkunci onClick={(e) => { e.stopPropagation(); navigate?.('pelamar-daftar'); }} />;
              if (VARIAN_KARTU === 'c') {
                return (
                  <KartuLowonganC
                    key={job.key}
                    job={job}
                    aktif={drawerJob?.key === job.key}
                    logo={<CompanyLogoBox className="kc-logo" src={job.logo_url} alt={companyName} color={avatarColor(companyName)} initials={initials(companyName)} />}
                    skor={skorNode}
                    onBuka={() => openJob(job)}
                    onLamar={(e) => lamar(e, job)}
                  />
                );
              }
              return (
                <article key={job.key} className={`sl2-job${drawerJob?.key === job.key ? ' active' : ''}`} onClick={() => openJob(job)}>
                  <span className="sl2-job-bar" />
                  <div className="sl2-job-content">
                    <div className="sl2-job-top">
                      <CompanyLogoBox className="sl2-job-logo" src={job.logo_url} alt={companyName} color={avatarColor(companyName)} initials={initials(companyName)} />
                      <div className="sl2-job-body">
                        <div className="sl2-job-titlerow">
                          <h4 className="sl2-job-title">{job.title}</h4>
                          {pinKeys.has(job.key) && <span className="sl2-job-pin">Lowongan Luna</span>}
                        </div>
                        <div className="sl2-job-meta">
                          <b>{companyName}</b>
                          <span className="sep">·</span>
                          <span>{job.location || 'Indonesia'}</span>
                          {job.employment_label && <><span className="sep">·</span><span>{job.employment_label}</span></>}
                          {job.experience_label && <><span className="sep">·</span><span>{job.experience_label}</span></>}
                        </div>
                      </div>
                      {prosesMap[job.key] || (otomatis.memeriksa && skorMap[job.key] == null)
                        ? <KecocokanMini loading />
                        : skorMap[job.key] != null
                          ? <KecocokanMini score={skorMap[job.key]} />
                          : isPelamar
                            ? <KecocokanMini ghost />
                            : <KecocokanMini terkunci onClick={(e) => { e.stopPropagation(); navigate?.('pelamar-daftar'); }} />}
                    </div>

                    <div className="sl2-job-bottom">
                      <div className="sl2-job-info">
                        {job.salary_label && job.salary_label !== GAJI_TIDAK_DITAMPILKAN && (
                          <div className={`sl2-job-salary${job.salary_text_only ? ' muted' : ''}`}>{job.salary_label}</div>
                        )}
                        {formatWaktuPosting(job.posted_at) && <span className="sl2-job-posted">{formatWaktuPosting(job.posted_at)}</span>}
                      </div>
                      <div className="sl2-job-cta">
                        <button type="button" className="sl2-job-apply" onClick={e => lamar(e, job)}>Lamar Sekarang <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg></button>
                        {job.source_label && <span className="sl2-job-note">Lamar lewat {job.source_label}</span>}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            <div className="sl2-empty">Tidak ada lowongan yang cocok dengan pencarian kamu.</div>
          )}

          {!loading && <MuatLainnya masihAda={masihAda} jumlah={pagedJobs.length} onMuat={muatLagi} />}
        </div>
      </section>

      {/* Footer */}
      <footer className="sl2-footer">
        <div className="sl2-footer-top">
          <div>
            <div className="sl2-footer-brand">
              <img src="/assets/logos/luna-logo-clean.png" alt="Luna" />
              <b>Luna</b>
            </div>
            <p>Platform rekrutmen &amp; portal karier buat perusahaan kecil-menengah di Indonesia.</p>
          </div>
          <div className="sl2-footer-col">
            <h4>Untuk Pelamar</h4>
            <button type="button" onClick={() => navigate?.('semua-lowongan_002')}>Cari Lowongan</button>
            <button type="button" onClick={() => navigate?.('pelamar-daftar')}>Buat Profil</button>
          </div>
          <div className="sl2-footer-col">
            <h4>Untuk Perusahaan</h4>
            <button type="button" onClick={goPerusahaan}>Pasang Lowongan</button>
            <button type="button" onClick={goPerusahaan}>Masuk Dashboard</button>
          </div>
          <div className="sl2-footer-col">
            <h4>Luna</h4>
            <span>Tentang Kami</span>
            <span>Bantuan</span>
            <button type="button" onClick={() => bukaLegal('syarat')}>Syarat &amp; Ketentuan</button>
              <button type="button" onClick={() => bukaLegal('privasi')}>Kebijakan Privasi</button>
          </div>
        </div>
        <div className="sl2-footer-bottom">
          <span>© 2026 Luna. Seluruh hak cipta dilindungi.</span>
          <div className="sl2-footer-social">
            <span><IconLinkedIn /></span>
            <span><IconInstagram /></span>
          </div>
        </div>
      </footer>
    </div>
  );
}
