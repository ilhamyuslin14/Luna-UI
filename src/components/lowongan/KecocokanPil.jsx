import { labelFor } from '../../hooks/lowongan/useKecocokanDummy.js';
import '../../../css/lowongan/kecocokan-mini.css';

const TONE = { 'Tinggi': 'great', 'Sedang': 'amber', 'Rendah': 'red' };

// Versi pil dari KecocokanMini, untuk kartu di ponsel (satu baris di bawah nama perusahaan).
// Menerima props dan kondisi yang sama dengan KecocokanMini.
export default function KecocokanPil({ score, ghost = false, loading = false, terkunci = false, onClick }) {
  if (terkunci) {
    return (
      <button type="button" className="kcpil locked" onClick={onClick} aria-label="Daftar untuk lihat skor kecocokan">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        Kecocokanmu · Daftar
      </button>
    );
  }
  if (loading) {
    return <span className="kcpil loading" role="status" aria-label="Kecocokan CV sedang dihitung"><span className="kcmini-spin" aria-hidden="true" />Menghitung skor…</span>;
  }
  if (ghost) {
    return <span className="kcpil ghost" title="Buka lowongan ini untuk melihat skornya">Skor belum dicek</span>;
  }
  if (typeof score !== 'number') return null;
  const label = labelFor(score);
  return (
    <span className={`kcpil ${TONE[label]}`} role="img" aria-label={`Kecocokan dengan CV kamu ${score} dari 100, ${label}`}>
      <i aria-hidden="true" />{score}/100 · {label}
    </span>
  );
}
