import {z} from 'zod';

const frequency = ['Setiap hari','Sesekali','Tidak'] as const;
export const options = {
  gender:['Pria','Wanita','Lainnya','Memilih tidak menjawab'], hijab:['Ya','Tidak','Tergantung aktivitas'],
  texture:['Lurus','Bergelombang','Keriting','Keriting rapat','Tidak tahu'], density:['Tipis','Sedang','Tebal','Tidak tahu'],
  length:['Pendek','Sebahu','Panjang','Tidak terlihat'], coverage:['Seperti foto','Menutup dada','Menutup pinggul'],
  glasses:frequency, beard:['Kumis','Janggut','Keduanya','Tidak'], makeup:frequency,
  job:['Mahasiswa','Pekerja kantoran','Pekerja lapangan','Wirausaha','Freelancer','Mengurus rumah tangga','Lainnya'],
  environment:['Indoor ber-AC','Indoor tanpa AC','Outdoor','Kombinasi indoor dan outdoor'],
  dress:['Seragam','Formal','Semi-formal','Kasual','Bebas'], activity:['Lebih banyak duduk','Cukup aktif','Sangat aktif'],
  time:['Kurang dari 5 menit','5–15 menit','15–30 menit','Lebih dari 30 menit'],
} as const;
type Choice = keyof typeof options;
const choices = Object.fromEntries(Object.entries(options).map(([key,values])=>[key,z.enum(values).optional()])) as unknown as {[K in Choice]:z.ZodOptional<z.ZodType<typeof options[K][number]>>};
const draftSchema=z.strictObject({...choices,age:z.int().min(18).max(125).optional(),height:z.number().positive().max(300).optional(),weight:z.number().positive().max(700).optional(),limits:z.string().trim().max(240).optional()});
export type Intake=z.infer<typeof draftSchema>;
export const bare=(p:Intake)=>p.hijab==='Tidak'||p.gender==='Pria';
export const covered=(p:Intake)=>p.hijab==='Ya'||p.hijab==='Tergantung aktivitas';
export const eyewear=(p:Intake)=>!!p.glasses&&p.glasses!=='Tidak'&&!/(tanpa|hindari|tidak (?:mau|pakai|ingin)) kacamata/i.test(p.limits??'');
export function normalizeIntake(input:Intake){
  const p={...input};
  if(p.gender==='Pria') delete p.hijab;
  if(covered(p)){delete p.texture;delete p.length;delete p.density;} else delete p.coverage;
  if(p.length==='Tidak terlihat'){delete p.texture;delete p.density;}
  if(p.gender==='Pria') delete p.makeup;
  if(p.gender==='Wanita') delete p.beard;
  return p;
}
export const intakeSchema=draftSchema.refine(p=>Object.keys(p).length===Object.keys(normalizeIntake(p)).length);
export const evidenceSchema=z.strictObject({shape:z.enum(['oval','round','square','oblong','heart','diamond']).nullable(),lighting:z.enum(['uneven','clipped','unverified'])});
export type Evidence=z.infer<typeof evidenceSchema>;
const text=z.string().trim().min(3).max(450);
const notes=z.array(text).max(6);
const advice={name:text,why:text,how:text,alternative:text,brief:text};
// Optional so archived guides stay valid. 'keep' = what the photo already shows suits the user.
const action=z.enum(['keep','change']).optional();
const frame=z.strictObject({...advice,action});
const head=z.strictObject({...advice,action,fit:text,minutes:z.int().positive().max(90),maintenance:text,instructions:text});
const look=z.strictObject({...advice,top:text,bottom:text,outer:text.nullable(),shoes:text,accessories:text,colors:text,fit:text,fabric:text,weather:text});
export const guideSchema=z.strictObject({
  summary:text,changes:z.array(text).length(3),observed:notes,estimates:notes,unknown:notes.min(1),
  face:text,colors:z.array(z.strictObject({name:text,hex:z.string().regex(/^#[a-fA-F0-9]{6}$/)})).length(3),colorTip:text,
  headType:z.enum(['hair','hijab','none']),heads:z.array(head).max(3),eyewear:frame.nullable(),eyewearAlternatives:z.array(frame).length(2).optional(),
  looks:z.array(look).length(3),grooming:z.strictObject(advice),plan:z.strictObject({today:text,week:text,month:text})
});
export type Guide=z.infer<typeof guideSchema>;
export const slotSchema=z.enum(['head','eyewear','outfit','glow','future10','future20']);
export type Slot=z.infer<typeof slotSchema>;
export const studioImageLimit=5, mockStudioImageLimit=9;
export const keyFor=(slot:Slot,head=0,look=0,frame=0)=>`${slot}:${head}:${look}:${frame}`;
export function visualChoice(slot:Slot,head=0,look=0,frame=0){
  return {slot,head:slot==='head'||slot==='glow'?head:0,look:slot==='outfit'||slot==='glow'?look:0,frame:slot==='eyewear'||slot==='glow'?frame:0};
}
export type VisualChoice=ReturnType<typeof visualChoice>;
