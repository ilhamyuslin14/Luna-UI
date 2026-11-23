import { supabase } from '../config/supabase.js';

// Mesin penilaian kecocokan yang dipakai, diatur dari Sandbox (prompt_settings.mesin_kecocokan, lewat get_kecocokan_mesin).
// Terpisah dari mode otomatis/manual: mode mengatur KAPAN perhitungan dipicu, mesin mengatur fungsi MANA yang menghitung.
//   'ai'     -> edge function hitung-kecocokan, hasil di tabel pelamar_kecocokan (jalur lama, tidak diubah)
//   'non_ai' -> edge function hitung-kecocokan-non-ai, hasil di tabel pelamar_kecocokan_non_ai
export const MESIN_AI = 'ai';
export const MESIN_NON_AI = 'non_ai';

const MASA_BERLAKU_MS = 60 * 1000; // pengaturan dibaca ulang paling cepat sekali per menit
let tersimpan = { nilai: null, waktu: 0 };
let menunggu = null;

// Nilai terakhir yang sudah dibaca (sinkron), atau null bila belum ada atau sudah lewat masa berlakunya.
export function mesinTersimpan() {
  return tersimpan.nilai && Date.now() - tersimpan.waktu < MASA_BERLAKU_MS ? tersimpan.nilai : null;
}

export async function bacaMesin() {
  const ada = mesinTersimpan();
  if (ada) return ada;
  if (!menunggu) {
    menunggu = (async () => {
      let nilai = MESIN_AI; // gagal membaca = jalur AI, seperti semula
      try {
        const { data } = await supabase.rpc('get_kecocokan_mesin');
        if (data === MESIN_NON_AI) nilai = MESIN_NON_AI;
      } catch { /* pakai AI */ }
      tersimpan = { nilai, waktu: Date.now() };
      return nilai;
    })().finally(() => { menunggu = null; });
  }
  return menunggu;
}

export const fungsiHitung = (mesin) => (mesin === MESIN_NON_AI ? 'hitung-kecocokan-non-ai' : 'hitung-kecocokan');
export const tabelHasil = (mesin) => (mesin === MESIN_NON_AI ? 'pelamar_kecocokan_non_ai' : 'pelamar_kecocokan');
