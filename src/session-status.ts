export type ReportMode = 'local' | 'stub' | 'synthetic-live' | 'personal-test' | 'personal';
export type Transfer = 'none' | 'attempted' | 'confirmed';

export function reportStatus(mode: ReportMode, transfer: Transfer) {
  switch (mode) {
    case 'local': return { label: 'Analisis lokal', transfer: 'Foto dan preferensi tetap di browser.' };
    case 'stub': return { label: 'AI stub · fixture lokal', transfer: 'Tidak ada transfer eksternal. Foto dan preferensi tetap di browser.' };
    case 'synthetic-live': return { label: 'AI live · fixture sintetis', transfer: ({
      none: 'Fixture sintetis belum dikirim. Foto dan preferensi Anda tetap di browser.',
      attempted: 'Aksi fixture diminta; transfer eksternal belum terkonfirmasi. Foto dan preferensi Anda tidak dikirim.',
      confirmed: 'Fixture sintetis dikirim melalui 9Router. Foto dan preferensi Anda tidak dikirim.',
    })[transfer] };
    case 'personal-test': return { label: 'Personal AI · uji offline', transfer: `Tidak ada transfer eksternal. ${transfer === 'confirmed' ? 'Foto uji dan preferensi dikirim ke backend Visora lokal.' : transfer === 'attempted' ? 'Pengiriman ke backend Visora lokal belum terkonfirmasi.' : 'Foto uji dan preferensi belum dikirim ke backend Visora.'} Gateway tiruan.` };
    case 'personal': return { label: 'Personal AI', transfer: ({
      none: 'Data personal belum dikirim.',
      attempted: 'Aksi data personal diminta; transfer eksternal belum terkonfirmasi.',
      confirmed: 'Foto wajah dan preferensi gaya dikirim melalui 9Router. Reset tidak menarik kembali data yang telah dikirim.',
    })[transfer] };
  }
}

export const initialTransfer: Transfer = 'none';
export const nextTransfer = (current: Transfer, next: Transfer): Transfer =>
  current === 'confirmed' || next === 'confirmed' ? 'confirmed' : current === 'attempted' || next === 'attempted' ? 'attempted' : 'none';
