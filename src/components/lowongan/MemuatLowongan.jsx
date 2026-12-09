import { useEffect, useRef, useState } from 'react';
import '../../../css/lowongan/memuat-lowongan.css';

// Tampilan tunggu daftar lowongan: kartu progres + kerangka kartu.
// `progres` (0–1) adalah bagian lowongan yang sudah diterima. Sebelum angka pertama datang,
// bar tetap merayap pelan supaya tidak tampak macet.
export default function MemuatLowongan({ progres = 0, jumlahKerangka = 3 }) {
  const [persen, setPersen] = useState(4);
  const asli = useRef(progres);
  asli.current = progres;

  useEffect(() => {
    const t = setInterval(() => {
      setPersen((p) => Math.min(99, Math.max(p + (90 - p > 0 ? (90 - p) * 0.04 : 0), asli.current * 100)));
    }, 200);
    return () => clearInterval(t);
  }, []);

  const tampil = Math.round(persen);
  return (
    <div className="mlw">
      <div className="mlw-progres">
        <div className="mlw-baris">
          <span>Sedang menyiapkan lowongan untuk kamu</span>
          <b>{tampil}%</b>
        </div>
        <div className="mlw-bar" role="progressbar" aria-label="Memuat lowongan" aria-valuenow={tampil} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${tampil}%` }} />
        </div>
      </div>
      {Array.from({ length: jumlahKerangka }, (_, i) => (
        <div className="mlw-kartu" key={i} aria-hidden="true">
          <div className="mlw-atas">
            <i className="mlw-logo" />
            <div className="mlw-judul"><i /><i /></div>
          </div>
          <div className="mlw-isi"><i /><i /></div>
          <div className="mlw-kaki"><i /></div>
        </div>
      ))}
    </div>
  );
}
