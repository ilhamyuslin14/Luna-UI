import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { nilai, VERSI_ATURAN, type Lowongan } from './aturan.ts'
import { dengan } from './konfigurasi.ts'
import { sejalanDenganCv } from './evaluasi.ts'

// Kecocokan CV pelamar dengan satu lowongan TANPA AI. Pasangan dari hitung-kecocokan (AI), dengan kontrak yang sama:
// masukan { jobKey, force }, keluaran { cached, result } atau { error, code, message }.
// Bedanya: tidak ada panggilan AI, tidak memakai kuota harian, hasil disimpan di public.pelamar_kecocokan_non_ai,
// dan tidak ada alasan tertulis (pros/cons selalu kosong). Aturan penilaian ada di aturan.ts.
//
// Identitas pelamar SELALU dari JWT, tidak pernah dari body (kecuali batch admin untuk panel Perbandingan).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...corsHeaders } })
}

class KecocokanError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

// Teks lowongan tanpa HTML. Baris baru dipertahankan karena bagian "Kualifikasi" dan "Tugas" dipecah per baris.
function stripHtml(html: string | null | undefined) {
  if (!html) return ''
  return html
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6]|\/ul|\/ol|\/tr)\s*\/?>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '\n- ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Pembangun Lowongan dari baris database (dipakai satu per satu dan dalam jumlah banyak untuk evaluasi).
function buatLowonganLuna(data: any): Lowongan {
  const kriteria = Array.isArray(data.kriteria) ? data.kriteria : []
  const teks = [
    data.jabatan,
    data.pendidikan && `Pendidikan minimal: ${data.pendidikan}`,
    data.pengalaman && `Pengalaman minimal: ${data.pengalaman} tahun`,
    stripHtml(data.deskripsi),
    ...kriteria.map((k: any) => [k?.tag, stripHtml(k?.teks)].filter(Boolean).join(' ')),
  ].filter(Boolean).join('\n')
  return {
    judul: data.jabatan || '',
    lokasi: data.lokasi || null,
    pendidikan: data.pendidikan || null,
    pengalaman: data.pengalaman != null ? String(data.pengalaman) : null,
    teks: teks.slice(0, 8000),
    kriteria,
  }
}

function buatLowonganEksternal(data: any): Lowongan {
  return {
    judul: data.title || '',
    lokasi: data.location || null,
    pendidikan: null,
    pengalaman: null,
    teks: [data.title, data.category, stripHtml(data.description)].filter(Boolean).join('\n').slice(0, 8000),
    kriteria: [],
  }
}

// Sama dengan jalur AI: Luna dari public.seleksi, sumber lain dari public.lowongan_eksternal.
async function muatLowongan(jobKey: string): Promise<Lowongan> {
  const sep = jobKey.indexOf(':')
  if (sep < 1) throw new KecocokanError('lowongan-tidak-ada', 'Lowongan tidak ditemukan atau sudah tidak aktif.')
  const source = jobKey.slice(0, sep)
  const id = jobKey.slice(sep + 1)

  if (source === 'luna') {
    const { data, error } = await supabase
      .from('seleksi')
      .select('jabatan, lokasi, pendidikan, pengalaman, deskripsi, kriteria, status, arsip')
      .eq('id', id)
      .maybeSingle()
    if (error || !data || data.status !== 'Aktif' || data.arsip) throw new KecocokanError('lowongan-tidak-ada', 'Lowongan tidak ditemukan atau sudah tidak aktif.')
    return buatLowonganLuna(data)
  }

  const { data, error } = await supabase
    .from('lowongan_eksternal')
    .select('title, location, category, description, status')
    .eq('id', id)
    .eq('source', source)
    .maybeSingle()
  if (error || !data || data.status !== 'aktif') throw new KecocokanError('lowongan-tidak-ada', 'Lowongan tidak ditemukan atau sudah tidak aktif.')
  return buatLowonganEksternal(data)
}

// Banyak lowongan sekaligus untuk evaluasi (tanpa memeriksa status aktif). Kunci yang tidak ditemukan dilewati.
async function muatLowonganBanyak(keys: string[]) {
  const hasil = new Map<string, Lowongan>()
  const luna: string[] = []
  const eksternal = new Map<string, string[]>()
  for (const k of keys) {
    const i = k.indexOf(':')
    if (i < 1) continue
    const src = k.slice(0, i)
    const id = k.slice(i + 1)
    if (src === 'luna') luna.push(id)
    else eksternal.set(src, [...(eksternal.get(src) || []), id])
  }
  for (let i = 0; i < luna.length; i += 50) {
    const { data } = await supabase.from('seleksi').select('id, jabatan, lokasi, pendidikan, pengalaman, deskripsi, kriteria').in('id', luna.slice(i, i + 50))
    for (const d of data || []) hasil.set('luna:' + d.id, buatLowonganLuna(d))
  }
  for (const [src, ids] of eksternal) {
    for (let i = 0; i < ids.length; i += 50) {
      const { data } = await supabase.from('lowongan_eksternal').select('id, title, location, category, description').eq('source', src).in('id', ids.slice(i, i + 50))
      for (const d of data || []) hasil.set(src + ':' + d.id, buatLowonganEksternal(d))
    }
  }
  return hasil
}

// Hanya data profesional, seperti jalur AI (tanpa nama, kontak, gender, tanggal lahir).
function resumeUntukNilai(r: any) {
  return {
    jabatan_saat_ini: r.jabatan_saat_ini,
    pengalaman_tahun: r.pengalaman_tahun,
    domisili: r.domisili,
    skills: r.skills,
    pengalaman_kerja: r.pengalaman_kerja,
    pendidikan: r.pendidikan,
    sertifikasi: r.sertifikasi,
  }
}

function formatHasil(row: any) {
  return {
    score: row.score,
    label: row.label,
    pros: [],
    cons: [],
    aspek: row.aspek || {},
    createdAt: row.updated_at || row.created_at,
    mesin: 'non_ai',
  }
}

// Menghitung (atau mengambil dari simpanan) satu pasangan pelamar-lowongan. Melempar KecocokanError bila tidak bisa.
async function proses(pelamarId: string, jobKey: string, force: boolean) {
  const { data: resume } = await supabase.from('pelamar_resumes').select('*').eq('pelamar_id', pelamarId).maybeSingle()
  if (!resume || resume.parsing_status !== 'completed') {
    throw new KecocokanError('no-cv', 'Unggah CV di profil kamu terlebih dahulu.')
  }

  const lowongan = await muatLowongan(jobKey)
  const dataResume = resumeUntukNilai(resume)
  const inputHash = await sha256([VERSI_ATURAN, resume.file_hash || '', JSON.stringify(dataResume), JSON.stringify(lowongan)].join('|'))

  // Cache: masukan dan versi aturan yang sama persis tidak dihitung ulang.
  const { data: ada } = await supabase.from('pelamar_kecocokan_non_ai').select('*').eq('pelamar_id', pelamarId).eq('job_key', jobKey).maybeSingle()
  if (ada && ada.input_hash === inputHash && !force) {
    return { cached: true, result: formatHasil(ada) }
  }

  const hasil = nilai(dataResume, lowongan)
  if (!hasil) throw new KecocokanError('tidak-bisa-dinilai', 'Lowongan ini belum memuat syarat yang cukup untuk dinilai.')

  const { data: tersimpan, error: simpanErr } = await supabase
    .from('pelamar_kecocokan_non_ai')
    .upsert([{
      pelamar_id: pelamarId,
      job_key: jobKey,
      score: hasil.score,
      label: hasil.label,
      aspek: hasil.aspek,
      resume_hash: resume.file_hash || null,
      input_hash: inputHash,
      metode: VERSI_ATURAN,
      updated_at: new Date().toISOString(),
    }], { onConflict: 'pelamar_id,job_key' })
    .select()
    .single()
  if (simpanErr) throw simpanErr

  return { cached: false, result: formatHasil(tersimpan) }
}

// Mode evaluasi (admin, panel Perbandingan): menghitung ulang TANPA menyimpan apa pun, dengan angka konfigurasi yang bisa
// diganti sementara. Dipecah menjadi potongan kecil yang diatur oleh panel, karena satu permintaan edge function dibatasi
// waktu CPU-nya (satu penilaian makan beberapa milidetik, jadi satu permintaan hanya muat puluhan).
//   'info'     -> jumlah lowongan eksternal aktif (untuk memilih sampel)
//   'pasangan' -> skor tanpa AI untuk sekumpulan pasangan (pelamar, lowongan); AI-nya sudah dipegang panel
//   'auc'      -> skor satu CV terhadap sepotong sampel lowongan, dipisah menurut sejalan atau tidaknya judul (lihat evaluasi.ts)
const MAKS_POTONGAN = 40

const skorAspek = (aspek: any) => Object.fromEntries(Object.entries(aspek || {}).map(([k, v]: [string, any]) => [k, v?.skor ?? null]))

async function evaluasiPasangan(body: any) {
  const patch = body.konfig && typeof body.konfig === 'object' ? body.konfig : null
  const daftar = (Array.isArray(body.pasangan) ? body.pasangan : [])
    .filter((p: any) => typeof p?.pelamarId === 'string' && typeof p?.jobKey === 'string')
    .slice(0, MAKS_POTONGAN)
  const ids = [...new Set(daftar.map((p: any) => p.pelamarId))]
  const { data: cvList } = await supabase.from('pelamar_resumes').select('*').in('pelamar_id', ids).eq('parsing_status', 'completed')
  const cvMap = new Map<string, any>((cvList || []).map((r: any) => [r.pelamar_id, r]))
  const lowMap = await muatLowonganBanyak([...new Set(daftar.map((p: any) => p.jobKey))])

  const hasil: any[] = []
  dengan(patch, () => {
    for (const p of daftar) {
      const cv = cvMap.get(p.pelamarId)
      const low = lowMap.get(p.jobKey)
      if (!cv || !low) continue
      const r = nilai(resumeUntukNilai(cv), low)
      hasil.push({ pelamarId: p.pelamarId, jobKey: p.jobKey, non: r ? r.score : null, nonAspek: r ? skorAspek(r.aspek) : null })
    }
  })
  return { versi: VERSI_ATURAN, hasil }
}

async function evaluasiAuc(body: any) {
  const patch = body.konfig && typeof body.konfig === 'object' ? body.konfig : null
  const pelamarId = typeof body.pelamarId === 'string' ? body.pelamarId : ''
  const awal = Math.max(0, Math.floor(Number(body.awal) || 0))
  const jumlah = Math.max(1, Math.min(Math.floor(Number(body.jumlah) || MAKS_POTONGAN), MAKS_POTONGAN))
  const { data: cv } = await supabase.from('pelamar_resumes').select('*').eq('pelamar_id', pelamarId).eq('parsing_status', 'completed').maybeSingle()
  if (!cv) return { versi: VERSI_ATURAN, positif: [], negatif: [], tidakDinilai: 0, diambil: 0 }
  const { data: sampel } = await supabase.from('lowongan_eksternal').select('id, source, title, location, category, description')
    .eq('status', 'aktif').order('id').range(awal, awal + jumlah - 1)
  const lowongan = (sampel || []).map((r: any) => buatLowonganEksternal(r))

  const judulCv = [cv.jabatan_saat_ini, ...(Array.isArray(cv.pengalaman_kerja) ? cv.pengalaman_kerja.map((x: any) => x?.jabatan) : [])].filter(Boolean) as string[]
  const positif: number[] = []
  const negatif: number[] = []
  let tidakDinilai = 0
  dengan(patch, () => {
    for (const low of lowongan) {
      const r = nilai(resumeUntukNilai(cv), low)
      if (!r) { tidakDinilai++; continue }
      ;(sejalanDenganCv(low.judul, judulCv) ? positif : negatif).push(r.score)
    }
  })
  return { versi: VERSI_ATURAN, positif, negatif, tidakDinilai, diambil: lowongan.length }
}

async function evaluasiInfo() {
  const { count } = await supabase.from('lowongan_eksternal').select('id', { count: 'exact', head: true }).eq('status', 'aktif')
  return { versi: VERSI_ATURAN, jumlah: count || 0 }
}

const MAKS_PASANGAN = 60 // per permintaan batch
const SERENTAK = 10

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token)
    if (authErr || !user) return jsonResponse({ error: true, code: 'sesi', message: 'Sesi tidak valid. Silakan masuk ulang.' }, 401)

    const body = await req.json()
    const force = body.force === true

    // Mode evaluasi dan batch untuk panel Perbandingan di Sandbox: hanya admin Luna.
    if (typeof body.evaluasi === 'string') {
      const { data: admin } = await supabase.from('luna_admins').select('user_id').eq('user_id', user.id).maybeSingle()
      if (!admin) return jsonResponse({ error: true, code: 'izin', message: 'Hanya admin Luna yang boleh menjalankan evaluasi.' }, 403)
      if (body.evaluasi === 'pasangan') return jsonResponse(await evaluasiPasangan(body))
      if (body.evaluasi === 'auc') return jsonResponse(await evaluasiAuc(body))
      if (body.evaluasi === 'info') return jsonResponse(await evaluasiInfo())
      return jsonResponse({ error: true, code: 'data', message: 'Jenis evaluasi tidak dikenal.' })
    }

    // Batch untuk panel Perbandingan di Sandbox: hanya admin Luna, boleh menghitung untuk pelamar mana pun.
    if (Array.isArray(body.pasangan)) {
      const { data: admin } = await supabase.from('luna_admins').select('user_id').eq('user_id', user.id).maybeSingle()
      if (!admin) return jsonResponse({ error: true, code: 'izin', message: 'Hanya admin Luna yang boleh menghitung untuk pelamar lain.' }, 403)

      const daftar = body.pasangan.slice(0, MAKS_PASANGAN).filter((p: any) => typeof p?.pelamarId === 'string' && typeof p?.jobKey === 'string')
      const ringkasan = { batch: true, total: daftar.length, dihitung: 0, dariSimpanan: 0, tidakBisaDinilai: 0, gagal: 0 }
      for (let i = 0; i < daftar.length; i += SERENTAK) {
        const hasil = await Promise.all(daftar.slice(i, i + SERENTAK).map(async (p: any) => {
          try {
            const r = await proses(p.pelamarId, p.jobKey.trim(), force)
            return r.cached ? 'simpanan' : 'dihitung'
          } catch (err) {
            if (err instanceof KecocokanError && err.code === 'tidak-bisa-dinilai') return 'tidak-bisa'
            console.error('[hitung-kecocokan-non-ai] batch:', p.jobKey, err)
            return 'gagal'
          }
        }))
        for (const h of hasil) {
          if (h === 'dihitung') ringkasan.dihitung++
          else if (h === 'simpanan') ringkasan.dariSimpanan++
          else if (h === 'tidak-bisa') ringkasan.tidakBisaDinilai++
          else ringkasan.gagal++
        }
      }
      return jsonResponse(ringkasan)
    }

    // Satu pasangan untuk pelamar yang sedang login. Identitas SELALU dari JWT, tidak pernah dari body.
    const jobKey = typeof body.jobKey === 'string' ? body.jobKey.trim() : ''
    if (!jobKey) return jsonResponse({ error: true, code: 'data', message: 'Lowongan tidak diketahui.' })
    return jsonResponse(await proses(user.id, jobKey, force))
  } catch (err) {
    if (err instanceof KecocokanError) return jsonResponse({ error: true, code: err.code, message: err.message })
    console.error('[hitung-kecocokan-non-ai] Error:', err)
    return jsonResponse({ error: true, code: 'internal', message: 'Kecocokan belum bisa dihitung sekarang. Coba lagi sebentar lagi.' })
  }
})
