import React, { useEffect, useState } from 'react';
import { supabaseProd } from '../../config/supabaseProduction.js';
import { utcKan } from './waktu.js';

// Rincian lowongan milik satu recruiter beserta pelamarnya, untuk panel Detail di Recruiter Analytics.
// Biodata pelamar (tabel luna_candidates) tidak bisa dibaca dengan akses halaman ini, jadi pelamar
// ditampilkan tanpa identitas: waktu melamar, skor AI, dan tahapnya.

const tanggal = (v) => (v
  ? new Date(v).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })
  : '—');
const rapikan = (v) => (v ? String(v).replace(/_/g, ' ') : '—');
const rupiah = (v) => `Rp${Number(v).toLocaleString('id-ID')}`;

function teksGaji(job) {
  const { upah_minimum: min, upah_maksimum: maks } = job;
  if (min && maks) return `${rupiah(min)} - ${rupiah(maks)}`;
  if (min || maks) return rupiah(min || maks);
  return 'gaji tidak dicantumkan';
}

// Petunjuk awal kenapa belum ada pelamar. Hanya berdasarkan status tayang dan jumlah halaman dilihat.
function petunjuk(job, jumlah) {
  if (jumlah > 0) return null;
  if (!job.is_published) return 'Belum diterbitkan, jadi belum bisa dilamar dari halaman publik.';
  if (job.status !== 'aktif') return `Status lowongan "${rapikan(job.status)}", bukan aktif.`;
  if (!job.page_views) return 'Halamannya belum tercatat pernah dilihat: kemungkinan link lowongan belum sampai ke pencari kerja.';
  return 'Halamannya sudah dilihat tetapi belum ada pelamar. Angka dilihat belum tentu dari pencari kerja.';
}

export default function RincianLowongan({ userId }) {
  const [hasil, setHasil] = useState({ userId: null, jobs: [], error: null });
  const [terbuka, setTerbuka] = useState(null);

  useEffect(() => {
    let batal = false;
    setTerbuka(null);

    (async () => {
      try {
        const { data: jobs, error: jobErr } = await supabaseProd
          .from('lowongan')
          .select('id, nama_jabatan, status, is_published, is_archived, lokasi, is_remote, ikatan_kerja, upah_minimum, upah_maksimum, page_views, created_at')
          .eq('user_id', userId)
          .is('source_host', null) // hanya lowongan buatan Luna, bukan impor job portal
          .order('created_at', { ascending: false })
          .limit(1000);
        if (jobErr) throw jobErr;

        const asli = (jobs || []).filter((j) => !(j.nama_jabatan || '').toLowerCase().startsWith('contoh -'));
        const lamaran = [];
        // ID dikirim per 100 supaya alamat permintaan tidak terlalu panjang; hasilnya dibaca per 1.000 baris.
        for (let i = 0; i < asli.length; i += 100) {
          const ids = asli.slice(i, i + 100).map((j) => j.id);
          for (let awal = 0; ; awal += 1000) {
            const { data, error } = await supabaseProd
              .from('luna_candidates_lowongan')
              .select('id, candidate_id, lowongan_id, pipeline_stage, status, ai_scoring, created_at')
              .in('lowongan_id', ids)
              .order('id')
              .range(awal, awal + 999);
            if (error) throw error;
            lamaran.push(...utcKan(data, 'created_at'));
            if (data.length < 1000) break;
          }
        }

        const perJob = utcKan(asli, 'created_at').map((j) => ({
          ...j,
          pelamar: lamaran
            .filter((l) => String(l.lowongan_id) === String(j.id))
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
        }));
        // Lowongan terbit dulu, lalu yang pelamarnya terbanyak.
        perJob.sort((a, b) => (a.is_archived - b.is_archived) || (b.is_published - a.is_published) || (b.pelamar.length - a.pelamar.length));
        if (!batal) setHasil({ userId, jobs: perJob, error: null });
      } catch (err) {
        console.error('Gagal memuat rincian lowongan:', err);
        if (!batal) setHasil({ userId, jobs: [], error: err.message || 'Gagal memuat' });
      }
    })();

    return () => { batal = true; };
  }, [userId]);

  const memuat = hasil.userId !== userId;
  const kotak = { padding: '20px', textAlign: 'center', color: '#64748b', fontSize: '12px', background: '#f8fafc', borderRadius: '8px' };

  return (
    <div>
      <h3 style={{ fontSize: '13px', textTransform: 'uppercase', color: '#6366f1', margin: '0 0 4px' }}>
        5. Lowongan & Pelamarnya{!memuat && !hasil.error ? ` (${hasil.jobs.length} lowongan)` : ''}
      </h3>
      <p style={{ fontSize: '11px', color: '#94a3b8', margin: '0 0 10px' }}>
        Nama dan kontak pelamar tidak bisa dibaca dengan akses halaman ini. Hanya lowongan buatan Luna; lowongan "Contoh - …" dan impor job portal tidak ditampilkan.
      </p>

      {memuat ? (
        <div style={kotak}>Memuat lowongan...</div>
      ) : hasil.error ? (
        <div style={{ ...kotak, color: '#b91c1c' }}>Rincian lowongan gagal dimuat: {hasil.error}</div>
      ) : hasil.jobs.length === 0 ? (
        <div style={kotak}>Recruiter ini belum punya lowongan sendiri.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {hasil.jobs.map((job) => {
            const jumlah = job.pelamar.length;
            const catatan = petunjuk(job, jumlah);
            const buka = terbuka === job.id;
            return (
              <div key={job.id} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>{job.nama_jabatan || 'Tanpa judul'}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      {job.is_archived ? 'Diarsipkan' : job.is_published ? 'Terbit' : 'Belum terbit'} · {rapikan(job.status)} · dibuat {tanggal(job.created_at)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      {[job.lokasi, job.is_remote ? 'remote' : null, rapikan(job.ikatan_kerja), teksGaji(job)].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: jumlah > 0 ? '#0284c7' : '#94a3b8' }}>{jumlah} pelamar</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      {job.page_views || 0} kali dilihat
                    </div>
                  </div>
                </div>

                {catatan && (
                  <div style={{ marginTop: '8px', fontSize: '11px', color: '#92400e', background: '#fffbeb', borderRadius: '6px', padding: '6px 8px' }}>
                    {catatan}
                  </div>
                )}

                {jumlah > 0 && (
                  <button
                    type="button"
                    onClick={() => setTerbuka(buka ? null : job.id)}
                    style={{ marginTop: '8px', border: 'none', background: 'none', padding: 0, fontSize: '11px', fontWeight: 600, color: '#6366f1', cursor: 'pointer' }}
                  >
                    {buka ? 'Sembunyikan pelamar' : 'Lihat pelamar'}
                  </button>
                )}

                {buka && (
                  <div style={{ marginTop: '6px', maxHeight: '240px', overflowY: 'auto' }}>
                    <table className="luna-candidate-mini-table" style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th>Pelamar</th>
                          <th>Tanggal Melamar</th>
                          <th>Tahap</th>
                          <th style={{ textAlign: 'center' }}>Skor AI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {job.pelamar.map((p, i) => (
                          <tr key={p.id}>
                            <td>Pelamar {jumlah - i}</td>
                            <td>{tanggal(p.created_at)}</td>
                            <td style={{ textTransform: 'capitalize' }}>{rapikan(p.pipeline_stage)}</td>
                            <td style={{ textAlign: 'center' }}>{p.ai_scoring ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
