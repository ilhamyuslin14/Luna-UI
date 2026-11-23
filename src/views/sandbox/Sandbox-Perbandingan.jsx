import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../config/supabase.js';
import { labelFor } from '../../hooks/lowongan/useKecocokanDummy.js';
import SandboxAlatUkur from './Sandbox-AlatUkur.jsx';

// Perbandingan skor kecocokan: AI (pelamar_kecocokan) lawan tanpa AI (pelamar_kecocokan_non_ai) untuk pasangan
// pelamar-lowongan yang sama. Dipakai untuk menyetel aturan tanpa AI supaya mendekati AI.
// Data dari RPC bandingkan_kecocokan (hanya admin Luna). Menghitung tanpa AI untuk semua pasangan yang sudah
// punya skor AI dilakukan lewat edge function hitung-kecocokan-non-ai (mode batch admin).

const ASPEK = [
  { id: 'keahlian', label: 'Keahlian' },
  { id: 'pengalaman', label: 'Pengalaman' },
  { id: 'kualifikasi', label: 'Kualifikasi' },
  { id: 'pendidikan', label: 'Pendidikan' },
];
const UKURAN_BATCH = 40;
const PER_HALAMAN = 25;
const AMBANG_BEDA = 20; // selisih skor total yang dianggap menonjol
const AMBANG_BEDA_ASPEK = 25;

const FILTER = [
  { id: 'lengkap', label: 'Sudah dibandingkan' },
  { id: 'menonjol', label: `Selisih ≥ ${AMBANG_BEDA}` },
  { id: 'label', label: 'Label berbeda' },
  { id: 'belum', label: 'Belum dihitung tanpa AI' },
  { id: 'semua', label: 'Semua' },
];

// Label selalu dihitung dari skor dengan skala yang dipakai aplikasi (3 tingkat). Label yang tersimpan di tabel AI
// bisa memakai skala lama (mis. "Tidak Sesuai"), jadi tidak dipakai untuk membandingkan.
const labelAi = (r) => (r.ai_score != null ? labelFor(r.ai_score) : null);
const labelNon = (r) => (r.non_score != null ? labelFor(r.non_score) : null);

const rata = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const fmt = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n) ? '–' : n.toFixed(d).replace('.', ','));

function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = rata(xs); const my = rata(ys);
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

function hitungRingkasan(baris) {
  const pasang = baris.filter((r) => r.ai_score != null && r.non_score != null);
  const selisih = pasang.map((r) => r.non_score - r.ai_score);
  const aspek = {};
  for (const a of ASPEK) {
    const d = pasang
      .map((r) => [r.ai_aspek?.[a.id]?.skor, r.non_aspek?.[a.id]?.skor])
      .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
      .map(([x, y]) => Math.abs(y - x));
    aspek[a.id] = { n: d.length, mae: rata(d) };
  }
  return {
    jumlahBaris: baris.length,
    adaAi: baris.filter((r) => r.ai_score != null).length,
    adaNon: baris.filter((r) => r.non_score != null).length,
    pasang: pasang.length,
    mae: rata(selisih.map(Math.abs)),
    bias: rata(selisih),
    labelSama: pasang.length ? (100 * pasang.filter((r) => labelAi(r) === labelNon(r)).length) / pasang.length : null,
    korelasi: pearson(pasang.map((r) => r.ai_score), pasang.map((r) => r.non_score)),
    aspek,
  };
}

const NADA_LABEL = {
  Tinggi: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Sedang: 'bg-amber-50 text-amber-700 border-amber-200',
  Rendah: 'bg-rose-50 text-rose-700 border-rose-200',
};
function Label({ nama }) {
  if (!nama) return null;
  return <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${NADA_LABEL[nama] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>{nama}</span>;
}

function Kartu({ judul, nilai, catatan }) {
  return (
    <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
      <p className="text-[11px] font-bold tracking-wider uppercase text-slate-400">{judul}</p>
      <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">{nilai}</p>
      {catatan && <p className="mt-0.5 text-xs text-slate-500 leading-snug">{catatan}</p>}
    </div>
  );
}

export default function SandboxPerbandingan({ aktif = true }) {
  const [baris, setBaris] = useState([]);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState('');
  const [pernahMuat, setPernahMuat] = useState(false);
  const [filter, setFilter] = useState('lengkap');
  const [halaman, setHalaman] = useState(1);
  const [paksa, setPaksa] = useState(true);
  const [proses, setProses] = useState(null); // { selesai, total, dihitung, simpanan, tidakBisa, gagal, selesaiSemua }

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat('');
    const { data, error } = await supabase.rpc('bandingkan_kecocokan');
    if (error) setGalat(error.message || 'Gagal memuat perbandingan.');
    else setBaris(data || []);
    setMemuat(false);
    setPernahMuat(true);
  }, []);

  // Dimuat saat tab pertama kali dibuka, bukan saat Sandbox dibuka.
  useEffect(() => { if (aktif && !pernahMuat) muat(); }, [aktif, pernahMuat, muat]);
  useEffect(() => { setHalaman(1); }, [filter]);

  const ringkasan = useMemo(() => hitungRingkasan(baris), [baris]);
  const emailPer = useMemo(() => Object.fromEntries(baris.filter((r) => r.pelamar_email).map((r) => [r.pelamar_id, r.pelamar_email])), [baris]);
  const versi = useMemo(() => [...new Set(baris.map((r) => r.non_metode).filter(Boolean))].join(', '), [baris]);

  const tampil = useMemo(() => {
    const ada = (r) => r.ai_score != null && r.non_score != null;
    const sel = (r) => Math.abs(r.non_score - r.ai_score);
    let daftar = baris;
    if (filter === 'lengkap') daftar = baris.filter(ada);
    else if (filter === 'menonjol') daftar = baris.filter((r) => ada(r) && sel(r) >= AMBANG_BEDA);
    else if (filter === 'label') daftar = baris.filter((r) => ada(r) && labelAi(r) !== labelNon(r));
    else if (filter === 'belum') daftar = baris.filter((r) => r.ai_score != null && r.non_score == null);
    // Yang selisihnya terbesar di atas: itu yang paling berguna untuk menyetel aturan.
    return [...daftar].sort((a, b) => (ada(b) ? sel(b) : -1) - (ada(a) ? sel(a) : -1));
  }, [baris, filter]);

  const totalHalaman = Math.max(1, Math.ceil(tampil.length / PER_HALAMAN));
  const halamanIni = tampil.slice((halaman - 1) * PER_HALAMAN, halaman * PER_HALAMAN);

  const hitungSemua = async () => {
    const pasangan = baris.filter((r) => r.ai_score != null).map((r) => ({ pelamarId: r.pelamar_id, jobKey: r.job_key }));
    if (!pasangan.length || proses) return;
    const st = { selesai: 0, total: pasangan.length, dihitung: 0, simpanan: 0, tidakBisa: 0, gagal: 0, selesaiSemua: false };
    setProses({ ...st });
    for (let i = 0; i < pasangan.length; i += UKURAN_BATCH) {
      const potong = pasangan.slice(i, i + UKURAN_BATCH);
      const { data, error } = await supabase.functions.invoke('hitung-kecocokan-non-ai', { body: { pasangan: potong, force: paksa } });
      if (error || data?.error) {
        st.gagal += potong.length;
      } else {
        st.dihitung += data.dihitung || 0;
        st.simpanan += data.dariSimpanan || 0;
        st.tidakBisa += data.tidakBisaDinilai || 0;
        st.gagal += data.gagal || 0;
      }
      st.selesai += potong.length;
      setProses({ ...st });
    }
    setProses({ ...st, selesaiSemua: true });
    await muat();
  };

  const jalan = proses && !proses.selesaiSemua;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-xl font-extrabold text-slate-900">Perbandingan Skor: AI lawan Tanpa AI</h2>
          <p className="mt-1 text-sm text-slate-500 leading-relaxed">
            Satu baris per pasangan pelamar dan lowongan. Tabel diurutkan dari selisih terbesar, jadi bagian teratas adalah yang paling perlu disetel di aturan tanpa AI.
            {versi && <> Versi aturan di data: <b className="text-slate-700">{versi}</b>.</>}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <button type="button" onClick={muat} disabled={memuat || jalan} className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {memuat ? 'Memuat…' : 'Muat ulang'}
            </button>
            <button type="button" onClick={hitungSemua} disabled={memuat || jalan || !ringkasan.adaAi} className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50">
              {jalan ? 'Menghitung…' : `Hitung tanpa AI untuk ${ringkasan.adaAi} pasangan`}
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-500 cursor-pointer select-none">
            <input type="checkbox" checked={paksa} onChange={(e) => setPaksa(e.target.checked)} disabled={jalan} className="w-3.5 h-3.5 accent-orange-600" />
            Hitung ulang meski aturan belum berubah
          </label>
        </div>
      </div>

      {proses && (
        <div className="p-4 rounded-xl bg-orange-50 border border-orange-200">
          <div className="flex items-center justify-between text-sm font-semibold text-orange-800">
            <span>{proses.selesaiSemua ? 'Selesai' : 'Menghitung tanpa AI…'} {proses.selesai} / {proses.total}</span>
            <span className="text-xs font-medium text-orange-700">
              dihitung {proses.dihitung} · dari simpanan {proses.simpanan} · tidak bisa dinilai {proses.tidakBisa} · gagal {proses.gagal}
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-orange-100 overflow-hidden">
            <div className="h-full bg-orange-500 transition-all" style={{ width: `${(100 * proses.selesai) / proses.total}%` }} />
          </div>
          {proses.selesaiSemua && proses.tidakBisa > 0 && (
            <p className="mt-2 text-xs text-orange-700">"Tidak bisa dinilai" berarti lowongan tidak memuat syarat yang cukup untuk aturan tanpa AI. Pasangan itu tidak ikut dibandingkan.</p>
          )}
        </div>
      )}

      {galat && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">{galat}</div>}

      <SandboxAlatUkur emailPer={emailPer} baris={baris} />

      {pernahMuat && !galat && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Kartu judul="Pasangan dibandingkan" nilai={ringkasan.pasang} catatan={`${ringkasan.adaAi} punya skor AI, ${ringkasan.adaNon} punya skor tanpa AI`} />
            <Kartu judul="Rata-rata selisih" nilai={fmt(ringkasan.mae)} catatan="Selisih mutlak skor total. Makin kecil makin mendekati AI." />
            <Kartu judul="Kecenderungan" nilai={ringkasan.bias === null ? '–' : `${ringkasan.bias > 0 ? '+' : ''}${fmt(ringkasan.bias)}`} catatan="Tanpa AI dikurangi AI. Positif berarti lebih murah hati." />
            <Kartu judul="Label sama" nilai={ringkasan.labelSama === null ? '–' : `${fmt(ringkasan.labelSama, 0)}%`} catatan="Tinggi, Sedang, atau Rendah yang sama." />
            <Kartu judul="Korelasi" nilai={fmt(ringkasan.korelasi, 2)} catatan="Seberapa searah urutan kedua skor (1 = sama persis)." />
          </div>

          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
            <p className="text-[11px] font-bold tracking-wider uppercase text-slate-400 mb-2">Rata-rata selisih per aspek</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {ASPEK.map((a) => (
                <div key={a.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold text-slate-700">{a.label}</span>
                    <span className="font-extrabold text-slate-900 tabular-nums">{fmt(ringkasan.aspek[a.id].mae)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-orange-400" style={{ width: `${Math.min(100, ringkasan.aspek[a.id].mae || 0)}%` }} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">dari {ringkasan.aspek[a.id].n} pasangan</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">Arahkan kursor ke skor aspek untuk melihat catatan teknis penilaian tanpa AI. Aspek dengan selisih terbesar adalah yang paling layak disetel lebih dulu. Hanya pasangan yang kedua mesinnya memberi skor untuk aspek itu yang dihitung.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {FILTER.map((f) => (
              <button key={f.id} type="button" onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${filter === f.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}>
                {f.label}
              </button>
            ))}
            <span className="ml-auto text-xs text-slate-400">{tampil.length} baris</span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <th className="px-4 py-3 font-bold">Lowongan dan pelamar</th>
                  <th className="px-3 py-3 font-bold">AI</th>
                  <th className="px-3 py-3 font-bold">Tanpa AI</th>
                  <th className="px-3 py-3 font-bold">Selisih</th>
                  {ASPEK.map((a) => <th key={a.id} className="px-3 py-3 font-bold whitespace-nowrap">{a.label}<span className="block normal-case tracking-normal font-medium text-slate-300">AI / tanpa AI</span></th>)}
                </tr>
              </thead>
              <tbody>
                {halamanIni.length === 0 && (
                  <tr><td colSpan={4 + ASPEK.length} className="px-4 py-10 text-center text-slate-400">
                    {filter === 'lengkap' ? 'Belum ada pasangan yang punya skor di kedua mesin. Klik "Hitung tanpa AI" di atas.' : 'Tidak ada baris untuk filter ini.'}
                  </td></tr>
                )}
                {halamanIni.map((r) => {
                  const ada = r.ai_score != null && r.non_score != null;
                  const d = ada ? r.non_score - r.ai_score : null;
                  return (
                    <tr key={`${r.pelamar_id}:${r.job_key}`} className="border-b border-slate-100 last:border-0 align-top">
                      <td className="px-4 py-3 min-w-[240px]">
                        <p className="font-semibold text-slate-900 leading-snug">{r.judul || r.job_key}</p>
                        <p className="text-xs text-slate-500">{r.perusahaan || '–'}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{r.pelamar_email || r.pelamar_id.slice(0, 8)}</p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">{r.ai_score != null ? <><b className="tabular-nums">{r.ai_score}</b> <Label nama={labelAi(r)} /></> : <span className="text-slate-300">–</span>}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{r.non_score != null ? <><b className="tabular-nums">{r.non_score}</b> <Label nama={labelNon(r)} /></> : <span className="text-slate-300">belum</span>}</td>
                      <td className={`px-3 py-3 font-extrabold tabular-nums whitespace-nowrap ${d === null ? 'text-slate-300' : Math.abs(d) >= AMBANG_BEDA ? 'text-rose-600' : 'text-slate-700'}`}>
                        {d === null ? '–' : `${d > 0 ? '+' : ''}${d}`}
                      </td>
                      {ASPEK.map((a) => {
                        const x = r.ai_aspek?.[a.id]?.skor;
                        const y = r.non_aspek?.[a.id]?.skor;
                        const beda = Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) >= AMBANG_BEDA_ASPEK;
                        return (
                          <td key={a.id} title={r.non_aspek?.[a.id]?.catatan || undefined} className={`px-3 py-3 whitespace-nowrap tabular-nums text-xs ${r.non_aspek?.[a.id]?.catatan ? 'cursor-help ' : ''}${beda ? 'text-rose-600 font-bold' : 'text-slate-600'}`}>
                            {Number.isFinite(x) ? x : '–'} / {Number.isFinite(y) ? y : '–'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalHalaman > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <button type="button" onClick={() => setHalaman((h) => Math.max(1, h - 1))} disabled={halaman <= 1} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-600 disabled:opacity-40">Sebelumnya</button>
              <span className="text-slate-500 tabular-nums">Halaman {halaman} dari {totalHalaman}</span>
              <button type="button" onClick={() => setHalaman((h) => Math.min(totalHalaman, h + 1))} disabled={halaman >= totalHalaman} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-600 disabled:opacity-40">Berikutnya</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
