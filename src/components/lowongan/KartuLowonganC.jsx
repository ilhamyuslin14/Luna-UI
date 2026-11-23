import { formatWaktuPosting } from '../../utils/tanggalPosting.js';
import { GAJI_TIDAK_DITAMPILKAN } from '../../utils/siklusUpah.js';
import '../../../css/lowongan/kartu-lowongan-c.css';

// Kartu lowongan varian C (gaya Glints): fakta berderet dengan ikon, skor di kanan atas, Lamar Sekarang di kanan bawah.
// Murni tampilan. Logo, kotak skor, dan handler dikirim dari halaman daftar, supaya pemakaiannya sama di desktop dan mobile.
// Pilihan varian ada di src/data/kartuLowonganConfig.js; kartu lama tetap ada di halaman daftar.

const Ikon = ({ children }) => (
  <svg className="kc-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IkonLokasi = () => <Ikon><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></Ikon>;
const IkonKerja = () => <Ikon><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></Ikon>;
const IkonGaji = () => <Ikon><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /></Ikon>;
const IkonJam = () => <Ikon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Ikon>;

// skor = kotak skor di kanan atas (desktop). skorPil = pil skor di bawah nama perusahaan (ponsel); bila ada, kotak tidak dipakai.
export default function KartuLowonganC({ job, aktif = false, logo, skor, skorPil, onBuka, onLamar }) {
  const adaGaji = job.salary_label && job.salary_label !== GAJI_TIDAK_DITAMPILKAN;
  const waktu = (formatWaktuPosting(job.posted_at) || '').replace(/^Diposting /, '');
  const kerja = [job.employment_label, job.experience_label].filter(Boolean).join(' · ');

  return (
    <article className={`kc${aktif ? ' active' : ''}${skorPil ? ' kc--pil' : ''}`} onClick={onBuka}>
      <div className="kc-logo-slot">{logo}</div>
      <h4 className="kc-title">{job.title}</h4>
      <div className="kc-company">{job.company_name}</div>
      {skorPil ? <div className="kc-pil">{skorPil}</div> : <div className="kc-skor">{skor}</div>}

      <div className="kc-facts">
        <div className="kc-fact"><IkonLokasi /><span>{job.location || 'Indonesia'}</span></div>
        {kerja && <div className="kc-fact"><IkonKerja /><span>{kerja}</span></div>}
        {adaGaji && <div className={`kc-fact kc-gaji${job.salary_text_only ? ' muted' : ''}`}><IkonGaji /><span>{job.salary_label}</span></div>}
      </div>

      <div className="kc-foot">
        <span className="kc-waktu">{waktu && <><IkonJam />{waktu}</>}</span>
        <span className="kc-cta">
          {job.source_label && <span className="kc-src">{job.source_label}</span>}
          <button type="button" className="kc-apply" onClick={onLamar}>
            Lamar Sekarang
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </button>
        </span>
      </div>
    </article>
  );
}
