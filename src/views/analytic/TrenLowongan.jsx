import React, { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LabelList, ResponsiveContainer } from 'recharts';

// Tren posisi pada lowongan yang dibuat di Luna (tanpa impor job portal): peringkat kelompok posisi,
// pelamar per bulan, dan 10 judul dengan pelamar terbanyak.

const WARNA = '#4f46e5';
const SEMUA = 'Semua posisi';

// Dicocokkan per kata utuh terhadap judul lowongan; kelompok pertama yang cocok dipakai, jadi urutannya penting
// ("HR Admin" masuk HR, "Account Executive" masuk Sales).
const KELOMPOK = [
  ['HR', /\b(hr|hrd|hrga|human resources?|recruit(er|ment)?|rekrut(men)?|talent|people|personalia)\b/],
  ['IT & Data', /\b(it|developer|programmer|software|front ?end|back ?end|full ?stack|devops|qa|ui|ux|data(?! entry)|ai|system analyst|network|programer)\b/],
  ['Penagihan', /\b(penagihan|collection|collector)\b/],
  ['Sales & BD', /\b(sales|salesman|penjualan|business development|bd|sdr|account executive|account manager|telesales|telemarketing|canvasser|promotor|relationship officer)\b/],
  ['Marketing & Kreatif', /\b(marketing|pemasaran|konten|marcomm|content|social media|desain|design(er)?|creative|kreatif|video(grapher)?|editor|host|live)\b/],
  ['Finance & Akuntansi', /\b(finance|keuangan|accounting|accountant|akunting|akuntansi|akuntan|tax|pajak|audit(or)?|kasir|cashier)\b/],
  ['Admin', /\b(admin|data entry|administrasi|administration|sekretaris|secretary|receptionist|resepsionis|front office|ga)\b/],
  ['Customer Service', /\b(customer|cs|call cent(er|re)|helpdesk)\b/],
  ['F&B & Retail', /\b(crew|barista|cook|chef|waiter|waitress|kitchen|spg|spb|store|outlet|bartender|pramuniaga|dapur|beauty advisor)\b/],
  ['Operasional & Teknik', /\b(operator|teknisi|technician|mekanik|mechanic|engineer|foreman|plant|produksi|production|qc|quality|gudang|warehouse|logistik|logistic|driver|supir|purchasing|procurement|shipping|maintenance|operasional|operation|kurir|delivery|helper|drafter)\b/],
  ['Pendidikan', /\b(guru|tutor|pengajar|instruktur|dosen|trainer)\b/],
];

const normal = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();
const kelompokJudul = (judul) => KELOMPOK.find(([, pola]) => pola.test(normal(judul)))?.[0] || 'Lainnya';
// "Tes Wawasan ..." adalah nama materi ajar, bukan data uji.
const dataUji = (judul) => /\b(test|testing|tes(?! wawasan))\b/.test(normal(judul));

function nilaiTengah(angka) {
  if (!angka.length) return 0;
  const x = [...angka].sort((a, b) => a - b);
  const m = Math.floor(x.length / 2);
  return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2;
}

// 'YYYY-MM' menurut waktu Jakarta.
const bulanWib = (v) => new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }).slice(0, 7);
const labelBulan = (k) => new Date(`${k}-15T00:00:00Z`).toLocaleDateString('id-ID', { month: 'short', year: '2-digit', timeZone: 'UTC' });

// Semua bulan dari yang pertama sampai terakhir, termasuk yang kosong.
function deretBulan(awal, akhir) {
  const hasil = [];
  let [t, b] = awal.split('-').map(Number);
  for (let k = awal; k <= akhir; k = `${t}-${String(b).padStart(2, '0')}`) {
    hasil.push(k);
    b += 1;
    if (b > 12) { b = 1; t += 1; }
  }
  return hasil;
}

const METRIK = [
  { key: 'pelamar', label: 'Total pelamar' },
  { key: 'tengah', label: 'Nilai tengah per lowongan' },
  { key: 'terisi', label: '% lowongan dapat pelamar' },
];

const th = { textAlign: 'left', padding: '6px 8px', fontSize: '11px', color: '#64748b', borderBottom: '1px solid #e2e8f0' };
const td = { padding: '6px 8px', fontSize: '12px', color: '#0f172a', borderBottom: '1px solid #f1f5f9' };
const angka = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

export default function TrenLowongan({ lowongan, loading }) {
  const [metrik, setMetrik] = useState('pelamar');
  const [pilih, setPilih] = useState(SEMUA);

  const { bersih, jumlahUji } = useMemo(() => {
    const hasil = lowongan.filter((j) => !dataUji(j.judul)).map((j) => ({ ...j, kelompok: kelompokJudul(j.judul) }));
    return { bersih: hasil, jumlahUji: lowongan.length - hasil.length };
  }, [lowongan]);

  const peringkat = useMemo(() => {
    const peta = new Map();
    bersih.forEach((j) => {
      if (!peta.has(j.kelompok)) peta.set(j.kelompok, []);
      peta.get(j.kelompok).push(j.pelamar.length);
    });
    return [...peta]
      .map(([nama, daftar]) => ({
        nama,
        lowongan: daftar.length,
        pelamar: daftar.reduce((a, b) => a + b, 0),
        tengah: nilaiTengah(daftar),
        terisi: Math.round((100 * daftar.filter(Boolean).length) / daftar.length),
      }))
      .sort((a, b) => b[metrik] - a[metrik] || b.pelamar - a.pelamar);
  }, [bersih, metrik]);

  // Kelompok yang dipilih bisa hilang saat filter periode berubah.
  const aktif = peringkat.some((r) => r.nama === pilih) ? pilih : SEMUA;
  const terpilih = useMemo(() => (aktif === SEMUA ? bersih : bersih.filter((j) => j.kelompok === aktif)), [bersih, aktif]);

  const bulanan = useMemo(() => {
    const semuaWaktu = bersih.flatMap((j) => j.pelamar.filter(Boolean).map(bulanWib));
    if (!semuaWaktu.length) return [];
    const hitung = {};
    terpilih.forEach((j) => j.pelamar.filter(Boolean).forEach((v) => {
      const k = bulanWib(v);
      hitung[k] = (hitung[k] || 0) + 1;
    }));
    const urut = [...semuaWaktu].sort();
    return deretBulan(urut[0], bulanWib(new Date())).map((k) => ({ bulan: labelBulan(k), pelamar: hitung[k] || 0 }));
  }, [bersih, terpilih]);

  const teratas = useMemo(
    () => terpilih.filter((j) => j.pelamar.length).sort((a, b) => b.pelamar.length - a.pelamar.length).slice(0, 10),
    [terpilih],
  );

  const maks = Math.max(1, ...peringkat.map((r) => r[metrik]));
  const tampilNilai = (v) => (metrik === 'terisi' ? `${v}%` : v.toLocaleString('id-ID'));
  const kosong = <div style={{ padding: '30px', textAlign: 'center', color: '#94a3b8', fontSize: '12px' }}>{loading ? 'Memuat...' : 'Belum ada data pada periode ini.'}</div>;

  return (
    <section style={{ marginBottom: '24px' }}>
      <div style={{ margin: '0 0 12px' }}>
        <h2 style={{ fontSize: '16px', margin: '0 0 4px', color: '#0f172a' }}>Tren Posisi di Lowongan Luna</h2>
        <p style={{ fontSize: '12px', color: '#64748b', margin: 0 }}>
          Lowongan terbit yang dibuat di Luna, tanpa impor job portal. Filter periode mengikuti tanggal daftar recruiter.
          {jumlahUji > 0 ? ` ${jumlahUji} lowongan uji (judul berisi "test" atau "tes") disembunyikan.` : ''}{' '}
          Pelamar tercatat bisa mencakup CV yang diunggah recruiter; data yang tersedia tidak membedakannya.
        </p>
      </div>

      <div className="luna-analytic-charts-grid">
        <div className="luna-analytic-chart-card" style={{ minWidth: 0 }}>
          <div className="luna-analytic-chart-title" style={{ flexWrap: 'wrap', gap: '8px' }}>
            <span>Peringkat Kelompok Posisi</span>
            <select className="luna-analytic-select" value={metrik} onChange={(e) => setMetrik(e.target.value)} aria-label="Urutkan peringkat menurut">
              {METRIK.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>
          {!peringkat.length ? kosong : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>Kelompok</th>
                    <th style={{ ...th, width: '40%' }}>{METRIK.find((m) => m.key === metrik).label}</th>
                    <th style={{ ...th, ...angka }}>Lowongan</th>
                    <th style={{ ...th, ...angka }}>Pelamar</th>
                  </tr>
                </thead>
                <tbody>
                  {peringkat.map((r) => (
                    <tr
                      key={r.nama}
                      onClick={() => setPilih(aktif === r.nama ? SEMUA : r.nama)}
                      style={{ cursor: 'pointer', background: aktif === r.nama ? '#eef2ff' : 'transparent' }}
                      title={`${r.nama}: ${r.pelamar} pelamar dari ${r.lowongan} lowongan, nilai tengah ${r.tengah}, ${r.terisi}% dapat pelamar. Klik untuk menyaring.`}
                    >
                      <td style={td}>
                        <button type="button" aria-pressed={aktif === r.nama} style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', fontWeight: 600, color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                          {r.nama}
                        </button>
                      </td>
                      <td style={td}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ flex: 1, minWidth: '60px' }}>
                            <div style={{ width: `${(100 * r[metrik]) / maks}%`, height: '10px', background: WARNA, borderRadius: '0 4px 4px 0' }} />
                          </div>
                          <span style={{ ...angka, minWidth: '38px', fontWeight: 600 }}>{tampilNilai(r[metrik])}</span>
                        </div>
                      </td>
                      <td style={{ ...td, ...angka }}>{r.lowongan}</td>
                      <td style={{ ...td, ...angka }}>{r.pelamar}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="luna-analytic-chart-card" style={{ minWidth: 0 }}>
          <div className="luna-analytic-chart-title" style={{ flexWrap: 'wrap', gap: '8px' }}>
            <span>Pelamar per Bulan</span>
            <select className="luna-analytic-select" value={aktif} onChange={(e) => setPilih(e.target.value)} aria-label="Kelompok posisi">
              <option value={SEMUA}>{SEMUA}</option>
              {peringkat.map((r) => <option key={r.nama} value={r.nama}>{r.nama}</option>)}
            </select>
          </div>
          {!bulanan.length ? kosong : (
            <>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={bulanan} margin={{ top: 20, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(v) => [v, 'Pelamar']} />
                  <Bar dataKey="pelamar" fill={WARNA} radius={[4, 4, 0, 0]} maxBarSize={36}>
                    <LabelList dataKey="pelamar" position="top" style={{ fontSize: 11, fill: '#475569' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <p style={{ fontSize: '11px', color: '#94a3b8', margin: '4px 0 0' }}>
                Dihitung menurut tanggal melamar (WIB). Bulan terakhir masih berjalan.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="luna-analytic-chart-card" style={{ minWidth: 0, marginTop: '16px' }}>
        <div className="luna-analytic-chart-title">
          <span>10 Judul dengan Pelamar Terbanyak · {aktif}</span>
        </div>
        {!teratas.length ? kosong : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Judul Lowongan</th>
                  <th style={th}>Perusahaan</th>
                  <th style={th}>Kelompok</th>
                  <th style={{ ...th, ...angka }}>Pelamar</th>
                  <th style={{ ...th, ...angka }}>Dilihat</th>
                  <th style={th}>Dibuat</th>
                </tr>
              </thead>
              <tbody>
                {teratas.map((j) => (
                  <tr key={j.id}>
                    <td style={{ ...td, fontWeight: 600 }}>{j.judul || 'Tanpa judul'}</td>
                    <td style={td}>{j.perusahaan}</td>
                    <td style={td}>{j.kelompok}</td>
                    <td style={{ ...td, ...angka, fontWeight: 700 }}>{j.pelamar.length}</td>
                    <td style={{ ...td, ...angka }}>{j.dilihat}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{new Date(j.dibuat).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
