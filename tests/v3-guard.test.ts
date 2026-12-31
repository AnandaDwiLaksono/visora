import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import type {Guide,Intake} from '../src/studio-v3.ts';

const base={name:'Rapi',why:'Nyaman saat bergerak',how:'Bentangkan bagian depan',alternative:'Lipat ke sisi lain',brief:'Gunakan tekstur matte'};
const p:Intake={hijab:'Ya',coverage:'Menutup dada',time:'Kurang dari 5 menit',glasses:'Tidak'};
const e={shape:null,lighting:'clipped'} as const;
const g:Guide={summary:'Garis ringan untuk siang hari',changes:['Lipat tepian','Pakai manset','Coba warna baru'],observed:[],unknown:['Cahaya terlalu kuat'],estimates:[],face:'Coba tepi yang lembut',colors:['Navy','Putih','Sage'].map((name,i)=>({name,hex:['#12182b','#ffffff','#c1cbb1'][i]})),colorTip:'Padukan navy dan putih',headType:'hijab',heads:['Segi empat','Khimar','Pashmina'].map(name=>({...base,name,fit:'Menutup dada',minutes:3,maintenance:'Cuci lembut',instructions:'Kunci sisi di bahu'})),looks:['Harian','Kantor','Akhir pekan'].map(name=>({...base,name,top:'Tunik putih',bottom:'Celana navy',outer:null,shoes:'Sepatu datar',accessories:'Jam kain',colors:'Navy dan putih',fit:'Lurus',fabric:'Katun',weather:'Buka manset'})),grooming:base,eyewear:null,plan:{today:'Setrika kerah',week:'Coba manset',month:'Bandingkan dua foto'}};
g.looks[0].top='Polo putih';g.looks[1].top='Kemeja navy';
test('guide rejects incompatible advice; visual binds only selected combination',async()=>{
  assert.ok(existsSync('src/guide-validation.ts'),'missing guide validation');
  const {validateGuide,imagePrompt}=await import('../src/guide-validation.ts');
  assert.deepEqual(validateGuide(g,p,e),g);
  assert.throws(()=>validateGuide({...g,heads:g.heads.slice(1)},p,e));
  assert.throws(()=>validateGuide({...g,summary:'Pakai hijab di atas dada'},p,e));
  assert.throws(()=>validateGuide({...g,estimates:['Kamu perempuan usia muda']},p,e));
  assert.throws(()=>validateGuide({...g,looks:g.looks.map(item=>({...item,name:item.name,top:'Kaus',bottom:'Chino',shoes:'Loafer'}))},p,e));
  for(const change of [{eyewear:base},{summary:'Pakai kacamata bulat'},{headType:'hair'},{summary:'Buka hijab'},{face:'Undertone kamu hangat'},{summary:'Tampilkan rambut'},{summary:'Kamu pasti beragama Islam'},{heads:g.heads.map(h=>({...h,minutes:20}))},{heads:g.heads.map(h=>({...h,name:'Instan'}))}])assert.throws(()=>validateGuide({...g,...change},p,e));
  const prompt=imagePrompt(g,p,'glow',1,2);
  for(const item of ['Khimar','Akhir pekan','Menutup dada','Tunik putih','Jam kain','Sepatu datar']) assert.ok(prompt.includes(item));
  assert.doesNotMatch(prompt,/#12182b|"palette"/);
  assert.doesNotMatch(prompt,/Segi empat|Kantor/);
  assert.throws(()=>imagePrompt(g,p,'eyewear',0,0));
  assert.throws(()=>imagePrompt(g,p,'head',9,0));
});
