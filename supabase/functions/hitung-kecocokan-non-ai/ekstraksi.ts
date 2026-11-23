// Ekstraksi persyaratan dari teks lowongan dengan regex dan kamus. Fungsi murni.
// Lowongan Luna sudah punya kriteria, pendidikan, dan pengalaman terstruktur; lowongan eksternal berupa teks bebas
// yang dipecah per bagian (kualifikasi, tugas) lalu diambil pola-polanya.

import { KONFIG } from './konfigurasi.ts'
import { normal, adaFrasa, SKILL, SKILL_UMUM, POLA_SERTIFIKASI, BAHASA, POLA_JURUSAN_BEBAS } from './kamus.ts'

export type KriteriaLowongan = { kategori?: string; tag?: string; teks?: string }
export type Lowongan = {
  judul: string
  lokasi: string | null
  pendidikan: string | null      // syarat pendidikan terstruktur (lowongan Luna), bila ada
  pengalaman: string | null      // syarat pengalaman terstruktur (lowongan Luna), bila ada
  teks: string                   // seluruh teks lowongan; baris baru dipertahankan supaya bagian-bagiannya bisa dipecah
  kriteria: KriteriaLowongan[]   // kriteria terstruktur (lowongan Luna), bila ada
}

export type Syarat = { nama: string; alias: string[]; bobot: number; frasaBebas: boolean }
export type Persyaratan = {
  skill: Syarat[]
  tahunPengalaman: number | null // 0 = fresh graduate atau magang diterima; null = tidak disebut
  jenjang: number[]              // peringkat jenjang yang disebut
  jurusan: string[]              // frasa jurusan (sudah dinormalisasi)
  jurusanBebas: boolean
  sertifikasi: string[]
  bahasa: string[]               // kunci dari BAHASA
}

// ── Pemecahan bagian ──────────────────────────────────────────────────────

const KATA_KUALIFIKASI = 'kualifikasi|persyaratan|syarat|requirements?|qualifications?|minimum qualifications?|yang kami cari|kriteria|what we(?:\'|’)?re looking for|who you are|your profile|kemampuan yang dibutuhkan|skills? (?:&|and|dan) experience'
const KATA_TUGAS = 'tanggung jawab|tugas|job desc(?:ription)?|deskripsi (?:pekerjaan|tugas)|responsibilit(?:y|ies)|key responsibilities|what you(?:\'|’)?ll do|what you will do|your role|the role|about the role|scope of work|uraian pekerjaan'
const KATA_LAIN = 'benefits?|kami menawarkan|we offer|what we offer|tentang kami|about (?:us|the company)|tentang perusahaan|informasi tambahan|cara melamar|how to apply|lokasi penempatan|jam kerja|gaji|salary'

const awalan = '^\\s*[-•*\\d.)\\s]*'
const bentukJudul = (kata: string) => new RegExp(`${awalan}(?:${kata})\\b[^\\n:]{0,50}?\\s*(?::\\s*(.*))?$`, 'i')
const RE_KUALIFIKASI = bentukJudul(KATA_KUALIFIKASI)
const RE_TUGAS = bentukJudul(KATA_TUGAS)
const RE_LAIN = bentukJudul(KATA_LAIN)

export function pecahBagian(teks: string) {
  const bagian = { kualifikasi: [] as string[], tugas: [] as string[], umum: [] as string[] }
  let sedang: 'kualifikasi' | 'tugas' | 'umum' | 'lain' = 'umum'
  for (const baris of teks.split('\n')) {
    const pendek = baris.trim().length <= 90
    let cocok: RegExpMatchArray | null
    if (pendek && (cocok = baris.match(RE_KUALIFIKASI))) { sedang = 'kualifikasi'; if (cocok[1]) bagian.kualifikasi.push(cocok[1]); continue }
    if (pendek && (cocok = baris.match(RE_TUGAS))) { sedang = 'tugas'; if (cocok[1]) bagian.tugas.push(cocok[1]); continue }
    if (pendek && (cocok = baris.match(RE_LAIN))) { sedang = 'lain'; continue }
    if (sedang !== 'lain') bagian[sedang].push(baris)
  }
  return { kualifikasi: bagian.kualifikasi.join('\n'), tugas: bagian.tugas.join('\n'), umum: bagian.umum.join('\n') }
}

// ── Peringkat jenjang pendidikan ──────────────────────────────────────────

// SD 1, SMP 2, SMA/SMK 3, D1-D3 4, D4/S1 5, S2 6, S3 7.
export function peringkatJenjang(s: unknown): number[] {
  const t = normal(s)
  const out: number[] = []
  if (/\bs3\b|doktor|doctor|phd/.test(t)) out.push(7)
  if (/\bs2\b|magister|master/.test(t)) out.push(6)
  if (/\bs1\b|\bd4\b|sarjana|bachelor|strata 1/.test(t)) out.push(5)
  if (/\bd3\b|\bd2\b|\bd1\b|diploma/.test(t)) out.push(4)
  if (/\bsma\b|\bsmk\b|\bslta\b|\bma\b|high school|sederajat|\bsmu\b/.test(t)) out.push(3)
  if (/\bsmp\b|\bsltp\b/.test(t)) out.push(2)
  if (/\bsd\b/.test(t)) out.push(1)
  return out
}

// ── Pengambilan pola ──────────────────────────────────────────────────────

function ambilSkill(teksNormal: string): Syarat[] {
  const hasil: Syarat[] = []
  for (const s of SKILL) {
    if (s.alias.some((a) => adaFrasa(teksNormal, a))) hasil.push({ nama: s.nama, alias: s.alias, bobot: 1, frasaBebas: false })
  }
  return hasil
}

// Kriteria lowongan Luna sering berupa label abstrak ("Manajemen State", "Integrasi API"). Label dan isi (teks) kriteria
// dibaca bersama untuk mencari istilah baku di kamus. Label yang tidak punya istilah baku ditandai frasaBebas:
// dicocokkan seadanya, dan bila tidak cocok tidak dihitung sebagai "tidak ada" (lihat nilaiKeahlian).
const tanpaTag = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, ' ')

function skillDariKriteria(kriteria: KriteriaLowongan[]): Syarat[] {
  const hasil: Syarat[] = []
  for (const k of kriteria) {
    const tag = normal(k?.tag)
    if (!tag || SKILL_UMUM.has(tag)) continue
    const bobot = !k.kategori || k.kategori === 'Wajib' ? KONFIG.keahlian.bobotWajib : 1
    const kanonik = ambilSkill(normal(`${k?.tag || ''} ${tanpaTag(k?.teks)}`))
    if (kanonik.length) kanonik.forEach((s) => hasil.push({ ...s, bobot }))
    else hasil.push({ nama: tag, alias: [tag], bobot, frasaBebas: true })
  }
  return hasil
}

const KONTEKS_PERUSAHAAN = /perusahaan|company|kami|berdiri|didirikan|sejak|established|founded|group|grup/i

function cariTahun(teksCari: string, boleh: (konteks: string) => boolean): number | null {
  const re = /(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*\+?\s*(?:tahun|thn|th|years?|yrs?)\b/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(teksCari))) {
    const konteks = teksCari.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50)
    if (/pengalaman|experience|berpengalaman|\bexp\b/i.test(konteks) && boleh(konteks)) return Number(m[1])
  }
  return null
}

function ambilJurusan(teksPendidikan: string): string[] {
  const hasil: string[] = []
  const bersihkan = (frasa: string) => {
    const n = normal(frasa)
    const berarti = n.split(' ').filter((t) => t.length >= 3 && !/^(terkait|relevan|relevant|related|sejenis|yang|dari|bidang|lainnya|other|etc|dsb|semua|segala|jurusan|apa|pun|apapun|disiplin|ilmu|keilmuan|studi|program|field|fields|equivalent|sederajat|setara)$/.test(t))
    return berarti.join(' ')
  }
  const re = /(?:jurusan|bidang|program studi|prodi|major in|major|degree in|bachelor(?:'s|’s)? (?:degree )?in|studi)\s*[:\-]?\s*([^.;\n(]{3,90})/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(teksPendidikan))) {
    for (const frasa of m[1].split(/[,/]| atau | or | dan | and /i)) {
      const n = bersihkan(frasa)
      if (n) hasil.push(n)
    }
  }
  // Bentuk singkat: "S1 Akuntansi", "D3/S1 Teknik Informatika", "Sarjana Hukum".
  const reJenjang = /\b(?:s1|s2|d3|d4|d1|d2|diploma|sarjana)(?:\s*[-/]\s*(?:s1|s2|d3|d4|diploma|sarjana))*\s+(?:di\s+)?([a-z][a-z ]{2,40}?)(?=[,.;\n(]|\s+(?:dengan|atau|minimal|pengalaman|ipk|dari|yang|di|serta|dan|semua|segala)\b|$)/gi
  let j: RegExpExecArray | null
  while ((j = reJenjang.exec(teksPendidikan))) {
    for (const frasa of j[1].split(/ atau | or | dan | and /i)) {
      const n = bersihkan(frasa)
      if (n) hasil.push(n)
    }
  }
  return [...new Set(hasil)]
}

export function ekstrakPersyaratan(l: Lowongan): Persyaratan {
  const b = pecahBagian(l.teks)
  const adaKualifikasi = b.kualifikasi.trim().length > 0
  const teksSyarat = adaKualifikasi ? b.kualifikasi : l.teks // tanpa judul bagian, seluruh teks dipakai
  const norSyarat = normal(teksSyarat)

  // Skill: dari kriteria terstruktur (Luna), lalu dari kamus di bagian kualifikasi dan tugas.
  const skill = new Map<string, Syarat>()
  const tambah = (s: Syarat) => {
    const ada = skill.get(s.nama)
    if (!ada || s.bobot > ada.bobot) skill.set(s.nama, s)
  }
  skillDariKriteria(l.kriteria).forEach(tambah)
  ambilSkill(norSyarat).forEach((s) => tambah({ ...s, bobot: adaKualifikasi ? KONFIG.keahlian.bobotKualifikasi : 1 }))
  if (adaKualifikasi) ambilSkill(normal(`${b.tugas}\n${b.umum}`)).forEach(tambah)
  const daftarSkill = [...skill.values()].sort((a, b2) => b2.bobot - a.bobot).slice(0, KONFIG.keahlian.maksSyarat)

  // Pengalaman (tahun).
  let tahun: number | null = null
  if (l.pengalaman != null && /\d/.test(l.pengalaman)) tahun = Number((l.pengalaman.match(/\d+(?:[.,]\d+)?/) || ['0'])[0].replace(',', '.'))
  if (tahun === null) tahun = cariTahun(teksSyarat, adaKualifikasi ? () => true : (k) => !KONTEKS_PERUSAHAAN.test(k))
  if (tahun === null && /fresh\s*grad|lulusan baru|tanpa pengalaman|no experience|entry[\s-]?level|fresh from|siap dilatih|will be trained/i.test(l.teks)) tahun = 0
  if (tahun === null && /\b(intern|internship|magang|trainee)\b/i.test(l.judul)) tahun = 0

  // Pendidikan: jenjang (dari kolom terstruktur, atau dari kalimat pendidikan di teks) dan jurusan.
  let jenjang = peringkatJenjang(l.pendidikan)
  const barisPendidikan = teksSyarat.split(/\n|(?<=[.;])\s+/).filter((x) => /pendidikan|lulusan|graduate|degree|education|diploma|sarjana|minimal\s+(?:s1|s2|d3|d4|sma|smk)|\b(?:s1|s2|d3|d4|sma|smk)\b/i.test(x))
  if (!jenjang.length) jenjang = [...new Set(barisPendidikan.flatMap((x) => peringkatJenjang(x)))]
  const jurusan = ambilJurusan(`${l.pendidikan || ''}\n${barisPendidikan.join('\n')}`)
  const jurusanBebas = POLA_JURUSAN_BEBAS.test(l.teks)

  // Kualifikasi lain: sertifikasi, lisensi, dan bahasa selain Inggris (hanya di bagian kualifikasi bila ada).
  const sertifikasi = POLA_SERTIFIKASI.filter((p) => adaFrasa(norSyarat, p))
    .filter((p, _i, semua) => !semua.some((q) => q !== p && q.includes(p))) // "brevet a" lebih spesifik dari "brevet"
  const bahasa = Object.entries(BAHASA).filter(([, alias]) => alias.some((a) => adaFrasa(norSyarat, normal(a)))).map(([k]) => k)

  return { skill: daftarSkill, tahunPengalaman: tahun, jenjang, jurusan, jurusanBebas, sertifikasi, bahasa }
}
