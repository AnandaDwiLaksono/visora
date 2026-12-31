import type {Intake} from './studio-v3.ts';

// Fictional intake answers, not measurements or traits inferred from portraits.
export const examples: Record<string, Intake> = {
  A: {
    gender: 'Pria', age: 27, height: 174, weight: 70, hijab: 'Tidak',
    texture: 'Bergelombang', density: 'Sedang', length: 'Pendek', glasses: 'Setiap hari', beard: 'Tidak',
    job: 'Pekerja kantoran', environment: 'Indoor ber-AC', dress: 'Semi-formal', activity: 'Lebih banyak duduk', time: '5–15 menit',
  },
  B: {
    gender: 'Pria', age: 35, height: 181, weight: 84, hijab: 'Tidak',
    texture: 'Keriting', density: 'Tebal', length: 'Pendek', glasses: 'Tidak', beard: 'Janggut',
    job: 'Pekerja lapangan', environment: 'Outdoor', dress: 'Seragam', activity: 'Sangat aktif', time: 'Kurang dari 5 menit',
  },
  C: {
    gender: 'Wanita', age: 24, height: 162, weight: 55, hijab: 'Tidak',
    texture: 'Bergelombang', density: 'Sedang', length: 'Sebahu', glasses: 'Tidak', makeup: 'Sesekali',
    job: 'Mahasiswa', environment: 'Kombinasi indoor dan outdoor', dress: 'Kasual', activity: 'Cukup aktif', time: '5–15 menit',
  },
  D: {
    gender: 'Wanita', age: 29, height: 156, weight: 62, hijab: 'Ya', coverage: 'Menutup dada',
    glasses: 'Setiap hari', makeup: 'Sesekali',
    job: 'Pekerja kantoran', environment: 'Indoor ber-AC', dress: 'Semi-formal', activity: 'Lebih banyak duduk', time: '15–30 menit',
  },
  E: {
    gender: 'Wanita', age: 32, height: 168, weight: 66, hijab: 'Ya', coverage: 'Seperti foto',
    glasses: 'Tidak', makeup: 'Tidak',
    job: 'Pekerja lapangan', environment: 'Outdoor', dress: 'Kasual', activity: 'Sangat aktif', time: 'Kurang dari 5 menit',
  },
  F: {
    gender: 'Wanita', age: 38, height: 171, weight: 73, hijab: 'Tidak',
    texture: 'Lurus', density: 'Tipis', length: 'Pendek', glasses: 'Tidak', makeup: 'Setiap hari',
    job: 'Pekerja kantoran', environment: 'Indoor ber-AC', dress: 'Formal', activity: 'Lebih banyak duduk', time: '15–30 menit',
  },
  G: {
    gender: 'Pria', age: 22, height: 167, weight: 58, hijab: 'Tidak',
    texture: 'Lurus', density: 'Sedang', length: 'Pendek', glasses: 'Tidak', beard: 'Tidak',
    job: 'Mahasiswa', environment: 'Kombinasi indoor dan outdoor', dress: 'Kasual', activity: 'Cukup aktif', time: '5–15 menit',
    limits: 'Anggaran terbatas; utamakan pakaian yang sudah ada.',
  },
  H: {gender: 'Memilih tidak menjawab', age: 26, time: 'Kurang dari 5 menit', glasses: 'Tidak'},
};
