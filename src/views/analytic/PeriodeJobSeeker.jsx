import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';
import { tanggalWib, geserHari } from './waktu.js';

// Filter periode (menurut tanggal daftar, WIB) dan grafik pendaftar harian untuk Job Seeker Analytics.

export const PERIODE_AWAL = { preset: 'semua', dari: '', sampai: '' };

const PRESET = [
  ['semua', 'Semua'],
  ['hari_ini', 'Hari ini'],
  ['7_hari', '7 hari'],
  ['30_hari', '30 hari'],
  ['bulan_ini', 'Bulan ini'],
  ['kustom', 'Rentang sendiri'],
];

function rentangPreset(preset) {
  const hariIni = tanggalWib(new Date());
  if (preset === 'hari_ini') return { dari: hariIni, sampai: hariIni };
  if (preset === '7_hari') return { dari: geserHari(hariIni, -6), sampai: hariIni };
  if (preset === '30_hari') return { dari: geserHari(hariIni, -29), sampai: hariIni };
  if (preset === 'bulan_ini') return { dari: `${hariIni.slice(0, 7)}-01`, sampai: hariIni };
  return { dari: '', sampai: '' };
}

export function dalamPeriode(waktu, { dari, sampai }) {
  if (!dari && !sampai) return true;
  if (!waktu) return false;
  const t = tanggalWib(waktu);
  return (!dari || t >= dari) && (!sampai || t <= sampai);
}

const SERI = [
  { key: 'daftar', label: 'Daftar', warna: '#4f46e5' },
  { key: 'cv', label: 'Sudah unggah CV', warna: '#0d9488' },
  { key: 'klik', label: 'Sudah klik lowongan', warna: '#f59e0b' },
];

const labelHari = (t) => new Date(`${t}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function FilterPeriode({ periode, onChange, jumlah, total }) {
  const tombol = (aktif) => ({
    border: `1px solid ${aktif ? '#4f46e5' : '#cbd5e1'}`,
    background: aktif ? '#4f46e5' : '#ffffff',
    color: aktif ? '#ffffff' : '#475569',
    borderRadius: '6px',
    padding: '6px 12px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
  });
  const isian = { border: '1px solid #cbd5e1', borderRadius: '6px', padding: '5px 8px', fontSize: '12px', color: '#0f172a', background: '#ffffff' };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 16px', marginBottom: '20px' }}>
      <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', marginRight: '4px' }}>Periode daftar (WIB)</span>
      {PRESET.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={periode.preset === key}
          style={tombol(periode.preset === key)}
          onClick={() => onChange(key === 'kustom' ? { ...periode, preset: key } : { preset: key, ...rentangPreset(key) })}
        >
          {label}
        </button>
      ))}
      {periode.preset === 'kustom' && (
        <>
          <input type="date" aria-label="Dari tanggal" style={isian} value={periode.dari} max={periode.sampai || undefined} onChange={(e) => onChange({ ...periode, dari: e.target.value })} />
          <span style={{ fontSize: '12px', color: '#64748b' }}>sampai</span>
          <input type="date" aria-label="Sampai tanggal" style={isian} value={periode.sampai} min={periode.dari || undefined} onChange={(e) => onChange({ ...periode, sampai: e.target.value })} />
        </>
      )}
      <span style={{ marginLeft: 'auto', fontSize: '12px', color: '#64748b' }}>
        <strong style={{ color: '#0f172a' }}>{jumlah}</strong> dari {total} pendaftar
      </span>
    </div>
  );
}

export function GrafikHarian({ pendaftar, periode }) {
  const harian = useMemo(() => {
    const tanggal = pendaftar.filter((x) => x.created_at).map((x) => tanggalWib(x.created_at)).sort();
    const awal = periode.dari || tanggal[0];
    const akhir = periode.sampai || tanggalWib(new Date());
    if (!awal || awal > akhir) return [];
    const peta = new Map();
    // Semua hari dalam rentang, termasuk yang kosong. Dibatasi 366 hari terakhir.
    let mulai = awal < geserHari(akhir, -365) ? geserHari(akhir, -365) : awal;
    for (; mulai <= akhir; mulai = geserHari(mulai, 1)) peta.set(mulai, { tanggal: labelHari(mulai), daftar: 0, cv: 0, klik: 0 });
    pendaftar.forEach((x) => {
      const r = x.created_at && peta.get(tanggalWib(x.created_at));
      if (!r) return;
      r.daftar += 1;
      if (x.cv_status === 'Yes') r.cv += 1;
      if ((x.unik_click || 0) > 0) r.klik += 1;
    });
    return [...peta.values()];
  }, [pendaftar, periode]);

  if (!harian.length) return null;
  const tertinggi = Math.max(1, ...harian.map((r) => r.daftar));

  return (
    <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '18px 20px', marginBottom: '20px' }}>
      <h2 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 3px', color: '#0f172a' }}>Pendaftar per Hari</h2>
      <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 14px' }}>
        Dikelompokkan menurut tanggal daftar. Unggah CV dan klik lowongan adalah status pendaftar hari itu sekarang, bukan tanggal kejadiannya.
      </p>
      {/* Legenda berisi total tiap seri pada periode ini */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginBottom: '10px' }}>
        {SERI.map((x) => (
          <span key={x.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: x.warna }} />
            {x.label} · {harian.reduce((a, r) => a + r[x.key], 0)}
          </span>
        ))}
      </div>
      {/* Rentang panjang: grafik digeser ke samping supaya batangnya tidak terlalu tipis */}
      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: `${harian.length * 34}px` }}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={harian} margin={{ top: 4, right: 4, bottom: 0, left: -28 }} barGap={1} barCategoryGap="20%">
              <CartesianGrid vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="tanggal" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} minTickGap={16} />
              <YAxis domain={[0, tertinggi]} allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f8fafc' }} />
              {SERI.map((x) => (
                <Bar key={x.key} dataKey={x.key} name={x.label} fill={x.warna} radius={[3, 3, 0, 0]} maxBarSize={28} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
