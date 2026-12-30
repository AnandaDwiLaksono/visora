import { z } from 'zod';
import { conflicts, normalize, swatches } from './profile.ts';
import { styling as headGuide } from './styling.ts';
import type { Field, Profile } from './profile.ts';

export type Slot = 'hair'|'glasses'|'outfit'|'future10'|'future20';
export const variantSchema = z.strictObject({
  line:z.enum(['soft','structured','natural']), contrast:z.enum(['subtle','balanced','distinct']),
  focus:z.enum(['neckline','texture','layers']),
});
export type Variant = z.infer<typeof variantSchema>;
const palettes:Record<string,string[]> = {
  Netral:['Navy','Krem','Taupe'], Pastel:['Dusty pink','Krem','Lavender'], 'Earth tone':['Olive','Krem','Cokelat'],
  Monokrom:['Grafit','Putih','Hitam'], Hangat:['Terakota','Krem','Cokelat'], Dingin:['Navy','Biru es','Beri'],
  Berani:['Kobalt','Koral','Grafit'], Lembut:['Sage','Krem','Taupe'],
};
const styleNotes:Record<string,string> = {
  Kasual:'lipat rapi tepi bawah atasan bila terlalu panjang', 'Smart casual':'padukan satu permukaan berstruktur dengan bahan santai',
  Formal:'rapikan garis bahu dan setrika lipatan', 'Business casual':'gunakan garis kerah bersih tanpa detail ramai',
  Minimalis:'ulangi satu warna tanpa logo besar', Klasik:'jaga garis vertikal tetap lurus', Elegan:'pilih bahan jatuh dengan jahitan tersembunyi',
  Streetwear:'beri ruang gerak di bahu', Sporty:'utamakan kelenturan di siku dan lutut', 'Korean style':'seimbangkan volume atas dan bawah',
  Modest:'gunakan lapisan buram hingga pergelangan', Edgy:'tambahkan satu garis tegas asimetris',
};
const situations:Record<string,string> = {
  Kuliah:'uji posisi duduk dan jangkauan saat membawa tas',Kantor:'cek kerapian kerah setelah duduk lama',Lapangan:'ikuti aturan pelindung kerja; amankan ujung kain',
  Harian:'coba berjalan dan duduk sebelum keluar',Bisnis:'cek kerapian bahu dan kerah saat duduk', 'Acara formal':'cocokkan tingkat formalitas dengan undangan',
  Hangout:'coba kombinasi yang mudah dipakai berjalan',Kencan:'gunakan tekstur nyaman dilihat dari dekat',Olahraga:'pastikan kain tidak tersangkut dan sepatu sesuai cabang olahraga',
  'Acara khusus':'ikuti aturan pakaian di undangan',Lainnya:'cek kebutuhan gerak di lokasi',
};
const intent:Record<string,string> = {Maskulin:'garis bahu tegas',Feminin:'garis jatuh lembut',Netral:'siluet lurus seimbang',Kombinasi:'struktur di bahu dengan draperi lembut',Terbuka:'satu titik fokus'};
const purpose:Record<string,string>={Profesional:'Garis yang rapi membuat tampilan siap untuk pertemuan.', 'Lebih segar':'Dekatkan aksen terang ke wajah dan bandingkan di cahaya alami.', 'Lebih rapi':'Rapikan tepi kain dan garis kerah sebelum menambah detail.', 'Percaya diri':'Mulai dari satu item yang sudah nyaman dipakai.', 'Gaya personal':'Ulangi satu detail favorit pada tiga kesempatan.'};
const card=(title:string,why:string,how:string,alternative:string,caution:string,effort='Ringan')=>({title,why,how,alternative,caution,effort});
export type Plan = ReturnType<typeof buildPlan>;
export function buildPlan(input:Profile, shape:string|null=null, variant?:Variant) {
  const p=normalize(input);
  if(conflicts(p).length) throw Error('Periksa kembali preferensi');
  const get=(k:Field,fallback='')=>p[k]?.[0] ?? fallback;
  const ai=variant && variantSchema.parse(variant);
  const line=ai?.line ?? (shape==='round'?'structured':shape==='square'?'soft':'natural');
  const contour={structured:'garis tegas',soft:'garis membulat',natural:'garis alami'}[line];
  const contrast={subtle:'kontras lembut',balanced:'kontras seimbang',distinct:'kontras tegas'}[ai?.contrast ?? 'balanced'];
  const focal={neckline:'garis kerah',texture:'tekstur kain',layers:'pertemuan warna'}[ai?.focus ?? 'texture'];
  const occasion=get('occasion','Harian'), styles=p.styles ?? [], active=['Olahraga','Lapangan'].includes(occasion) || styles.includes('Sporty');
  const formal=['Kantor','Bisnis','Acara formal'].includes(occasion) || styles.some(x=>['Formal','Business casual'].includes(x)) || p.goals?.includes('Profesional');
  const colors=[...new Set([get('favorite'), ...palettes[get('palette','Netral')], ...palettes.Monokrom,...Object.keys(swatches)])].filter(c=>c && !p.reject?.includes(c)).slice(0,3);
  const [accent,base,anchor]=colors;
  const time=get('time','5–10 menit'), quick=time==='<5 menit';
  const covered=!!p.head && ['Hijab','Tergantung aktivitas'].includes(get('head'));
  const visible=get('head')==='Rambut terlihat';
  const glasses=['Harian','Untuk gaya'].includes(get('glasses')) || (!p.glasses && !!p.goals?.includes('Kacamata'));
  const frame=get('frame',line==='structured'?'Persegi lembut':line==='soft'?'Bulat':'Oval');
  const eyewear=glasses ? `${frame} · ${get('thickness','Tipis')} · ${get('frameColor',anchor)}` : get('glasses')==='Tidak'?'Tanpa kacamata':'Pertahankan kacamata sesuai foto';
  const accessory=get('accessory','Tanpa aksesori');
  const headKind=get('veil',active?'Sport hijab':quick?'Instan':line==='soft'?'Pashmina':'Segi empat'), fabric=get('fabric',active?'Jersey':'Katun');
  const drape=get('drape','Seperti foto');
  const guide=headGuide({...p,veil:[headKind],fabric:[fabric]},covered,visible,active,line);
  const head=covered ? `${headKind} ${accent} · ${fabric} · ${get('pattern','Polos')} · ${drape}` : guide.hair.title;
  const edge={structured:'Buat tepian lurus dari pelipis ke rahang.',soft:'Bulatkan tepian di dekat pipi tanpa menarik kain.',natural:'Biarkan tepian mengikuti pipi tanpa menekan.'}[line];
  const h=guide.hair;
  const hair=card(head,h.reason,h.how+(covered?' '+edge:''),h.alternative,h.caution,time);
  const choose=(...choices:string[])=>choices.find(x=>!p.avoid?.includes(x))!;
  const preferred=get('coverage')==='Menutup pinggul'?'Tunik':active?'Kaus':styles.includes('Modest')?'Tunik':ai?.focus==='neckline'?'Kemeja':formal && line==='soft'?'Blus':formal?'Kemeja':'Kaus';
  const top=get('top',p.avoid?.includes('Celana') && p.avoid.includes('Rok')?'Dress':choose(preferred,'Kemeja','Blus','Kaus','Tunik','Dress'));
  const bottom=top==='Dress'?'':get('bottom',p.avoid?.includes('Celana')?'Rok panjang':'Celana panjang');
  const layer=get('layer',formal && !active && !quick && !p.avoid?.includes('Blazer')?'Blazer':'Tanpa luaran');
  const shoes=get('shoes',choose(formal && !active?'Loafers':'Sneakers','Sneakers','Derby','Loafers','Flat shoes','Sandal'));
  const fit=get('fit',active?'Relaxed':styles.includes('Modest')?'Loose':'Regular');
  const coverage=get('coverage',styles.includes('Modest')?'Lengan panjang dan bawahan panjang':'Seperti foto');
  const material=({Sejuk:'katun berpori', Lembut:'katun lembut', 'Mudah dirawat':'katun campuran antikusut', 'Tahan gesekan':'twill rapat'} as Record<string,string>)[get('comfort')] ?? (active?'kain cepat kering':'katun ringan');
  const outer=layer!=='Tanpa luaran';
  const topColor=outer||covered?base:accent;
  const outfitTitle=`${top} ${topColor}${bottom?' dan '+bottom.toLowerCase()+' '+anchor:''}`;
  const layers=[`${top} ${topColor} dari ${material} memberi dasar ${active?'yang nyaman bergerak':'yang bersih'}.`,
    outer?`${layer} ${accent} membingkai bahu tanpa menambah motif.`:'',
    bottom?`${bottom} ${anchor} menyeimbangkan warna atasan.`:'',`${shoes} ${anchor} menyatukan bagian bawah.`].filter(Boolean);
  const notes=styles.map(x=>x==='Modest' && p.coverage?'gunakan kain buram dengan pilihan panjang kamu':styleNotes[x]);
  const styling=`${occasion==='Harian'?'Untuk sehari-hari':`Untuk ${occasion.toLowerCase()}`}, ${notes.join(' dan ') || (active?'sisakan ruang di siku dan lutut':'utamakan satu bidang warna yang tenang')}.${p.expression?` Kesan ${get('expression').toLowerCase()}: ${intent[get('expression')]}.`:''}`;
  const outfit=card(outfitTitle,styling,
    `Pilih siluet ${fit.toLowerCase()}. ${coverage==='Seperti foto'?'Pertahankan panjang pakaian yang biasa kamu pakai':coverage}. Tes kenyamanan: ${situations[occasion]}.`,
    `Untuk suasana lebih santai, coba ${topColor===base?accent:base} sebagai warna atasan.`,
    `${active && shoes!=='Sneakers'?'Untuk olahraga atau lapangan, ganti alas kaki sesuai aturan keselamatan. ':''}${p.size?'Ukuran acuan '+get('size')+'; cek tabel merek. ':''}Bukan ukuran atau proporsi aktual dari foto.`);
  const makeup=get('makeup','Tanpa makeup');
  const {routine,salon}=guide;
  if(p.goals?.[0]==='Outfit') routine[0]=(quick?'60 detik · ':'')+`Siapkan ${outfitTitle} dan cek lipatannya.`;
  const cards={hair,outfit,glasses:card(eyewear,glasses?`Bingkai ${frame.toLowerCase()} memberi ${contour} di dekat mata. Warna ${get('frameColor',anchor)} dapat diulang pada detail pakaian.`:'Gunakan detail pakaian sebagai titik fokus.',
    glasses?`Coba bingkai sambil menoleh. ${covered?'Selipkan tangkai sebelum merapikan hijab.':'Pastikan bingkai tidak menyentuh pipi saat tersenyum.'}`:'Jika memakai bingkai, pastikan gagangnya tidak menekan pelipis saat menoleh.',
    glasses?'Bandingkan versi matte dengan bentuk yang sama.':'Pindahkan aksen ke jahitan kerah.','Ukuran dan kecocokan optik perlu diperiksa langsung.'),
    grooming:card(guide.grooming.title,guide.grooming.reason,routine.join(' '),guide.grooming.alternative,guide.grooming.caution,time),
    profile:card(colors.join(' · '),`${get('palette','Netral')} · ${contrast}.`,'Bandingkan dua kain di dekat wajah dengan pencahayaan yang sama.',`Coba ${accent} dalam porsi kecil.`, 'Eksplorasi, bukan penentuan undertone.'),
    future:card('Future Look +10 dan +20','Eksplorasi kreatif untuk orang dewasa.','Bandingkan gaya yang ingin dipertahankan.','Ubah satu detail gaya sekarang.','Bukan prediksi ilmiah.'),
  };
  const targets:Record<string,keyof typeof cards>={Rambut:'hair',Hijab:'hair',Warna:'profile',Kacamata:'glasses','Future Look':'future','Lebih segar':'profile','Lebih rapi':'grooming'};
  const goals=p.goals ?? [];
  const priority=[...new Set(goals.map(g=>targets[g] ?? 'outfit'))];
  const slots:Slot[]=['outfit'];
  if(visible||covered) slots.push('hair');
  if(glasses) slots.push('glasses');
  slots.push('future10','future20');
  return {cards,colors,slots,covered,visible,glasses,primary:priority[0] ?? (visible||covered?'hair':quick?'grooming':'outfit'),goals,priority,salon,routine,time,occasion,layers,accessory,
    advice:goals.map(g=>purpose[g]).filter(Boolean),
    look:{head,headDetail:`${hair.how} ${salon??hair.caution+' Pertahankan panjang.'}`,eyewear,accessory,outfit:`${outfitTitle} · ${layer}`,layers,layer,styling,fit,coverage,material,makeup,contour,contrast,focal,texture:get('texture','Seperti foto'),colors:colors.map(c=>[c,swatches[c]]),
      avoid:{garments:p.avoid ?? [],colors:p.reject ?? [],hair:p.hairAvoid ?? []}}};
}
export function imageBrief(plan:Plan,slot:Slot) {
  if (!plan.slots.includes(slot)) throw Error('Slot tidak tersedia');
  const framing=slot==='outfit'?'One full-length portrait, head through shoes, illustrative proportions only.':slot==='hair'?'Square head and shoulders; emphasize head styling.':slot==='glasses'?'Square portrait; show frame shape and temples clearly.':`Square creative adult illustration ${slot==='future10'?'+10':'+20'} years ahead; not a prediction.`;
  return `Edit only this consenting adult reference. ${framing} Keep facial characteristics, expression and skin tone. No text, body inference, extra people or unrequested changes. Never remove or shorten existing head covering. ${plan.covered?'Keep hijab opaque in every view; conceal hair and neck; preserve requested drape.':'Never invent hidden hair.'} Match this primary look exactly, including colors and exclusions (Indonesian): ${JSON.stringify(plan.look)}`;
}
