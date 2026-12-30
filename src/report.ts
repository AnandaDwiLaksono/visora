import type { VisionResult } from './vision-result.ts';
import { quizSchema } from './quiz.ts';
import type { QuizAnswers } from './quiz.ts';
import { localOutfit } from './outfit.ts';
export const categories = ['hairstyle', 'eyewear', 'outfit', 'grooming'] as const;
type Category = typeof categories[number];

export type Preferences = { framing: '' | 'vertical' | 'soft'; palette: '' | 'warm' | 'cool'; context: '' | 'casual' | 'formal'; coverage: '' | 'covered'; grooming: '' | 'none' };
export const defaults: Preferences = { framing: '', palette: '', context: '', coverage: '', grooming: '' };
export const palettes = {
  general: [['Navy', '#344366'], ['Taupe', '#827569'], ['Stone', '#ded7ca']],
  warm: [['Olive', '#75764e'], ['Terracotta', '#b86a4f'], ['Cream', '#f1e1c1']],
  cool: [['Slate blue', '#526b92'], ['Berry', '#854b70'], ['Chalk', '#e8eaf0']],
} as const;
export type Option = { title: string; reason: string; step: string; source: 'Preferensi' | 'Umum' | 'Estimasi tentatif'; effort: 'Ringan' | 'Sedang' };
export const moduleNames = { hairstyle: 'Hairstyle', outfit: 'Outfit', grooming: 'Grooming' };

export function makeReport(vision: VisionResult, prefs: Preferences, visibilityConfirmed: boolean, answers: QuizAnswers = {}) {
  const quiz = quizSchema.parse(answers);
  prefs = { ...prefs, ...{
    framing: quiz.framing === 'soft' || quiz.framing === 'vertical' ? quiz.framing : prefs.framing,
    coverage: quiz.framing === 'covered' ? 'covered' : prefs.coverage,
    palette: quiz.palette === 'neutral' ? '' : quiz.palette ?? prefs.palette,
    context: quiz.context === 'event' ? 'formal' : quiz.context === 'outdoor' ? 'casual' : quiz.context ?? prefs.context,
    grooming: quiz.grooming === 'none' ? 'none' : prefs.grooming,
  }};
  const palette = palettes[prefs.palette || 'general'];
  const shape = visibilityConfirmed && vision.measurements && vision.estimates.lighting !== 'clipped' ? vision.estimates.shape : null;
  const option = (title: string, reason: string, step: string, preferred = false, effort: Option['effort'] = 'Ringan'): Option => ({ title, reason, step, source: preferred ? 'Preferensi' : 'Umum', effort });
  const hair = prefs.coverage === 'covered' ? [
    option('Lipatan lembut di sisi wajah', 'Menyesuaikan bingkai tanpa mengubah panjang rambut.', 'Coba lipatan kain yang longgar di dekat pipi.', true),
    option('Volume ringan di bagian atas', 'Memberi variasi siluet dengan penutup kepala.', 'Atur lipatan atas tanpa menambah tekanan.', true),
  ] : [
    prefs.framing === 'vertical' ? option('Volume ringan di bagian atas', 'Menonjolkan garis vertikal sesuai pilihan Anda.', 'Tata bagian atas sedikit ke atas tanpa panas.', true) :
    prefs.framing === 'soft' ? option('Tekstur lembut di sisi wajah', 'Memberi bingkai lembut sesuai pilihan Anda.', 'Coba arahkan bagian depan rambut dengan jari.', true) :
    option('Belah rambut natural', 'Perubahan kecil yang mudah diatur ulang.', 'Geser belahan sedikit dari tengah.'),
    option('Arah rambut ke samping', 'Variasi bingkai yang dapat dicoba tanpa memotong rambut.', 'Sisir bagian depan ke arah samping yang nyaman.'),
  ];
  const garments = localOutfit({ ...quiz, palette: quiz.palette ?? (prefs.palette || undefined), context: quiz.context ?? (prefs.context || undefined) });
  const combination = [garments.top, garments.outerwear ?? garments.bottom].map(({ name, color }) => `${name} ${color}`);
  const outfit = [
    option(garments.title, 'Dua warna dengan perbedaan terang-gelap yang mudah dipadukan.', `Padukan ${combination.join(' dengan ')}.`, !!(prefs.palette || prefs.context || quiz.outfitStyle)),
    option(`${palette[1][0]} + ${palette[0][0]}`, 'Variasi kombinasi tanpa harus membeli pakaian baru.', `Gunakan ${palette[1][0]} sebagai aksen dan ${palette[0][0]} sebagai warna dasar.`, !!prefs.palette),
  ];
  const grooming = prefs.grooming === 'none' ? [
    option('Tata rambut tanpa produk', 'Mengikuti pilihan Anda untuk tidak memakai produk.', 'Gunakan jari atau sisir untuk merapikan bagian depan rambut.', true),
    option('Rapikan alis tanpa produk', 'Menjaga bentuk alami tanpa mengubahnya.', 'Jika nyaman, sisir alis dengan sikat bersih.', true),
  ] : [
    option('Rapikan rambut atau alis', 'Kebiasaan sederhana tanpa produk tambahan.', 'Sisir perlahan sesuai arah natural.'),
    option('Rutinitas singkat', 'Prioritaskan kenyamanan dan kebiasaan yang mudah dipertahankan.', 'Sisihkan waktu singkat untuk merapikan penampilan, tanpa perlu membeli produk.'),
  ];
  const hairTechnique = {
    straight: 'Gunakan sisir bergigi renggang mengikuti jatuh alami rambut lurus.',
    wavy: 'Remas gelombang dengan telapak tangan saat rambut lembap.',
    curly: 'Bentuk kelompok ikal dengan jari saat rambut lembap.',
    coily: 'Pisahkan tekstur keriting rapat dengan jari tanpa menarik akar.',
  };
  const lengthTip = { short: 'Fokus pada bagian depan, bukan panjang sisi.', medium: 'Uji bentuk saat ujung rambut menyentuh bahu.', long: 'Coba ikat longgar agar panjangnya tidak menghalangi bingkai.' };
  if (quiz.framing === 'natural' && !prefs.coverage) hair[0] = option('Belah rambut natural', 'Mengikuti arah tumbuh yang Anda pilih.', 'Geser belahan sedikit dari tengah.', true);
  if (!prefs.coverage && !prefs.framing && !quiz.framing && shape && shape !== 'oval') {
    const tall = shape === 'oblong' || shape === 'diamond';
    hair[0] = { ...(tall ? option('Volume lembut di sisi', 'Proporsi 2D tentatif mendukung eksperimen dengan lebar visual.', 'Tata sisi rambut dengan volume ringan.') : option('Belahan dengan arah vertikal', 'Proporsi 2D tentatif mendukung eksplorasi arah yang lebih vertikal.', 'Angkat bagian depan sedikit tanpa mengubah potongan.')), source: 'Estimasi tentatif' };
  }
  if (!prefs.coverage && quiz.texture) hair[0] = { ...hair[0], step: `${hair[0].step} ${hairTechnique[quiz.texture]}`, source: hair[0].source === 'Estimasi tentatif' ? hair[0].source : 'Preferensi' };
  if (!prefs.coverage && quiz.length) hair[1] = { ...hair[1], step: `${hair[1].step} ${lengthTip[quiz.length]}`, source: 'Preferensi' };
  if (quiz.grooming === 'styled') grooming[0] = option('Uji satu perubahan penataan', 'Anda nyaman bereksperimen; satu perubahan memudahkan perbandingan.', 'Bandingkan dua arah belahan sebelum menambah produk.', true);
  if (quiz.grooming === 'basic') grooming[0] = option('Satu alat, satu langkah', 'Rutinitas dasar lebih mudah dipertahankan.', 'Pilih sisir rambut atau sikat alis bersih, sesuai kebutuhan hari ini.', true);
  if (quiz.minutes) grooming[1] = option('Rutinitas sesuai waktu', 'Menyesuaikan waktu yang ingin Anda sisihkan.', {
    quick: 'Dalam 5 menit, rapikan satu bagian yang paling ingin Anda ubah.',
    regular: 'Gunakan 5–15 menit untuk menata rambut lalu mencoba satu detail aksesori.',
    flexible: 'Sisihkan lebih dari 15 menit untuk mencoba dua variasi dan bandingkan di cahaya alami.',
  }[quiz.minutes], true, quiz.minutes === 'flexible' ? 'Sedang' : 'Ringan');
  const angular = option('Bingkai bersudut', 'Garis lurus memberi kesan lebih terstruktur.', 'Coba bingkai persegi lembut; cek agar gagang tidak menekan pelipis.', quiz.presentation === 'structured');
  const rounded = option('Bingkai membulat', 'Lengkungan memberi kesan lebih lembut.', 'Coba bingkai oval tipis; cek posisi bridge tanpa melorot.', quiz.presentation === 'soft');
  const useGeometry = !quiz.presentation && shape && shape !== 'oval';
  const eyewear = quiz.presentation === 'structured' || useGeometry && (shape === 'round' || shape === 'heart') ? [angular, rounded] : [rounded, angular];
  if (useGeometry) eyewear[0] = { ...eyewear[0], reason: `${eyewear[0].reason} Urutan eksplorasi mengikuti estimasi proporsi 2D yang belum tervalidasi.`, source: 'Estimasi tentatif' };
  const first = { hair: 'hairstyle', outfit: 'outfit', routine: 'grooming', explore: 'hairstyle' }[quiz.goal ?? 'explore'] as Category;
  return {
    status: 'partial' as const, measurements: vision.measurements,
    // Visibility confirmation is self-reported, not model validation; no photo-based styling claim until holdout passes.
    shape,
    lighting: vision.estimates.lighting,
    color: { status: 'withheld' as const, palette, source: prefs.palette || quiz.palette === 'neutral' ? 'Preferensi' : 'Umum' },
    interpretation: { status: 'blocked' as const },
    priority: [first, ...categories.filter(category => category !== first)],
    outfit: garments,
    recommendations: { hairstyle: hair, eyewear, outfit, grooming },
  };
}
