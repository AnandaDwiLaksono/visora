import { z } from 'zod';

type Question = { label:string; options:readonly string[]; multi?:number; hint?:string };
const ask = (label:string, options:string, multi?:number, hint?:string):Question => ({label,options:options.split('|'),multi,hint});
export const swatches:Record<string,string> = {Navy:'#303f60',Krem:'#f4e6c9',Taupe:'#97857a','Dusty pink':'#d9a6b3',Lavender:'#c7bfea',Sage:'#acc3ae',Olive:'#727946',Terakota:'#b75d40',Cokelat:'#765343',Grafit:'#424957',Putih:'#f6f7f5',Hitam:'#232329','Biru es':'#c1deef',Beri:'#994969',Kobalt:'#305cc1',Koral:'#e06255',Teal:'#167873'};
const colors = Object.keys(swatches).join('|');
const lengths='Pendek|Sebahu|Panjang';
const tops='Kemeja|Blus|Kaus|Tunik|Dress';
const shoes='Sneakers|Loafers|Derby|Sandal|Flat shoes';
const layers='Blazer|Kardigan|Jaket ringan';
const items=`${tops}|Rok|Celana|${layers}|${shoes}`;
const catalog = {
  gender:ask('Gender Anda (opsional)','Pria|Wanita|Lainnya|Memilih tidak menjawab',undefined,'Hanya untuk ringkasan profil di perangkat. Tidak menentukan gaya, tidak dikirim ke AI.'),
  expression:ask('Kesan yang ingin Anda tampilkan','Maskulin|Feminin|Netral|Kombinasi|Terbuka'),
  head:ask('Bagaimana bagian kepala ditampilkan?','Rambut terlihat|Hijab|Tergantung aktivitas|Seperti foto|Lainnya',undefined,'Pilih rambut terlihat hanya untuk foto dengan rambut terbuka. Untuk aktivitas berbeda, panduan hijab tetap menjaga penutup pada foto.'),
  goals:ask('Apa yang ingin Anda tingkatkan?','Rambut|Hijab|Warna|Kacamata|Outfit|Profesional|Lebih segar|Lebih rapi|Percaya diri|Gaya personal|Future Look',3,'Pilihan pertama menjadi prioritas. Pilih tampilan kepala yang sesuai untuk saran rambut atau hijab.'),
  occasion:ask('Aktivitas utama','Kuliah|Kantor|Lapangan|Harian|Bisnis|Acara formal|Hangout|Kencan|Olahraga|Acara khusus|Lainnya'),
  styles:ask('Gaya yang disukai','Kasual|Smart casual|Formal|Business casual|Minimalis|Klasik|Elegan|Streetwear|Sporty|Korean style|Modest|Edgy',2,'Smart casual: santai tetapi rapi. Modest: siluet tertutup. Edgy: aksen kontras.'),
  length:ask('Panjang saat ini',lengths), target:ask('Panjang tujuan',`${lengths}|Pertahankan`),
  texture:ask('Tekstur alami','Lurus|Bergelombang|Keriting|Keriting rapat|Tidak yakin'),
  hair:ask('Bentuk yang disukai','Belahan 60:40|Comma hair|Layer lembut|Poni tirai|Ikuti arah tumbuh'),
  hairAvoid:ask('Yang ingin dihindari','Memotong|Poni|Belahan samping',3),
  veil:ask('Bentuk hijab','Segi empat|Pashmina|Instan|Khimar|Sport hijab'),
  drape:ask('Panjang penutup','Menutup leher|Menutup dada|Lebih panjang|Seperti foto'),
  fabric:ask('Bahan hijab','Voal|Katun|Jersey|Ceruty|Satin'), pattern:ask('Motif hijab','Polos|Motif kecil|Geometris'),
  coverage:ask('Panjang pakaian','Seperti foto|Lengan panjang dan bawahan panjang|Menutup pinggul|Potongan bebas'),
  fit:ask('Potongan','Slim|Regular|Relaxed|Oversized|Loose',undefined,'Dari mengikuti badan (slim) hingga longgar (loose).'),
  top:ask('Atasan atau terusan', tops), bottom:ask('Bawahan','Celana panjang|Celana lebar|Rok panjang'),
  layer:ask('Luaran',`Tanpa luaran|${layers}`), shoes:ask('Alas kaki',shoes),
  avoid:ask('Item yang harus dihindari',items,4),
  comfort:ask('Kenyamanan utama','Sejuk|Lembut|Mudah dirawat|Tahan gesekan'),
  size:ask('Ukuran acuan (lokal saja)','XS|S|M|L|XL|XXL|3XL+'),
  palette:ask('Nuansa warna','Netral|Pastel|Earth tone|Monokrom|Hangat|Dingin|Berani|Lembut'),
  favorite:ask('Warna favorit',colors), reject:ask('Hindari warna ini',colors,3),
  glasses:ask('Kacamata dalam tampilan ini','Harian|Untuk gaya|Tidak|Seperti foto'),
  frame:ask('Bentuk bingkai','Persegi lembut|Bulat|Oval|Cat eye|Aviator'),
  thickness:ask('Ketebalan bingkai','Tipis|Sedang|Tebal'), frameColor:ask('Warna bingkai',colors),
  accessory:ask('Aksesori','Tanpa aksesori|Jam tangan|Tas selempang|Bros'),
  care:ask('Rutinitas yang diminati','Perawatan pakaian|Alis|Janggut atau kumis|Rutinitas sederhana',2),
  makeup:ask('Makeup','Tanpa makeup|Natural|Harian|Soft glam|Formal|Terbuka'),
  time:ask('Waktu menata diri','<5 menit|5–10 menit|10–20 menit|>20 menit'),
};
export type Field = keyof typeof catalog;
export type Profile = Partial<Record<Field,string[]>>;
export const fields: Record<Field,Question> = catalog;
export const profileSchema = z.strictObject(Object.fromEntries(Object.entries(fields).map(([key,q])=>[key,
  z.array(z.enum(q.options)).min(1).max(q.multi ?? 1).refine(list=>new Set(list).size===list.length).optional()
]))) as z.ZodType<Profile>;

export function pages(p:Profile) {
  const result:{title:string; note:string; keys:Field[]}[]=[];
  const add=(title:string,note:string,...keys:Field[])=>result.push({title,note,keys});
  add('Gaya Anda, pilihan Anda','Semua jawaban opsional. Kosongkan jika belum tahu.','gender','expression','head');
  add('Tentukan prioritas','Pilih sesuai kebutuhan saat ini, bukan apa yang biasanya Anda pakai.','goals','occasion','styles');
  if (p.head?.[0]==='Rambut terlihat') add('Rambut yang mudah ditata','Tanpa pewarnaan atau perubahan permanen secara otomatis.','length','target','texture','hair','hairAvoid');
  if (['Hijab','Tergantung aktivitas'].includes(p.head?.[0] ?? '')) add('Hijab untuk aktivitas Anda','Tidak perlu melepas hijab. Jika ragu, panjang mengikuti foto.','veil','drape','fabric','pattern');
  add('Pilih siluet','Mulai dari kenyamanan. Detail pakaian bisa dilewati.','coverage','fit','comfort','avoid');
  if (p.goals?.includes('Outfit') || p.goals?.includes('Profesional') || p.styles?.length || p.fit || p.coverage || p.avoid) {
    const details:Field[]=['top']; if(p.top?.[0]!=='Dress') details.push('bottom');
    add('Lengkapi kombinasi','Gunakan isi lemari Anda. Ukuran hanya acuan, bukan hasil pengukuran.',...details,'layer','shoes','size');
  }
  add('Warna untuk dicoba','Preferensi Anda, bukan penentuan undertone dari foto.','palette','favorite','reject');
  add('Bingkai dan aksesori','Pilih Tidak bila tidak ingin saran kacamata.','glasses',...(['Harian','Untuk gaya'].includes(p.glasses?.[0] ?? '') ? ['frame','thickness','frameColor'] as const : []),'accessory');
  add('Rutinitas sehari-hari','Pilih hanya yang Anda minati. Makeup tidak ditambahkan secara otomatis.','time','care','makeup');
  return result;
}
export function normalize(input:Profile):Profile {
  const p = profileSchema.parse(Object.fromEntries(Object.entries(input).filter(([,v])=>v?.length!==0)));
  const visible = new Set(pages(p).flatMap(page=>page.keys));
  for (const key of Object.keys(p) as Field[]) if (!visible.has(key)) delete p[key];
  if (p.goals) {
    p.goals=p.goals.filter(goal=>goal==='Rambut'?visible.has('hair'):goal==='Hijab'?visible.has('veil'):true);
    if (!p.goals.length) delete p.goals;
  }
  return p;
}
export function conflicts(p:Profile) {
  const issues:string[]=[];
  for (const key of ['top','bottom','layer','shoes'] as const) if(p.avoid?.some(item=>p[key]?.[0].startsWith(item))) issues.push(`${p[key]?.[0]} juga ingin dihindari. Ubah salah satu pilihan pakaian.`);
  if(p.avoid?.includes('Celana') && p.avoid.includes('Rok') && p.top?.[0]!=='Dress' && (p.top || p.avoid.includes('Dress'))) issues.push('Pilih dress atau izinkan salah satu bawahan.');
  if (p.reject?.some(color=>color===p.favorite?.[0] || color===p.frameColor?.[0])) issues.push('Warna favorit atau bingkai juga dihindari. Pilih warna lain.');
  if (p.hairAvoid?.includes('Poni') && ['Comma hair','Poni tirai'].includes(p.hair?.[0] ?? '')) issues.push('Gaya ini memakai poni. Ubah gaya atau batasan poni.');
  if (p.hairAvoid?.includes('Memotong') && ['Layer lembut','Poni tirai'].includes(p.hair?.[0] ?? '')) issues.push('Layer atau poni baru perlu dipotong. Pilih penataan tanpa potong atau ubah batasannya.');
  if (p.hairAvoid?.includes('Belahan samping') && ['Belahan 60:40','Comma hair'].includes(p.hair?.[0] ?? '')) issues.push('Gaya ini memakai belahan samping. Pilih bentuk lain atau ubah batasan belahan.');
  if (p.glasses?.[0]==='Tidak' && p.goals?.includes('Kacamata')) issues.push('Hapus tujuan kacamata atau pilih penggunaan kacamata.');
  if (p.hairAvoid?.includes('Memotong') && p.target && p.target[0]!=='Pertahankan' && (!p.length || lengths.indexOf(p.target[0])<lengths.indexOf(p.length[0]))) issues.push('Untuk menghindari potong, isi panjang saat ini atau pilih pertahankan.');
  return issues;
}
