// Aturan penilaian kecocokan TANPA AI, versi 1.7. Fungsi murni: tanpa akses jaringan atau database.
// Strukturnya mengikuti prompt AI (KecocokanCV): pagar bidang, skill umum diabaikan, tiga tingkat bukti,
// pendidikan = jenjang dan jurusan, aspek tanpa syarat = null.
//
//   konfigurasi.ts  semua angka yang bisa disetel
//   kamus.ts        bidang, skill dan tools, skill umum, sertifikasi, bahasa
//   ekstraksi.ts    mengambil persyaratan dari teks lowongan (regex)
//   aturan.ts       (file ini) mencocokkan persyaratan dengan CV lalu menghitung skor
//
// Ubah aturan atau angka, naikkan VERSI_ATURAN, deploy ulang, lalu bandingkan di panel Perbandingan Skor.
// Aspek dan bobot sama dengan jalur AI supaya skor kedua mesin bisa dibandingkan; di sini tidak ada alasan tertulis,
// hanya catatan singkat teknis per aspek untuk membantu menyetel aturan (tidak ditampilkan ke pelamar).

import { KONFIG, BIDANG_DEKAT } from './konfigurasi.ts'
import { normal, adaFrasa, BIDANG, SKILL_UMUM, BAHASA } from './kamus.ts'
import { ekstrakPersyaratan, pecahBagian, peringkatJenjang, type Lowongan, type Syarat } from './ekstraksi.ts'

export type { Lowongan }
export const VERSI_ATURAN = 'aturan-v1.7'

export const BOBOT = KONFIG.bobot
export const ASPEK = Object.keys(BOBOT) as Array<keyof typeof BOBOT>

// Tingkat kecocokan selaras dengan labelFor di frontend (useKecocokanDummy.js).
export function labelFor(score: number) {
  if (score >= 71) return 'Tinggi'
  if (score >= 31) return 'Sedang'
  return 'Rendah'
}

// ── Bidang ────────────────────────────────────────────────────────────────

type Segmen = { teks: string; bobot: number }

// Skor tiap bidang: jumlah kata kunci berbeda yang muncul di tiap segmen, dikali bobot segmen.
function skorBidang(segmen: Segmen[]) {
  const hasil: Record<string, number> = {}
  for (const sg of segmen) {
    const t = normal(sg.teks)
    if (!t) continue
    for (const [nama, kata] of Object.entries(BIDANG)) {
      const jumlah = kata.filter((k) => adaFrasa(t, k)).length
      if (jumlah) hasil[nama] = (hasil[nama] || 0) + jumlah * sg.bobot
    }
  }
  return hasil
}

function pilihBidang(skor: Record<string, number>, minimal: number = KONFIG.bidang.minimalSkor): Set<string> {
  const maks = Math.max(0, ...Object.values(skor))
  if (maks < minimal) return new Set()
  return new Set(Object.entries(skor).filter(([, v]) => v >= maks * KONFIG.bidang.ambangRelatif && v >= minimal).map(([k]) => k))
}

function dekat(a: string, b: string) {
  return a === b || BIDANG_DEKAT.some((g) => g.includes(a) && g.includes(b))
}
function sama(a: Set<string>, b: Set<string>) {
  for (const x of a) for (const y of b) if (dekat(x, y)) return true
  return false
}

// utama = sebidang persis dengan bidang UTAMA CV; sekunder = hanya sebidang dengan bidang sekunder atau bidang berdekatan.
type Gate = 'utama' | 'sekunder' | 'beda' | 'tidak-diketahui'
const irisan = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x))

// ── Data CV ───────────────────────────────────────────────────────────────

const MAGANG = /\b(intern|internship|magang|trainee|kerja praktek|kerja praktik|praktikan|apprentice)\b/i
const JUDUL_UMUM = new Set(['staff', 'staf', 'senior', 'junior', 'assistant', 'asisten', 'officer', 'executive', 'specialist', 'supervisor', 'manager', 'intern', 'magang', 'contract', 'kontrak', 'freelance', 'lead', 'head', 'associate', 'trainee', 'penempatan', 'remote'])

type Peran = { jabatan: string; teks: string; bulan: number | null; magang: boolean; bidang: Set<string> }

function bulanAntara(mulai: unknown, akhir: unknown): number | null {
  const parse = (v: unknown) => {
    const s = String(v ?? '').trim()
    if (!s) return null
    if (/present|sekarang|saat ini|now|current/i.test(s)) return new Date()
    const m = s.match(/(\d{4})(?:-(\d{1,2}))?/)
    return m ? new Date(Number(m[1]), m[2] ? Number(m[2]) - 1 : 0, 1) : null
  }
  const a = parse(mulai)
  const b = parse(akhir) || (a ? new Date() : null)
  if (!a || !b) return null
  return Math.max(0, (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()))
}

function teksPeran(p: any) {
  return `${p?.jabatan || ''} ${p?.perusahaan || ''} ${Array.isArray(p?.deskripsi) ? p.deskripsi.join(' ') : p?.deskripsi || ''}`
}

function olahCv(r: any) {
  const skills: string[] = Array.isArray(r.skills) ? r.skills.filter((v: unknown): v is string => typeof v === 'string') : []
  const sertif: string[] = Array.isArray(r.sertifikasi) ? r.sertifikasi.map((s: any) => `${s?.nama || ''} ${s?.penerbit || ''}`) : []
  const pendidikan: any[] = Array.isArray(r.pendidikan) ? r.pendidikan : []
  const jurusan = pendidikan.map((p) => p?.jurusan).filter(Boolean) as string[]
  const peran: Peran[] = (Array.isArray(r.pengalaman_kerja) ? r.pengalaman_kerja : []).map((p: any) => ({
    jabatan: String(p?.jabatan || ''),
    teks: teksPeran(p),
    bulan: bulanAntara(p?.start, p?.end),
    magang: MAGANG.test(String(p?.jabatan || '')),
    bidang: pilihBidang(skorBidang([{ teks: String(p?.jabatan || ''), bobot: KONFIG.bidang.bobotJudul }, { teks: teksPeran(p), bobot: 1 }])),
  }))

  const bidang = pilihBidang(skorBidang([
    { teks: String(r.jabatan_saat_ini || ''), bobot: KONFIG.bidang.bobotJudul },
    ...peran.map((p) => ({ teks: p.jabatan, bobot: KONFIG.bidang.bobotJudul })),
    ...peran.map((p) => ({ teks: p.teks, bobot: 1 })),
    { teks: skills.join(' | '), bobot: 1 },
    { teks: jurusan.join(' | '), bobot: 2 },
    { teks: sertif.join(' | '), bobot: 1 },
  ]))

  // Bidang utama CV: dari jabatan saat ini (atau peran terbaru bila kosong). Skill, jurusan, dan peran lama hanya membentuk
  // bidang sekunder: AI menilai pelamar menurut profil utamanya, bukan menurut semua yang pernah disentuhnya.
  const judulUtama = String(r.jabatan_saat_ini || '').trim() || (peran[0]?.jabatan || '')
  const bidangUtama = pilihBidang(skorBidang([{ teks: judulUtama, bobot: 1 }]), KONFIG.bidang.minimalSkorJudul)

  return {
    teksDiterapkan: normal(`${r.jabatan_saat_ini || ''} ${peran.map((p) => p.teks).join(' ')}`),
    teksTeori: normal(`${skills.join(' ')} ${sertif.join(' ')} ${jurusan.join(' ')}`),
    teksSertifikasi: normal(sertif.join(' ')),
    teksSkill: normal(skills.join(' ')),
    jenjang: pendidikan.flatMap((p) => peringkatJenjang(p?.jenjang)),
    jurusan,
    peran,
    bidang,
    bidangUtama,
    tahunTotal: Number.parseFloat(String(r.pengalaman_tahun ?? '')) || 0,
  }
}
type Cv = ReturnType<typeof olahCv>

function tentukanGate(low: Set<string>, cv: Cv): Gate {
  if (!low.size || !cv.bidang.size) return 'tidak-diketahui'
  const utama = cv.bidangUtama.size ? cv.bidangUtama : cv.bidang
  if (irisan(low, utama)) return 'utama'
  return sama(low, cv.bidang) ? 'sekunder' : 'beda'
}

// ── Penilaian per aspek ───────────────────────────────────────────────────

type Hasil = { skor: number | null; catatan: string; kosong?: number; rasioTerap?: number; terap?: number }

const tokenBermakna = (s: string) => normal(s).split(' ').filter((t) => t.length >= 3 && !SKILL_UMUM.has(t) && !JUDUL_UMUM.has(t))

function syaratAda(s: Syarat, teks: string, tokenTeks: Set<string>) {
  if (!s.frasaBebas) return s.alias.some((a) => adaFrasa(teks, a))
  if (adaFrasa(teks, s.alias[0])) return true
  const tok = tokenBermakna(s.alias[0])
  return tok.length > 0 && tok.filter((t) => tokenTeks.has(t)).length / tok.length >= 0.6
}

function nilaiKeahlian(cv: Cv, skill: Syarat[], gate: Gate, butuh: number | null): Hasil {
  const k = KONFIG.keahlian
  const tanpaSyarat = (ket: string): Hasil => (gate === 'beda'
    ? { skor: k.tanpaSyaratBedaBidang, catatan: `${ket}; bidang beda` }
    : { skor: null, catatan: ket })
  if (!skill.length) return tanpaSyarat('tanpa syarat terbaca')

  const tokTerap = new Set(cv.teksDiterapkan.split(' '))
  const tokTeori = new Set(cv.teksTeori.split(' '))
  let jumlah = 0
  let bobotTotal = 0
  let terap = 0
  let teori = 0
  let kosong = 0
  let diabaikan = 0
  for (const s of skill) {
    const diterapkan = syaratAda(s, cv.teksDiterapkan, tokTerap)
    const secaraTeori = !diterapkan && syaratAda(s, cv.teksTeori, tokTeori)
    // Label abstrak (tanpa istilah baku) yang tidak bisa dicocokkan tidak dihitung "tidak ada": belum tentu CV-nya kurang.
    if (s.frasaBebas && !diterapkan && !secaraTeori) { diabaikan++; continue }
    bobotTotal += s.bobot
    if (diterapkan) { jumlah += s.bobot * k.diterapkan; terap++ }
    else if (secaraTeori) { jumlah += s.bobot * k.teori; teori++ }
    else { jumlah += s.bobot * k.tidakAda; kosong++ }
  }
  if (!bobotTotal) return tanpaSyarat(`syarat abstrak (${diabaikan}) tidak bisa dicocokkan`)

  let skor = Math.round(jumlah / bobotTotal)
  if (terap === terap + teori + kosong && terap >= 2) skor = k.semuaDiterapkan
  if (gate === 'beda') skor = Math.min(skor, KONFIG.bidang.batasKeahlianPengalaman)
  // Sebidang: pelamar tidak dinilai nol hanya karena istilah syarat tertentu tidak ada di CV. Bidang utama mendapat lantai lebih tinggi.
  // Bidang utama: lantai turun bila banyak syarat yang tidak ada di CV (AI: makin banyak yang kosong makin rendah).
  let lantai = gate === 'utama' ? Math.max(k.bidangSekunderMinimal, k.bidangUtamaDasar - k.penaltiPerSyaratKosong * kosong) : gate === 'sekunder' ? k.bidangSekunderMinimal : gate === 'tidak-diketahui' ? k.lantaiTidakDiketahui : 0
  // Lowongan senior (syarat tahun tinggi) sementara pelamar jauh di bawahnya: AI menilai keahlian rendah apa pun kecocokan istilahnya.
  const senior = butuh !== null && butuh >= k.seniorAmbangTahun && cv.tahunTotal < butuh / 2
  if (senior) { skor = Math.min(skor, k.seniorBatasKeahlian); lantai = 0 }
  if (lantai) skor = Math.max(skor, lantai)
  return { skor, kosong, terap, rasioTerap: terap / (terap + teori + kosong), catatan: `syarat ${terap + teori + kosong}: ${terap} diterapkan, ${teori} teori, ${kosong} tidak ada${diabaikan ? ', ' + diabaikan + ' abstrak diabaikan' : ''}${gate === 'beda' ? '; bidang beda (maks 30)' : ''}${lantai ? '; bidang ' + gate + ' (min ' + lantai + ')' : ''}${senior ? '; lowongan senior (maks ' + k.seniorBatasKeahlian + ')' : ''}` }
}

function nilaiPengalaman(cv: Cv, butuh: number | null, judul: string, bidangLow: Set<string>, gate: Gate, kosong: number): Hasil {
  const p = KONFIG.pengalaman
  if (butuh === null) {
    return gate === 'beda'
      ? { skor: p.tanpaSyaratBedaBidang, catatan: 'tanpa syarat pengalaman; bidang beda' }
      : { skor: null, catatan: 'tanpa syarat pengalaman' }
  }

  const tokJudul = new Set(tokenBermakna(judul))
  const relevan = (r: Peran) => {
    const mirip = tokenBermakna(r.jabatan).some((t) => tokJudul.has(t))
    // Bidang lowongan tidak diketahui: peran tidak otomatis dianggap relevan, hanya yang judulnya mirip.
    return gate === 'tidak-diketahui' ? mirip : (sama(r.bidang, bidangLow) || mirip)
  }
  const sejalan = cv.peran.filter(relevan)
  const nyata = sejalan.filter((r) => !r.magang)
  const magang = sejalan.filter((r) => r.magang)

  // Tahun yang relevan: bulan peran nyata, ditambah magang dengan bobot lebih kecil. Tanpa tanggal, pakai total dari CV.
  const adaTanggal = sejalan.some((r) => r.bulan !== null)
  const tahunRelevan = adaTanggal
    ? (nyata.reduce((a, r) => a + (r.bulan || 0), 0) + p.bobotMagang * magang.reduce((a, r) => a + (r.bulan || 0), 0)) / 12
    : (nyata.length ? cv.tahunTotal : 0)

  let skor: number
  let ket: string
  if (!sejalan.length) {
    skor = butuh <= 0 ? p.tidakAdaPeranFresh : p.tidakAdaPeran
    ket = 'tidak ada peran sejalan'
  } else if (butuh <= 0) {
    skor = p.tanpaSyaratDenganPeran
    ket = 'fresh/magang diterima; ada peran sejalan'
  } else if (tahunRelevan >= butuh * p.rasioOverqualified) {
    skor = p.overqualified
    ket = `overqualified (${tahunRelevan.toFixed(1)} th, butuh ${butuh})`
  } else if (!nyata.length) {
    // Hanya magang atau proyek: nilainya mengikuti syarat tahun lowongan (makin senior makin rendah), bukan lama magangnya.
    const dasar = gate === 'utama' ? p.magangUtama : p.magangSekunder
    const penalti = p.penaltiMagangPerKosong * Math.max(0, kosong - 1)
    skor = Math.max(p.lantaiMagang, Math.round(dasar - p.peluruhanPerTahun * Math.max(0, butuh - 1) - penalti))
    ket = `magang/proyek, syarat ${butuh} th, ${kosong} syarat kosong (${gate})`
  } else {
    skor = Math.max(p.lantaiBilaAdaPeran, Math.round(p.kerjaNyata * Math.min(1, tahunRelevan / butuh)))
    ket = `${tahunRelevan.toFixed(1)} th dari ${butuh} th`
  }
  if (gate === 'beda') {
    skor = Math.min(skor, KONFIG.bidang.batasKeahlianPengalaman)
    ket += '; bidang beda (maks 30)'
  }
  return { skor, catatan: ket }
}

function nilaiPendidikan(cv: Cv, syarat: { jenjang: number[]; jurusan: string[]; jurusanBebas: boolean }, bidangLow: Set<string>): Hasil {
  const p = KONFIG.pendidikan
  if (!syarat.jenjang.length && !syarat.jurusan.length) return { skor: null, catatan: 'tanpa syarat pendidikan' }

  // Jenjang
  if (syarat.jenjang.length) {
    const butuh = Math.min(...syarat.jenjang) // "D3/S1" berarti minimal D3
    const punya = cv.jenjang.length ? Math.max(...cv.jenjang) : 0
    if (punya < butuh) return { skor: Math.max(0, 100 - p.kurangPerTingkat * (butuh - punya)), catatan: `jenjang ${punya} di bawah syarat ${butuh}` }
  }

  // Jurusan
  const nJurusanCv = cv.jurusan.map((j) => normal(j))
  if (syarat.jurusan.length && !syarat.jurusanBebas) {
    const tokCv = new Set(nJurusanCv.flatMap((j) => j.split(' ')))
    const bidangCv = pilihBidang(skorBidang([{ teks: cv.jurusan.join(' | '), bobot: 2 }]))
    const cocok = syarat.jurusan.some((j) => {
      const tok = tokenBermakna(j)
      if (tok.some((t) => tokCv.has(t))) return true
      const bidangJ = pilihBidang(skorBidang([{ teks: j, bobot: 2 }]))
      return bidangJ.size > 0 && bidangCv.size > 0 && sama(bidangJ, bidangCv)
    })
    return cocok ? { skor: p.cocok, catatan: 'jenjang dan jurusan cocok' } : { skor: p.jurusanBeda, catatan: 'jurusan berbeda dari yang diminta' }
  }

  // Jurusan tidak disebut: bidang lowongan yang jelas berbeda dari jurusan pelamar tetap dibatasi, kecuali bidang umum.
  const bidangCv = pilihBidang(skorBidang([{ teks: cv.jurusan.join(' | '), bobot: 2 }]))
  // Lowongan di dua bidang (mis. data dan akuntansi) menuntut jurusan yang sejalan dengan keduanya, bukan salah satunya.
  const tidakCocok = [...bidangLow].some((b) => ![...bidangCv].some((c) => dekat(b, c)))
  if (!syarat.jurusanBebas && bidangLow.size && bidangCv.size && tidakCocok) {
    return { skor: p.jurusanTersiratBeda, catatan: 'jurusan tidak disebut; bidang lowongan berbeda dari jurusan' }
  }
  return { skor: p.cocok, catatan: 'jenjang cocok; jurusan bebas' }
}

function nilaiKualifikasi(cv: Cv, sertifikasi: string[], bahasa: string[], gate: Gate, bidangLow: Set<string>): Hasil {
  const k = KONFIG.kualifikasi
  const total = sertifikasi.length + bahasa.length
  if (!total) {
    const t = k.tanpaSyarat
    const bidangSertif = pilihBidang(skorBidang([{ teks: cv.teksSertifikasi, bobot: 1 }]), KONFIG.bidang.minimalSkorJudul)
    if (gate === 'utama' && cv.teksSertifikasi && sama(bidangSertif, bidangLow)) return { skor: t.utama + k.bonusSertifikasiSebidang, catatan: 'tanpa syarat sertifikasi; CV punya sertifikasi sebidang' }
    return { skor: gate === 'utama' ? t.utama : gate === 'sekunder' ? t.sekunder : gate === 'beda' ? t.beda : t.tidakDiketahui, catatan: `tanpa syarat sertifikasi/bahasa; ukuran kasar dari bidang (${gate})` }
  }
  let kredit = 0
  for (const s of sertifikasi) {
    if (adaFrasa(cv.teksSertifikasi, s)) kredit += 1
    else if (adaFrasa(cv.teksTeori, s) || adaFrasa(cv.teksDiterapkan, s)) kredit += k.kreditBukanSertifikasi
  }
  for (const b of bahasa) {
    if ((BAHASA[b] || []).some((a) => adaFrasa(cv.teksSkill, normal(a)) || adaFrasa(cv.teksSertifikasi, normal(a)))) kredit += 1
    else if ((BAHASA[b] || []).some((a) => adaFrasa(cv.teksDiterapkan, normal(a)))) kredit += k.kreditBukanSertifikasi
  }
  return { skor: Math.max(k.lantaiBilaAdaSyarat, Math.round((100 * kredit) / total)), catatan: `${total} syarat (sertifikasi/bahasa), terpenuhi ${kredit}` }
}

// ── Skor total (sama dengan jalur AI) ─────────────────────────────────────

export function nilai(resume: any, lowongan: Lowongan) {
  const syarat = ekstrakPersyaratan(lowongan)
  const cv = olahCv(resume)

  const b = pecahBagian(lowongan.teks)
  // Judul lowongan lebih menentukan daripada deskripsi: bila judul saja sudah menunjuk bidang, itu yang dipakai.
  // Deskripsi hanya dipakai bila judul tidak memuat kata kunci bidang apa pun.
  const bidangJudul = pilihBidang(skorBidang([
    { teks: lowongan.judul, bobot: 1 },
    { teks: lowongan.kriteria.map((k) => k?.tag || '').join(' | '), bobot: 1 },
  ]), KONFIG.bidang.minimalSkorJudul)
  const bidangLow = bidangJudul.size ? bidangJudul : pilihBidang(skorBidang([
    { teks: b.kualifikasi || lowongan.teks, bobot: 1 },
    { teks: b.tugas, bobot: 1 },
  ]))
  let gate = tentukanGate(bidangLow, cv)

  let keahlian = nilaiKeahlian(cv, syarat.skill, gate, syarat.tahunPengalaman)
  // Bukti menang atas label bidang: bila sebagian besar syarat keahlian terbukti diterapkan di pengalaman kerja, bidang naik satu tingkat.
  if ((gate === 'beda' || gate === 'sekunder') && (keahlian.terap ?? 0) >= 2 && (keahlian.rasioTerap ?? 0) >= KONFIG.keahlian.buktiTerapanRasio) {
    gate = gate === 'beda' ? 'sekunder' : 'utama'
    keahlian = nilaiKeahlian(cv, syarat.skill, gate, syarat.tahunPengalaman)
  }
  const hasil: Record<string, Hasil> = {
    keahlian,
    pengalaman: nilaiPengalaman(cv, syarat.tahunPengalaman, lowongan.judul, bidangLow, gate, keahlian.kosong ?? 0),
    kualifikasi: nilaiKualifikasi(cv, syarat.sertifikasi, syarat.bahasa, gate, bidangLow),
    pendidikan: nilaiPendidikan(cv, syarat, bidangLow),
  }
  hasil.keahlian.catatan += ` | bidang lowongan [${[...bidangLow].join(',')}] vs CV [${[...cv.bidang].join(',')}]: ${gate}`

  let jumlahBobot = 0
  let jumlah = 0
  const aspek: Record<string, Hasil> = {}
  for (const a of ASPEK) {
    const mentah = hasil[a].skor
    const skor = mentah !== null && Number.isFinite(mentah) ? Math.max(0, Math.min(100, Math.round(mentah))) : null
    aspek[a] = { skor, catatan: hasil[a].catatan.slice(0, 200) }
    if (skor !== null) {
      jumlah += skor * BOBOT[a]
      jumlahBobot += BOBOT[a]
    }
  }
  // Aspek tanpa syarat di lowongan (null) dikeluarkan, bobotnya dinormalisasi ulang.
  if (!jumlahBobot) return null
  let score = Math.round(jumlah / jumlahBobot)

  // Pagar inti: keahlian dan pengalaman yang rendah tidak boleh diangkat jauh oleh aspek pendamping.
  const inti = (['keahlian', 'pengalaman'] as const).map((a) => aspek[a].skor).filter((s): s is number => s !== null)
  if (inti.length) {
    const rataInti = inti.reduce((x, y) => x + y, 0) / inti.length
    score = Math.min(score, Math.round(rataInti + KONFIG.batasAtasDariInti))
  }
  return { score, label: labelFor(score), aspek }
}
