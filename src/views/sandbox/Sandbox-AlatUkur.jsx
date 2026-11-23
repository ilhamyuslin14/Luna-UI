import { useState } from 'react';
import { supabase } from '../../config/supabase.js';
import { labelFor } from '../../hooks/lowongan/useKecocokanDummy.js';

// Alat ukur untuk menyetel aturan tanpa AI. Memanggil mode "evaluasi" di edge function hitung-kecocokan-non-ai:
// semua dihitung ulang di server TANPA menyimpan apa pun, dan angka konfigurasi bisa diganti sementara lewat JSON.
// Pekerjaannya dipecah jadi potongan kecil (satu permintaan edge function dibatasi waktu CPU) dan diatur dari sini.
//  - Dasar  = aturan yang terpasang. Coba = aturan yang sama dengan sebagian angka diganti.
//  - Metrik terhadap AI dihitung per CV, supaya kelihatan kalau perbaikan hanya bagus di satu CV.
//  - AUC judul tidak memakai skor AI: seberapa sering lowongan yang judulnya sejalan dengan jabatan di CV mendapat skor
//    lebih tinggi daripada yang tidak sejalan, dari sampel 200 lowongan eksternal. Label lemah, dipakai untuk membandingkan versi.

const ASPEK = [
  { id: 'keahlian', label: 'Keahlian' },
  { id: 'pengalaman', label: 'Pengalaman' },
  { id: 'kualifikasi', label: 'Kualifikasi' },
  { id: 'pendidikan', label: 'Pendidikan' },
];

const CONTOH = `{
  "keahlian": { "seniorBatasKeahlian": 25, "penaltiPerSyaratKosong": 6 },
  "kualifikasi": { "lantaiBilaAdaSyarat": 30 }
}`;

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

function metrik(pasang) {
  const p = pasang.filter((r) => Number.isFinite(r.ai) && Number.isFinite(r.non));
  const d = p.map((r) => r.non - r.ai);
  return {
    n: p.length,
    mae: rata(d.map(Math.abs)),
    bias: rata(d),
    labelSama: p.length ? (100 * p.filter((r) => labelFor(r.ai) === labelFor(r.non)).length) / p.length : null,
    korelasi: pearson(p.map((r) => r.ai), p.map((r) => r.non)),
    sel20: p.filter((r) => Math.abs(r.non - r.ai) >= 20).length,
  };
}

function ringkas(hasil) {
  const kelompok = {};
  for (const r of hasil.pasangan) (kelompok[r.pelamarId] ||= []).push(r);
  const per = Object.fromEntries(Object.entries(kelompok).map(([id, p]) => [id, metrik(p)]));
  const aucPer = Object.fromEntries(hasil.auc.map((a) => [a.pelamarId, a]));
  const aspek = {};
  for (const a of ASPEK) {
    const d = hasil.pasangan
      .filter((r) => r.nonAspek && Number.isFinite(r.aiAspek?.[a.id]) && Number.isFinite(r.nonAspek?.[a.id]))
      .map((r) => r.nonAspek[a.id] - r.aiAspek[a.id]);
    aspek[a.id] = { n: d.length, mae: rata(d.map(Math.abs)), bias: rata(d) };
  }
  const maeCv = Object.values(per).map((m) => m.mae).filter((x) => x !== null);
  const aucCv = hasil.auc.map((a) => a.auc).filter((x) => x !== null);
  return { awal: hasil.awal, versi: hasil.versi, semua: metrik(hasil.pasangan), per, aucPer, aspek, maeMakro: rata(maeCv), aucMakro: rata(aucCv), sampel: hasil.sampel, konfig: hasil.konfig };
}

const UKURAN_POTONGAN = 40; // sama dengan MAKS_POTONGAN di edge function
const UKURAN_SAMPEL = 200;  // lowongan eksternal per CV untuk AUC

function hitungAuc(positif, negatif) {
  if (!positif.length || !negatif.length) return null;
  let menang = 0;
  for (const p of positif) for (const n of negatif) menang += p > n ? 1 : p === n ? 0.5 : 0;
  return menang / (positif.length * negatif.length);
}

async function panggil(body) {
  const { data, error } = await supabase.functions.invoke('hitung-kecocokan-non-ai', { body });
  if (error || data?.error) throw new Error(data?.message || error?.message || 'Evaluasi gagal.');
  return data;
}

// Menjalankan evaluasi lengkap dalam potongan kecil. awalTetap = posisi sampel lowongan yang dipakai ulang supaya
// "coba" dibandingkan dengan "dasar" pada lowongan yang sama (selisih AUC murni karena aturan, bukan karena sampel).
async function evaluasiPenuh({ konfig, baris, awalTetap, onProgress }) {
  const pasangan = baris.filter((r) => r.ai_score != null).map((r) => ({ pelamarId: r.pelamar_id, jobKey: r.job_key }));
  const cvIds = [...new Set(pasangan.map((x) => x.pelamarId))];
  const info = await panggil({ evaluasi: 'info' });
  const awal = awalTetap ?? Math.floor(Math.random() * Math.max(1, info.jumlah - UKURAN_SAMPEL));

  const potongan = [];
  for (let i = 0; i < pasangan.length; i += UKURAN_POTONGAN) potongan.push(pasangan.slice(i, i + UKURAN_POTONGAN));
  const langkahAuc = Math.ceil(UKURAN_SAMPEL / UKURAN_POTONGAN);
  const total = potongan.length + cvIds.length * langkahAuc;
  let selesai = 0;
  const tandai = () => { selesai += 1; onProgress(`Menghitung ${selesai} / ${total}`); };

  let versi = info.versi;
  const hasilNon = [];
  for (let i = 0; i < potongan.length; i += 3) {
    const rs = await Promise.all(potongan.slice(i, i + 3).map(async (c) => { const r = await panggil({ evaluasi: 'pasangan', pasangan: c, konfig }); tandai(); return r; }));
    for (const r of rs) { versi = r.versi; hasilNon.push(...r.hasil); }
  }
  const baris$ = new Map(baris.map((r) => [`${r.pelamar_id}|${r.job_key}`, r]));
  const gabung = hasilNon.map((h) => {
    const b = baris$.get(`${h.pelamarId}|${h.jobKey}`);
    return {
      pelamarId: h.pelamarId, jobKey: h.jobKey, ai: b?.ai_score, non: h.non,
      aiAspek: Object.fromEntries(ASPEK.map((a) => [a.id, b?.ai_aspek?.[a.id]?.skor ?? null])),
      nonAspek: h.nonAspek,
    };
  });

  const agregat = Object.fromEntries(cvIds.map((id) => [id, { positif: [], negatif: [], tidakDinilai: 0 }]));
  for (let i = 0; i < UKURAN_SAMPEL; i += UKURAN_POTONGAN) {
    const rs = await Promise.all(cvIds.map(async (id) => {
      const r = await panggil({ evaluasi: 'auc', pelamarId: id, awal: awal + i, jumlah: UKURAN_POTONGAN, konfig });
      tandai();
      return [id, r];
    }));
    for (const [id, r] of rs) { agregat[id].positif.push(...r.positif); agregat[id].negatif.push(...r.negatif); agregat[id].tidakDinilai += r.tidakDinilai; }
  }
  const auc = cvIds.map((id) => ({ pelamarId: id, positif: agregat[id].positif.length, negatif: agregat[id].negatif.length, tidakDinilai: agregat[id].tidakDinilai, auc: hitungAuc(agregat[id].positif, agregat[id].negatif) }));
  return { versi, konfig, sampel: UKURAN_SAMPEL, awal, pasangan: gabung, auc };
}

// Satu sel: nilai dasar, dan bila ada percobaan, panah ke nilai percobaan (hijau = lebih baik).
// mutlak = nilai ditampilkan lengkap dengan tanda (+/-), tetapi "lebih baik" berarti lebih dekat ke nol.
function Sel({ a, b, d = 1, persen = false, lebihBaik = 'kecil', mutlak = false }) {
  const tampil = (x) => {
    if (x === null || x === undefined) return '–';
    const teks = fmt(x, d);
    return `${mutlak && x > 0 ? '+' : ''}${teks}${persen ? '%' : ''}`;
  };
  if (b === undefined) return <span className="tabular-nums">{tampil(a)}</span>;
  const nilai = (x) => (x === null || x === undefined ? null : (mutlak ? Math.abs(x) : x));
  const x = nilai(a); const y = nilai(b);
  let warna = 'text-slate-500';
  if (x !== null && y !== null && Math.abs(y - x) > 0.0001) {
    const membaik = lebihBaik === 'kecil' ? y < x : y > x;
    warna = membaik ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold';
  }
  return <span className="tabular-nums">{tampil(a)} <span className="text-slate-300">→</span> <span className={warna}>{tampil(b)}</span></span>;
}

export default function SandboxAlatUkur({ emailPer = {}, baris = [] }) {
  const [teks, setTeks] = useState(CONTOH);
  const [jalan, setJalan] = useState(null); // 'dasar' | 'coba' | null
  const [galat, setGalat] = useState('');
  const [dasar, setDasar] = useState(null);
  const [coba, setCoba] = useState(null);
  const [kemajuan, setKemajuan] = useState('');

  const jalankan = async (jenis) => {
    setGalat('');
    let konfig = null;
    if (jenis === 'coba') {
      try { konfig = JSON.parse(teks); } catch { setGalat('JSON konfigurasi tidak valid. Periksa tanda kurung dan koma.'); return; }
      if (!konfig || typeof konfig !== 'object' || Array.isArray(konfig)) { setGalat('Konfigurasi harus berupa objek JSON, misalnya {"keahlian": {"bidangSamaMinimal": 55}}.'); return; }
    }
    if (!baris.some((r) => r.ai_score != null)) { setGalat('Belum ada pasangan dengan skor AI untuk dibandingkan.'); return; }
    setJalan(jenis);
    setKemajuan('Menyiapkan…');
    try {
      const data = await evaluasiPenuh({ konfig, baris, awalTetap: jenis === 'coba' ? dasar?.awal : null, onProgress: setKemajuan });
      const r = ringkas(data);
      if (jenis === 'dasar') { setDasar(r); setCoba(null); } else setCoba(r);
    } catch (e) {
      setGalat(e.message || 'Evaluasi gagal.');
    } finally {
      setJalan(null);
      setKemajuan('');
    }
  };

  const idCv = dasar ? Object.keys(dasar.per) : [];
  const namaCv = (id) => emailPer[id] || id.slice(0, 6);

  return (
    <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-col gap-4">
      <div>
        <h3 className="text-base font-extrabold text-slate-900">Alat ukur (uji tanpa menyimpan)</h3>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed max-w-3xl">
          Menghitung ulang di server tanpa menimpa skor tersimpan. <b>Dasar</b> memakai aturan yang terpasang. <b>Coba</b> memakai aturan yang sama dengan sebagian angka diganti (JSON di bawah, kunci mengikuti <code>konfigurasi.ts</code>), jadi beberapa nilai bisa dicoba tanpa deploy ulang.
          Metrik terhadap AI dihitung <b>per CV</b>. AUC judul tidak memakai skor AI: seberapa sering lowongan yang judulnya sejalan dengan jabatan di CV mendapat skor lebih tinggi daripada yang tidak (sampel 200 lowongan, labelnya lemah, dipakai untuk membandingkan versi).
        </p>
      </div>

      <div className="grid md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
        <textarea
          value={teks}
          onChange={(e) => setTeks(e.target.value)}
          spellCheck={false}
          rows={5}
          aria-label="Konfigurasi percobaan (JSON)"
          className="w-full font-mono text-xs bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
        />
        <div className="flex md:flex-col gap-2">
          {kemajuan && <span className="text-xs text-slate-500 self-center whitespace-nowrap">{kemajuan}</span>}
          <button type="button" onClick={() => jalankan('dasar')} disabled={!!jalan} className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap">
            {jalan === 'dasar' ? 'Menghitung…' : 'Jalankan dasar'}
          </button>
          <button type="button" onClick={() => jalankan('coba')} disabled={!!jalan || !dasar} title={dasar ? '' : 'Jalankan dasar dulu'} className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap">
            {jalan === 'coba' ? 'Menghitung…' : 'Jalankan coba'}
          </button>
        </div>
      </div>

      {galat && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">{galat}</div>}

      {dasar && (
        <>
          <p className="text-xs text-slate-500">
            Dasar: <b className="text-slate-700">{dasar.versi}</b>, {dasar.semua.n} pasangan dibandingkan dengan AI, sampel {dasar.sampel} lowongan untuk AUC.
            {coba && <> Coba: sampel lowongan diambil acak ulang, jadi AUC bisa bergeser sedikit tanpa perubahan aturan.</>}
          </p>
          <div className="rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <th className="px-4 py-3 font-bold">CV</th>
                  <th className="px-3 py-3 font-bold">Pasangan</th>
                  <th className="px-3 py-3 font-bold">Selisih rata-rata</th>
                  <th className="px-3 py-3 font-bold">Kecenderungan</th>
                  <th className="px-3 py-3 font-bold">Label sama</th>
                  <th className="px-3 py-3 font-bold">Korelasi</th>
                  <th className="px-3 py-3 font-bold">Selisih ≥ 20</th>
                  <th className="px-3 py-3 font-bold">AUC judul</th>
                </tr>
              </thead>
              <tbody>
                {[{ id: '__semua', nama: 'Semua pasangan', a: dasar.semua, b: coba?.semua, auc: dasar.aucMakro, aucB: coba?.aucMakro, tebal: true }, { id: '__makro', nama: 'Rata-rata antar-CV (tiap CV bobot sama)', a: { n: null, mae: dasar.maeMakro }, b: coba ? { mae: coba.maeMakro } : undefined, makro: true }, ...idCv.map((id) => ({ id, nama: namaCv(id), a: dasar.per[id], b: coba?.per[id], auc: dasar.aucPer[id]?.auc, aucB: coba?.aucPer[id]?.auc }))].map((r) => (
                  <tr key={r.id} className={`border-b border-slate-100 last:border-0 ${r.tebal ? 'bg-slate-50 font-semibold' : ''}`}>
                    <td className="px-4 py-2.5">{r.nama}{!r.tebal && !r.makro && dasar.aucPer[r.id] && <span className="block text-[11px] text-slate-400 font-normal">{dasar.aucPer[r.id].positif} sejalan, {dasar.aucPer[r.id].negatif} tidak</span>}</td>
                    <td className="px-3 py-2.5 tabular-nums">{r.a.n ?? '–'}</td>
                    <td className="px-3 py-2.5"><Sel a={r.a.mae} b={r.b?.mae} /></td>
                    <td className="px-3 py-2.5">{r.makro ? '–' : <Sel a={r.a.bias} b={r.b?.bias} mutlak lebihBaik="kecil" />}</td>
                    <td className="px-3 py-2.5">{r.makro ? '–' : <Sel a={r.a.labelSama} b={r.b?.labelSama} d={0} persen lebihBaik="besar" />}</td>
                    <td className="px-3 py-2.5">{r.makro ? '–' : <Sel a={r.a.korelasi} b={r.b?.korelasi} d={2} lebihBaik="besar" />}</td>
                    <td className="px-3 py-2.5">{r.makro ? '–' : <Sel a={r.a.sel20} b={r.b?.sel20} d={0} lebihBaik="kecil" />}</td>
                    <td className="px-3 py-2.5">{r.makro ? <Sel a={dasar.aucMakro} b={coba?.aucMakro} d={2} lebihBaik="besar" /> : <Sel a={r.auc} b={r.aucB} d={2} lebihBaik="besar" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {ASPEK.map((a) => (
              <div key={a.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-bold tracking-wider uppercase text-slate-400">{a.label}</p>
                <p className="mt-0.5 text-sm"><span className="text-slate-500">selisih </span><b><Sel a={dasar.aspek[a.id].mae} b={coba?.aspek[a.id].mae} /></b></p>
                <p className="text-xs text-slate-500">kecenderungan <Sel a={dasar.aspek[a.id].bias} b={coba?.aspek[a.id].bias} mutlak /></p>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Cara membaca: perubahan yang benar-benar membaik akan memperkecil selisih di <b>beberapa CV sekaligus</b>, bukan hanya di CV dengan pasangan terbanyak. Perhatikan baris "Rata-rata antar-CV" dan AUC judul yang tidak memakai skor AI. Kalau selisih turun di satu CV tetapi naik di yang lain, itu tanda angkanya terlalu disesuaikan ke satu CV.
          </p>
        </>
      )}
    </div>
  );
}
