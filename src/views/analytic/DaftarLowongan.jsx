import React, { useMemo, useState } from 'react';
import { tanggalWib } from './waktu.js';

// Semua lowongan buatan Luna beserta jumlah pelamarnya, untuk melihat kenapa suatu periode sepi.
// Periode halaman diterapkan ke tanggal lowongan dibuat atau tanggal pelamar masuk,
// BUKAN ke tanggal daftar recruiter seperti bagian lain di halaman ini.

const PER_HALAMAN = 25;
const th = { textAlign: 'left', padding: '8px', fontSize: '11px', color: '#64748b', borderBottom: '1px solid #e2e8f0', whiteSpace: 'nowrap' };
const td = { padding: '8px', fontSize: '12px', color: '#0f172a', borderBottom: '1px solid #f1f5f9', verticalAlign: 'top' };
const angka = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

const labelTanggal = (v) => new Date(v).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const labelBulan = (k) => new Date(`${k}-15T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const rupiah = (v) => `Rp${Number(v).toLocaleString('id-ID')}`;
const teksGaji = (j) => {
  if (j.gajiMin && j.gajiMaks) return `${rupiah(j.gajiMin)} - ${rupiah(j.gajiMaks)}`;
  return j.gajiMin || j.gajiMaks ? rupiah(j.gajiMin || j.gajiMaks) : 'Tidak dicantumkan';
};

function nilaiTengah(daftar) {
  if (!daftar.length) return 0;
  const x = [...daftar].sort((a, b) => a - b);
  const m = Math.floor(x.length / 2);
  return x.length % 2 ? x[m] : Math.round((x[m - 1] + x[m]) / 2);
}

const KOLOM = [
  { key: 'judul', label: 'Judul Lowongan' },
  { key: 'dibuat', label: 'Dibuat' },
  { key: 'jumlah', label: 'Pelamar', kanan: true },
  { key: 'total', label: 'Total Pelamar', kanan: true },
  { key: 'dilihat', label: 'Dilihat', kanan: true },
  { key: 'gaji', label: 'Gaji' },
];

// Tanggal terakhir dalam bulan 'YYYY-MM'.
const akhirBulan = (k) => {
  const [t, b] = k.split('-').map(Number);
  return `${k}-${String(new Date(Date.UTC(t, b, 0)).getUTCDate()).padStart(2, '0')}`;
};

export default function DaftarLowongan({ lowongan, dari: dariHalaman, sampai: sampaiHalaman, loading }) {
  const [bulan, setBulan] = useState(''); // '' = ikut periode di atas halaman
  const [basis, setBasis] = useState('dibuat'); // 'dibuat' | 'masuk'
  const [status, setStatus] = useState('terbit'); // 'terbit' | 'semua'
  const [pelamar, setPelamar] = useState('semua'); // 'semua' | 'nol' | 'ada'
  const [cari, setCari] = useState('');
  const [urut, setUrut] = useState({ key: 'jumlah', turun: true });
  const [tampil, setTampil] = useState(PER_HALAMAN);

  const dari = bulan ? `${bulan}-01` : dariHalaman;
  const sampai = bulan ? akhirBulan(bulan) : sampaiHalaman;
  const pilihBulan = (k) => { setBulan(k); setTampil(PER_HALAMAN); };

  // Bulan yang punya lowongan dibuat atau pelamar masuk, terbaru dulu.
  const daftarBulan = useMemo(() => {
    const set = new Set();
    lowongan.forEach((j) => {
      [j.dibuat, ...j.pelamar].filter(Boolean).forEach((v) => set.add(tanggalWib(v).slice(0, 7)));
    });
    return [...set].sort().reverse();
  }, [lowongan]);

  const dasar = useMemo(() => lowongan.filter((j) => status === 'semua' || (j.terbit && !j.arsip)), [lowongan, status]);

  const baris = useMemo(() => {
    const dalam = (v) => {
      if (!v) return !dari && !sampai;
      const t = tanggalWib(v);
      return (!dari || t >= dari) && (!sampai || t <= sampai);
    };
    return dasar
      .map((j) => ({
        ...j,
        total: j.pelamar.length,
        // "dibuat": semua pelamar milik lowongan yang dibuat pada periode; "masuk": pelamar yang masuk pada periode.
        jumlah: basis === 'masuk' ? j.pelamar.filter(dalam).length : j.pelamar.length,
        gaji: j.gajiMin || j.gajiMaks || 0,
        cocok: basis === 'masuk' ? true : dalam(j.dibuat),
      }))
      // Untuk basis "masuk": tampilkan lowongan yang sudah ada pada periode itu.
      .filter((j) => (basis === 'masuk' ? !sampai || tanggalWib(j.dibuat) <= sampai : j.cocok));
  }, [dasar, basis, dari, sampai]);

  const ringkas = useMemo(() => ({
    lowongan: baris.length,
    pelamar: baris.reduce((a, j) => a + j.jumlah, 0),
    nol: baris.filter((j) => !j.jumlah).length,
    dilihat: nilaiTengah(baris.map((j) => j.dilihat)),
  }), [baris]);

  // Perbandingan antarbulan, tidak dipotong periode, supaya bulan yang sepi bisa dibandingkan.
  const perBulan = useMemo(() => {
    const peta = new Map();
    const ambil = (k) => {
      if (!peta.has(k)) peta.set(k, { bulan: k, jobs: [], pelamarMasuk: 0 });
      return peta.get(k);
    };
    dasar.forEach((j) => {
      ambil(tanggalWib(j.dibuat).slice(0, 7)).jobs.push(j);
      j.pelamar.filter(Boolean).forEach((v) => { ambil(tanggalWib(v).slice(0, 7)).pelamarMasuk += 1; });
    });
    return [...peta.values()]
      .sort((a, b) => b.bulan.localeCompare(a.bulan))
      .slice(0, 6)
      .map((r) => ({
        bulan: r.bulan,
        dibuat: r.jobs.length,
        pelamarMasuk: r.pelamarMasuk,
        terisi: r.jobs.length ? Math.round((100 * r.jobs.filter((j) => j.pelamar.length).length) / r.jobs.length) : 0,
        dilihat: nilaiTengah(r.jobs.map((j) => j.dilihat)),
        gaji: r.jobs.length ? Math.round((100 * r.jobs.filter((j) => j.gajiMin || j.gajiMaks).length) / r.jobs.length) : 0,
      }));
  }, [dasar]);

  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return baris
      .filter((j) => (pelamar === 'semua' || (pelamar === 'nol' ? !j.jumlah : j.jumlah > 0))
        && (!q || `${j.judul} ${j.perusahaan}`.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = a[urut.key];
        const y = b[urut.key];
        const hasil = typeof x === 'number' ? x - y : String(x).localeCompare(String(y));
        return (urut.turun ? -hasil : hasil) || b.dilihat - a.dilihat;
      });
  }, [baris, pelamar, cari, urut]);

  const gantiUrut = (key) => setUrut((u) => ({ key, turun: u.key === key ? !u.turun : key !== 'judul' }));
  const kolom = KOLOM.filter((k) => basis === 'masuk' || k.key !== 'total');
  const periode = !dari && !sampai ? 'semua waktu' : `${dari ? labelTanggal(`${dari}T12:00:00+07:00`) : 'awal'} s.d. ${sampai ? labelTanggal(`${sampai}T12:00:00+07:00`) : 'sekarang'}`;

  return (
    <section style={{ marginBottom: '24px' }}>
      <div className="luna-analytic-chart-card" style={{ minWidth: 0 }}>
        <div className="luna-analytic-chart-title" style={{ flexWrap: 'wrap', gap: '8px' }}>
          <span>Daftar Lowongan dan Pelamarnya</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <select className="luna-analytic-select" value={bulan} onChange={(e) => pilihBulan(e.target.value)} aria-label="Bulan">
              <option value="">Bulan: ikut periode halaman</option>
              {daftarBulan.map((k) => <option key={k} value={k}>{labelBulan(k)}</option>)}
            </select>
            <select className="luna-analytic-select" value={basis} onChange={(e) => { setBasis(e.target.value); setTampil(PER_HALAMAN); }} aria-label="Dasar periode">
              <option value="dibuat">Periode: lowongan dibuat</option>
              <option value="masuk">Periode: pelamar masuk</option>
            </select>
            <select className="luna-analytic-select" value={status} onChange={(e) => { setStatus(e.target.value); setTampil(PER_HALAMAN); }} aria-label="Status lowongan">
              <option value="terbit">Hanya yang terbit</option>
              <option value="semua">Semua status</option>
            </select>
            <select className="luna-analytic-select" value={pelamar} onChange={(e) => { setPelamar(e.target.value); setTampil(PER_HALAMAN); }} aria-label="Jumlah pelamar">
              <option value="semua">Semua jumlah pelamar</option>
              <option value="nol">0 pelamar</option>
              <option value="ada">Ada pelamar</option>
            </select>
            <input className="luna-analytic-select" type="search" placeholder="Cari judul atau perusahaan" aria-label="Cari lowongan" value={cari} onChange={(e) => { setCari(e.target.value); setTampil(PER_HALAMAN); }} />
          </div>
        </div>

        <p style={{ fontSize: '12px', color: '#475569', margin: '0 0 10px' }}>
          Periode <strong>{periode}</strong> diterapkan ke tanggal {basis === 'dibuat' ? 'lowongan dibuat' : 'pelamar masuk'} (bukan tanggal daftar recruiter).
          {' '}<strong>{ringkas.lowongan}</strong> lowongan · <strong>{ringkas.pelamar}</strong> pelamar · <strong>{ringkas.nol}</strong> lowongan tanpa pelamar · nilai tengah dilihat <strong>{ringkas.dilihat}</strong>.
        </p>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {kolom.map((k) => (
                  <th key={k.key} style={{ ...th, ...(k.kanan ? angka : null) }} aria-sort={urut.key === k.key ? (urut.turun ? 'descending' : 'ascending') : 'none'}>
                    <button type="button" onClick={() => gantiUrut(k.key)} style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
                      {k.key === 'jumlah' && basis === 'masuk' ? 'Pelamar di Periode' : k.label} {urut.key === k.key ? (urut.turun ? '▼' : '▲') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tersaring.slice(0, tampil).map((j) => (
                <tr key={j.id}>
                  <td style={td}>
                    <div style={{ fontWeight: 600 }}>{j.judul || 'Tanpa judul'}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      {[j.perusahaan, j.lokasi, j.arsip ? 'diarsipkan' : j.terbit ? null : 'belum terbit'].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{labelTanggal(j.dibuat)}</td>
                  <td style={{ ...td, ...angka, fontWeight: 700, color: j.jumlah ? '#0f172a' : '#b45309' }}>{j.jumlah}</td>
                  {basis === 'masuk' && <td style={{ ...td, ...angka }}>{j.total}</td>}
                  <td style={{ ...td, ...angka }}>{j.dilihat}</td>
                  <td style={{ ...td, color: j.gaji ? '#0f172a' : '#94a3b8' }}>{teksGaji(j)}</td>
                </tr>
              ))}
              {!tersaring.length && (
                <tr><td colSpan={kolom.length} style={{ ...td, textAlign: 'center', color: '#94a3b8', padding: '30px' }}>{loading ? 'Memuat...' : 'Tidak ada lowongan yang cocok.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {tersaring.length > tampil && (
          <button type="button" className="luna-analytic-select" style={{ marginTop: '10px', cursor: 'pointer' }} onClick={() => setTampil(tampil + PER_HALAMAN * 2)}>
            Tampilkan lebih banyak ({tersaring.length - tampil} lagi)
          </button>
        )}
      </div>

      <div className="luna-analytic-chart-card" style={{ minWidth: 0, marginTop: '16px' }}>
        <div className="luna-analytic-chart-title"><span>Perbandingan per Bulan (Lowongan Luna)</span></div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}>Bulan</th>
                <th style={{ ...th, ...angka }}>Lowongan dibuat</th>
                <th style={{ ...th, ...angka }}>Pelamar masuk</th>
                <th style={{ ...th, ...angka }}>Lowongan bulan itu yang dapat pelamar</th>
                <th style={{ ...th, ...angka }}>Nilai tengah dilihat</th>
                <th style={{ ...th, ...angka }}>Cantum gaji</th>
              </tr>
            </thead>
            <tbody>
              {perBulan.map((r) => (
                <tr key={r.bulan} onClick={() => pilihBulan(bulan === r.bulan ? '' : r.bulan)} style={{ cursor: 'pointer', background: bulan === r.bulan ? '#eef2ff' : 'transparent' }}>
                  <td style={{ ...td, fontWeight: 600 }}>
                    <button type="button" aria-pressed={bulan === r.bulan} style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: '#4f46e5', cursor: 'pointer' }}>
                      {labelBulan(r.bulan)}
                    </button>
                  </td>
                  <td style={{ ...td, ...angka }}>{r.dibuat}</td>
                  <td style={{ ...td, ...angka }}>{r.pelamarMasuk}</td>
                  <td style={{ ...td, ...angka }}>{r.dibuat ? `${r.terisi}%` : '—'}</td>
                  <td style={{ ...td, ...angka }}>{r.dibuat ? r.dilihat : '—'}</td>
                  <td style={{ ...td, ...angka }}>{r.dibuat ? `${r.gaji}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: '11px', color: '#94a3b8', margin: '8px 0 0' }}>
          Klik nama bulan untuk menampilkan lowongannya di daftar di atas. 6 bulan terakhir, tidak dipotong filter periode. Jumlah dilihat adalah total sampai sekarang, bukan hanya pada bulan itu,
          dan lowongan yang lebih baru punya waktu lebih sedikit untuk dilihat dan dilamar.
        </p>
      </div>
    </section>
  );
}
