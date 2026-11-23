// Alat ukur untuk menyetel aturan tanpa AI (dipakai mode "evaluasi" di index.ts). Fungsi murni.
//
// AUC berbasis judul: tanpa label AI. Untuk satu CV, lowongan yang judulnya memuat kata bermakna yang sama dengan
// jabatan di CV dianggap "sejalan" (positif), sisanya negatif. AUC = peluang skor sebuah lowongan sejalan lebih tinggi
// dari skor lowongan tidak sejalan (0,5 = acak, 1 = sempurna). Labelnya lemah (hanya kemiripan kata di judul, tidak memakai
// kamus bidang), jadi dipakai untuk membandingkan versi aturan, bukan sebagai angka mutlak.

import { normal } from './kamus.ts'

const UMUM = new Set([
  'staff', 'staf', 'senior', 'junior', 'assistant', 'asisten', 'officer', 'executive', 'specialist', 'supervisor', 'manager',
  'intern', 'internship', 'magang', 'contract', 'kontrak', 'freelance', 'lead', 'head', 'associate', 'trainee', 'penempatan',
  'remote', 'with', 'and', 'dan', 'yang', 'untuk', 'the', 'for', 'part', 'time', 'full', 'divisi', 'division', 'team', 'group',
  'jakarta', 'bandung', 'surabaya', 'indonesia', 'urgent', 'asap', 'hiring', 'dibutuhkan', 'lowongan',
])

function tokenJudul(s: string) {
  return new Set(normal(s).split(' ').filter((t) => t.length >= 4 && !UMUM.has(t)))
}

// Lowongan dianggap sejalan dengan CV bila judulnya berbagi minimal satu kata bermakna dengan salah satu jabatan di CV.
export function sejalanDenganCv(judulLowongan: string, judulCv: string[]) {
  const a = tokenJudul(judulLowongan)
  if (!a.size) return false
  return judulCv.some((j) => {
    for (const t of tokenJudul(j)) if (a.has(t)) return true
    return false
  })
}

export function auc(positif: number[], negatif: number[]): number | null {
  if (!positif.length || !negatif.length) return null
  let menang = 0
  for (const p of positif) for (const n of negatif) menang += p > n ? 1 : p === n ? 0.5 : 0
  return menang / (positif.length * negatif.length)
}
