import { useEffect, useRef } from 'react';
import '../../../css/lowongan/muat-lainnya.css';

// Penanda di ujung daftar lowongan: begitu terlihat (mendekati dasar layar), onMuat dipanggil untuk menambah
// sepuluh lowongan berikutnya, berulang sampai daftar habis. Tanpa IntersectionObserver, tombol muncul sebagai gantinya.
// `jumlah` (yang sudah tampil) ikut jadi dependensi supaya penanda diamati ulang tiap ada tambahan: kalau setelah
// menambah penanda masih terlihat, batch berikutnya langsung dimuat.
export default function MuatLainnya({ masihAda, jumlah, onMuat }) {
  const ref = useRef(null);
  const adaObserver = typeof IntersectionObserver !== 'undefined';

  useEffect(() => {
    if (!masihAda || !adaObserver || !ref.current) return undefined;
    const io = new IntersectionObserver((entri) => {
      if (entri[0]?.isIntersecting) { io.disconnect(); onMuat(); }
    }, { rootMargin: '0px 0px 400px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [masihAda, jumlah, onMuat, adaObserver]);

  if (!masihAda) return null;
  return (
    <div className="ml-muat" ref={ref} aria-live="polite">
      {adaObserver
        ? <><span className="ml-spin" aria-hidden="true" /><span>Memuat lowongan lainnya…</span></>
        : <button type="button" className="ml-btn" onClick={onMuat}>Muat lebih banyak</button>}
    </div>
  );
}
