// Angka-angka penilaian tanpa AI. Semua yang bisa disetel ada di sini, terpisah dari logika (aturan.ts, ekstraksi.ts).
// Ubah angka, naikkan VERSI_ATURAN di aturan.ts, deploy ulang, lalu bandingkan di panel Perbandingan Skor.
// Tingkatannya mengikuti prompt AI: tidak disebut 0-25, teori 30-45, diterapkan dengan celah 55-80, cocok penuh 85-100.

export const KONFIG = {
  // Bobot antar aspek dan pagar inti sama dengan jalur AI, jadi skor total keduanya bisa dibandingkan.
  bobot: { keahlian: 35, pengalaman: 30, kualifikasi: 20, pendidikan: 15 },
  batasAtasDariInti: 10,

  // Pagar bidang (field gate): bidang lowongan dan bidang pelamar sama-sama diketahui tetapi berbeda.
  bidang: {
    batasKeahlianPengalaman: 30, // keahlian dan pengalaman paling tinggi segini bila bidang berbeda
    ambangRelatif: 0.6,          // bidang dengan skor >= 60% bidang teratas ikut dihitung sebagai bidang itu
    minimalSkor: 2,              // bidang harus punya setidaknya segini poin kata kunci
    bobotJudul: 3,               // kata kunci di judul lowongan atau jabatan bernilai 3x
    minimalSkorJudul: 1,         // bidang yang terbaca dari judul lowongan saja sudah cukup; bila ada, deskripsi tidak ikut menentukan
  },

  keahlian: {
    tidakAda: 20,                // syarat tidak ada di CV (AI tidak pernah memberi 0; rata-rata AI di bidang beda sekitar 22)
    teori: 40,                   // hanya di daftar skill, sertifikasi, atau jurusan
    diterapkan: 75,              // muncul di deskripsi pengalaman kerja
    semuaDiterapkan: 90,         // seluruh syarat (minimal dua) diterapkan
    bidangUtamaDasar: 72,        // lowongan sebidang dengan bidang UTAMA CV (jabatan saat ini): lantai keahlian dimulai dari sini ...
    penaltiPerSyaratKosong: 7,   // ... lalu turun segini untuk tiap syarat yang tidak ada di CV (data AI: rata-rata 67 bila 0-1 syarat kosong, 39 bila 5+), paling rendah bidangSekunderMinimal
    bidangSekunderMinimal: 30,   // hanya sebidang dengan bidang sekunder CV (skill, jurusan, peran lama) atau bidang berdekatan
    tanpaSyaratBedaBidang: 22,   // lowongan tidak memuat syarat yang terbaca, tetapi bidangnya berbeda
    lantaiTidakDiketahui: 25,    // bidang lowongan tidak dikenali: keahlian paling rendah segini (rata-rata AI: 25)
    buktiTerapanRasio: 1.1,      // dimatikan di v1.7 (>1 = tidak pernah berlaku): menaikkan bidang dari bukti terapan malah memperburuk keahlian di v1.6
    seniorAmbangTahun: 5,        // lowongan menuntut >= segini tahun ...
    seniorBatasKeahlian: 30,     // ... dan pelamar punya kurang dari setengahnya: keahlian paling tinggi segini (AI: 25-30 untuk lowongan senior)
    bobotWajib: 2,               // syarat Wajib bernilai dua kali syarat lain (lowongan Luna)
    bobotKualifikasi: 2,         // istilah di bagian kualifikasi bernilai dua kali istilah di bagian tugas
    maksSyarat: 12,
  },

  pengalaman: {
    tidakAdaPeran: 15,           // tidak ada peran di bidang yang sama
    magangUtama: 70,             // hanya magang atau proyek, lowongan sebidang dengan bidang utama CV, syarat <= 1 tahun
    magangSekunder: 35,          // sama, tetapi lowongan hanya sebidang dengan bidang sekunder atau berdekatan
    peluruhanPerTahun: 12,       // skor magang turun segini untuk tiap tahun syarat di atas 1 (lowongan makin senior makin rendah)
    lantaiMagang: 15,
    penaltiMagangPerKosong: 3,   // skor magang turun segini untuk tiap syarat keahlian yang tidak ada di CV, mulai dari syarat kosong kedua
    tidakAdaPeranFresh: 30,      // lowongan fresh graduate atau magang dan CV tidak punya peran sejalan (AI memberi 30-40)
    kerjaNyata: 80,              // pekerjaan nyata di bidang sama
    tanpaSyaratDenganPeran: 75,  // lowongan fresh graduate atau magang dan pelamar punya peran sejalan
    lantaiBilaAdaPeran: 25,      // skor terendah bila durasi kurang tetapi ada peran sejalan
    bobotMagang: 0.5,            // satu tahun magang dihitung setengah tahun kerja
    overqualified: 90,           // AI menilai pelamar yang jauh lebih berpengalaman dari syarat sebagai sangat cocok (95 untuk 6,8 th vs syarat 1 th)
    rasioOverqualified: 2,       // durasi >= 2x syarat dianggap overqualified
    tanpaSyaratBedaBidang: 20,
  },

  pendidikan: {
    cocok: 90,                   // jenjang cocok dan jurusan cocok atau bebas
    jurusanBeda: 35,             // jenjang cocok tetapi jurusan yang diminta berbeda
    jurusanTersiratBeda: 40,     // jurusan tidak disebut tetapi bidang lowongan jelas berbeda dari jurusan pelamar
    kurangPerTingkat: 35,        // jenjang di bawah syarat: 100 dikurangi angka ini per tingkat
  },

  kualifikasi: {
    bonusSertifikasiSebidang: 0,  // dimatikan di v1.7: terlalu longgar (v1.6 dengan 25: bias kualifikasi +6,6, selisih 14,9 vs 11,3)
    kreditBukanSertifikasi: 0.5, // syarat ditemukan di bagian CV selain daftar sertifikasi dihitung setengah
    lantaiBilaAdaSyarat: 25,     // lowongan menyebut sertifikasi atau bahasa yang tidak ada di CV: skor paling rendah segini (AI tetap memberi sekitar 40)
    // Lowongan tidak memuat syarat sertifikasi atau bahasa yang terbaca: AI tetap memberi angka untuk aspek ini,
    // jadi dipakai ukuran kasar menurut kecocokan bidang (bukan null).
    tanpaSyarat: { utama: 45, sekunder: 38, tidakDiketahui: 38, beda: 35 }, // rata-rata AI per kelompok: 41, 35, 38, 35
  },
} as const

// Tidak dipakai lagi sejak v1.5: AI ternyata menerapkan "jurusan harus sejalan dengan bidang lowongan" juga untuk admin, sales, dan logistik.
export const BIDANG_UMUM = ['admin', 'cs', 'sales', 'hospitality', 'logistik']

// Bidang yang dianggap berdekatan: dalam satu kelompok dihitung sebagai bidang yang sama.
export const BIDANG_DEKAT: string[][] = [
  ['software', 'data'],
  ['marketing', 'ecommerce', 'sales'],
  ['desain', 'marketing'],
  ['akuntansi', 'admin'],
  ['logistik', 'produksi'],
  ['hr', 'admin'],
  ['penulisan', 'marketing'],
]

// Menjalankan fn dengan sebagian angka KONFIG diganti sementara (simulasi di panel Perbandingan), lalu dikembalikan.
// fn harus sinkron: selama berjalan, semua modul memakai angka yang sudah diganti. Hanya kunci yang sudah ada dan bertipe
// sama yang diterima, jadi masukan sembarang tidak bisa merusak konfigurasi.
export function dengan<T>(patch: Record<string, any> | null | undefined, fn: () => T): T {
  if (!patch || typeof patch !== 'object') return fn()
  const asli = JSON.parse(JSON.stringify(KONFIG))
  const gabung = (target: any, p: any) => {
    for (const k of Object.keys(p)) {
      if (!(k in target)) continue
      if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k])) gabung(target[k], p[k])
      else if (typeof p[k] === typeof target[k]) target[k] = p[k]
    }
  }
  gabung(KONFIG as any, patch)
  try {
    return fn()
  } finally {
    gabung(KONFIG as any, asli)
  }
}
