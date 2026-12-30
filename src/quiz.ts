import { z } from 'zod';

export const quizSchema = z.strictObject({
  goal: z.enum(['hair', 'outfit', 'routine', 'explore']).optional(),
  age: z.enum(['18-24', '25-34', '35-49', '50+']).optional(),
  presentation: z.enum(['structured', 'soft', 'mixed']).optional(),
  texture: z.enum(['straight', 'wavy', 'curly', 'coily']).optional(),
  length: z.enum(['short', 'medium', 'long']).optional(),
  hairStyle: z.enum(['side-part', 'short-comma']).optional(),
  framing: z.enum(['vertical', 'soft', 'natural', 'covered']).optional(),
  context: z.enum(['casual', 'formal', 'outdoor', 'event']).optional(),
  outfitStyle: z.enum(['smart-casual', 'minimalist', 'streetwear', 'classic']).optional(),
  palette: z.enum(['warm', 'cool', 'neutral']).optional(),
  grooming: z.enum(['none', 'basic', 'styled']).optional(),
  minutes: z.enum(['quick', 'regular', 'flexible']).optional(),
  heightCm: z.number().min(30).max(300).optional(),
  weightKg: z.number().min(1).max(700).optional(),
  waistCm: z.number().min(10).max(400).optional(),
  clothingSize: z.enum(['XS','S','M','L','XL','XXL','other']).optional(),
  fit: z.enum(['slim','regular','relaxed','oversized']).optional(),
  budget: z.enum(['reuse','limited','flexible']).optional(),
  shoePreference: z.enum(['sneakers','loafers','boots','sandals']).optional(),
  materialComfort: z.enum(['breathable','soft','durable','easy-care']).optional(),
});
export type QuizAnswers = z.infer<typeof quizSchema>;
type Value = NonNullable<QuizAnswers[keyof QuizAnswers]>;

export const experimentQuestions: typeof questions = [
  { key: 'hairStyle', group: 'Rambut', title: 'Potongan mana yang ingin dicoba?', note: 'Opsional. Kecocokan tetap mengikuti tekstur dan panjang rambut.', choices: [['side-part', '60:40 Side Part + Low Taper', 'Belahan samping terstruktur', '│'], ['short-comma', 'Short Comma Hair', 'Poni pendek melengkung', '∿']] },
  { key: 'outfitStyle', group: 'Lemari', title: 'Ingin mencoba smart casual?', note: 'Opsional. Lewati jika belum punya preferensi outfit.', choices: [['smart-casual', 'Smart casual', 'Rapi tanpa terlalu formal', '◇']] },
];

export const questions: { key: keyof QuizAnswers; group: string; title: string; note: string; choices: [Value, string, string, string][] }[] = [
  { key: 'goal', group: 'Arah gaya', title: 'Mulai dari bagian mana?', note: 'Prioritas Anda menentukan bagian rekomendasi yang ditampilkan lebih dulu.', choices: [['hair', 'Segarkan rambut', 'Bingkai wajah', '≈'], ['outfit', 'Susun outfit', 'Kombinasi sehari-hari', '◇'], ['routine', 'Ringkas rutinitas', 'Grooming praktis', '◷'], ['explore', 'Jelajahi semua', 'Mulai tanpa prioritas', '✦']] },
  { key: 'age', group: 'Arah gaya', title: 'Berapa rentang usia Anda?', note: 'Opsional. Usia tidak ditebak dari foto atau dipakai untuk menilai penampilan.', choices: [['18-24', '18–24', 'Tahun', '01'], ['25-34', '25–34', 'Tahun', '02'], ['35-49', '35–49', 'Tahun', '03'], ['50+', '50+', 'Tahun', '04']] },
  { key: 'presentation', group: 'Arah gaya', title: 'Garis seperti apa yang Anda suka?', note: 'Pilih nuansa yang ingin dicoba, bukan label identitas.', choices: [['structured', 'Tegas', 'Garis rapi dan bersudut', '◇'], ['soft', 'Lembut', 'Kontur luwes dan membulat', '○'], ['mixed', 'Fleksibel', 'Campuran tegas dan lembut', '◒']] },
  { key: 'texture', group: 'Rambut', title: 'Apa tekstur alami rambut Anda?', note: 'Tekstur membantu memilih teknik penataan yang realistis.', choices: [['straight', 'Lurus', 'Jatuh tanpa gelombang', '│'], ['wavy', 'Bergelombang', 'Pola S longgar', '∿'], ['curly', 'Ikal', 'Bentuk spiral', '◎'], ['coily', 'Keriting rapat', 'Tekstur dengan lilitan rapat', '◉']] },
  { key: 'length', group: 'Rambut', title: 'Seberapa panjang rambut Anda?', note: 'Rekomendasi bisa dicoba tanpa harus memotong rambut.', choices: [['short', 'Pendek', 'Di atas telinga', '▂'], ['medium', 'Sedang', 'Telinga hingga bahu', '▅'], ['long', 'Panjang', 'Di bawah bahu', '█']] },
  { key: 'framing', group: 'Rambut', title: 'Bingkai wajah mana yang menarik?', note: 'Ini tentang gaya yang ingin Anda coba.', choices: [['vertical', 'Volume atas', 'Lebih banyak tinggi', '↑'], ['soft', 'Bingkai lembut', 'Helai jatuh di sisi wajah', '≈'], ['natural', 'Belahan natural', 'Ikuti arah tumbuh', '│'], ['covered', 'Penutup kepala', 'Fokus lipatan dan siluet', '◒']] },
  { key: 'context', group: 'Lemari', title: 'Untuk situasi apa outfit ini?', note: 'Mulai dari pakaian yang sudah Anda miliki.', choices: [['casual', 'Kasual', 'Aktivitas harian', '◇'], ['formal', 'Formal', 'Kerja atau acara', '▣'], ['outdoor', 'Luar ruang', 'Aktivitas bergerak', '◇'], ['event', 'Acara khusus', 'Kombinasi rapi', '▣']] },
  { key: 'palette', group: 'Lemari', title: 'Warna mana yang ingin Anda coba?', note: 'Ini palet pilihan, bukan diagnosis undertone.', choices: [['warm', 'Hangat', 'Olive, terracotta, cream', '◉'], ['cool', 'Dingin', 'Slate blue, berry, chalk', '◉'], ['neutral', 'Netral', 'Navy, taupe, stone', '◉']] },
  { key: 'grooming', group: 'Rutinitas', title: 'Seperti apa kebiasaan grooming Anda?', note: 'Visora menyesuaikan langkah dengan kebiasaan Anda.', choices: [['none', 'Tanpa produk', 'Andalkan alat sederhana', '○'], ['basic', 'Dasar', 'Satu atau dua langkah', '◐'], ['styled', 'Suka bereksperimen', 'Coba berbagai teknik', '✦']] },
  { key: 'minutes', group: 'Rutinitas', title: 'Berapa waktu yang tersedia?', note: 'Pilih waktu yang sanggup Anda sisihkan pada hari biasa.', choices: [['quick', 'Hingga 5 menit', 'Cepat dan ringan', '◔'], ['regular', '5–15 menit', 'Beberapa langkah', '◑'], ['flexible', 'Lebih dari 15 menit', 'Ruang untuk mencoba', '●']] },
];
