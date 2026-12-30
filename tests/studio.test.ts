import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan,imageBrief} from '../src/style-plan.ts';
import {normalize,pages} from '../src/profile.ts';

const a={gender:['Pria'],head:['Rambut terlihat'],goals:['Rambut'],occasion:['Kantor'],glasses:['Harian'],length:['Pendek'],texture:['Bergelombang'],hair:['Belahan 60:40'],hairAvoid:['Poni'],styles:['Elegan','Minimalis'],favorite:['Navy'],time:['5–10 menit']};
const b={gender:['Wanita'],head:['Rambut terlihat'],length:['Sebahu'],hairAvoid:['Memotong'],makeup:['Tanpa makeup']};
test('A: waktu mengubah teknik rambut dan tugas, bukan label',()=>{
  const fast=buildPlan({...a,time:['<5 menit']}).cards, slow=buildPlan({...a,time:['>20 menit']}).cards;
  for(const key of ['hair','grooming'] as const){
    assert.doesNotMatch(fast[key].how,/difuser|per bagian/i);
    assert.match(slow[key].how,/difuser|per bagian/i);
  }
  const normal=buildPlan(a).cards;
  assert.match(normal.hair.how,/dahi terbuka/);assert.match(normal.hair.how,/gagang/);
  assert.match(normal.hair.alternative,/comma hair/i);
  assert.doesNotMatch(JSON.stringify(normal),/dusty pink|teal|kobalt/i);
});
test('B: tutorial sebahu, bukan label panjang, salon atau makeup',()=>{
  const {hair,grooming}=buildPlan(b).cards;
  assert.doesNotMatch([hair.title,hair.how,hair.alternative,hair.caution,grooming.title,grooming.how].join(' '),/Ikuti arah tumbuh · Sebahu|salon|barber|pangkas|potong|warnai|makeup/i);
  assert.match(hair.how,/ikat.*tengkuk/i);
  assert.doesNotMatch(buildPlan({...b,length:['Pendek']}).cards.hair.how,/ikat/i);
});
test('C: gerak dan cakupan di setiap brief, termasuk setelah ganti cabang',()=>{
  const c=normalize({...a,head:['Hijab'],goals:['Hijab'],occasion:['Olahraga'],drape:['Menutup dada'],coverage:['Menutup pinggul']});
  assert.ok(!c.hair && !c.hairAvoid);const plan=buildPlan(c);
  assert.match(plan.cards.hair.how,/pengait|magnet/i);assert.match(plan.cards.hair.how,/angkat|bungkuk/i);
  for(const s of plan.slots)assert.match(imageBrief(plan,s),/Menutup dada.*Menutup pinggul/);
});
test('D: tiga menit, tanpa bingkai; kuis tetap tiga langkah',()=>{
  for(const p of [a,b,{}, {glasses:['Tidak'],time:['<5 menit']}])assert.equal(pages(p).length,3);
  const d=buildPlan({glasses:['Tidak'],time:['<5 menit']});assert.equal(d.glasses,false);
  assert.match(d.cards.grooming.how,/detik/);assert.equal(buildPlan({}).primary,'outfit');
  assert.doesNotMatch(JSON.stringify(buildPlan({...a,layer:['Tanpa luaran']}).cards),/blazer|jaket/i);
  assert.notEqual(buildPlan(a).cards.outfit.how,buildPlan({...a,occasion:['Olahraga']}).cards.outfit.how);
});
test('Fokus kacamata dengan pilihan seperti foto tidak membuka panel kosong',()=>{
  const keep=buildPlan({goals:['Kacamata'],glasses:['Seperti foto']});
  assert.equal(keep.primary,'glasses');
  assert.match(keep.cards.glasses.how,/gagang|bingkai/);
  assert.ok(!keep.slots.includes('glasses'));
});
test('Penataan cepat tetap mengikuti pilihan belahan dan larangan potong',()=>{
  const tied=buildPlan({...b,cut:['Tidak mau potong'],hair:['Belahan 60:40'],tie:['Bisa diikat']});
  assert.equal(tied.salon,null);
  assert.match(tied.cards.hair.how,/belah/i);assert.match(tied.cards.hair.how,/ikat/i);
  const short=buildPlan({...b,length:['Pendek'],tie:['Bisa diikat']});
  assert.match(short.cards.hair.how,/jepit/i);
  assert.ok(!buildPlan({...a,cut:['Tidak mau potong']}).salon);
  assert.ok(buildPlan({...a,cut:['Boleh potong']}).salon);
});
