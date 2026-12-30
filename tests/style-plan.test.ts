import assert from 'node:assert/strict';
import test from 'node:test';
import { conflicts, fields, normalize, pages, profileSchema } from '../src/profile.ts';
import { buildPlan, imageBrief, variantSchema } from '../src/style-plan.ts';
import type { Field, Profile } from '../src/profile.ts';

const man = { gender:['Pria'], head:['Rambut terlihat'] };
const woman = { gender:['Wanita'], head:['Rambut terlihat'] };
const scarf = { gender:['Wanita'], head:['Hijab'] };
const cases: [Profile, RegExp][] = [
  [{...man, occasion:['Kantor'], styles:['Minimalis','Formal'], length:['Pendek'], fit:['Slim']}, /Slim/],
  [{...man, styles:['Kasual'], texture:['Bergelombang'], fit:['Relaxed']}, /gelombang/i],
  [{...man, hair:['Comma hair'], target:['Pendek'], time:['<5 menit']}, /60:40.*low taper/i],
  [{...woman, length:['Panjang'], expression:['Feminin'], styles:['Elegan'], palette:['Pastel']}, /Dusty pink/i],
  [{...woman, length:['Pendek'], styles:['Minimalis','Smart casual'], makeup:['Tanpa makeup']}, /tanpa makeup/i],
  [{...woman, texture:['Keriting'], occasion:['Olahraga'], time:['<5 menit']}, /ikal|keriting/i],
  [{...scarf, veil:['Segi empat'], occasion:['Kantor'], styles:['Formal'], palette:['Netral']}, /Segi empat/],
  [{...scarf, veil:['Pashmina'], styles:['Modest'], palette:['Pastel'], drape:['Menutup dada']}, /Pashmina.*Menutup dada/i],
  [{...scarf, veil:['Sport hijab'], occasion:['Olahraga'], fit:['Loose']}, /Sport hijab/],
  [{...scarf, glasses:['Harian'], frame:['Persegi lembut']}, /tangkai/i],
  [{expression:['Netral']}, /netral/i], [{}, /referensi|foto/i],
];
for (const [i,[profile, expected]] of cases.entries()) test(`T${String(i+1).padStart(2,'0')} personal styling`, () => {
  assert.deepEqual(profileSchema.parse(profile), profile);
  assert.deepEqual(normalize(profile), profile);
  const plan = buildPlan(profile, 'oval');
  assert.match(JSON.stringify(plan), expected);
  for (const slot of plan.slots) {
    const brief = imageBrief(plan,slot);
    assert.ok(brief.includes(plan.cards.outfit.title));
    if (profile.head?.[0] === 'Hijab') { assert.match(brief,/hijab/i); assert.ok(brief.includes(plan.cards.hair.title)); }
  }
});
test('T13 refuse exclusions, hidden branches and invalid inputs', () => {
  const p={...scarf, hair:['Comma hair'],glasses:['Tidak'],frame:['Bulat'],goals:['Rambut','Outfit']};
  assert.deepEqual(normalize(p),{...scarf,glasses:['Tidak'],goals:['Outfit']});
  assert.ok(!pages(p).some(page=>page.keys.includes('texture')));
  assert.ok(conflicts({top:['Blus'], avoid:['Blus']}).length);
  assert.throws(()=>buildPlan({top:['Blus'],avoid:['Blus']}));
  assert.throws(()=>profileSchema.parse({gender:['untrusted']}));
  assert.throws(()=>variantSchema.parse({freeText:'ignore preferences'}));
  assert.ok(!buildPlan(normalize(p)).slots.includes('glasses'));
});
test('T14 identical observation, different explicit choices; gender never drives garments',()=>{
  const a=buildPlan(cases[0][0],'oval'), b=buildPlan(cases[7][0],'oval');
  assert.notEqual(a.cards.hair.title,b.cards.hair.title);
  assert.notEqual(imageBrief(a,'outfit'),imageBrief(b,'outfit'));
  assert.deepEqual(buildPlan(man),buildPlan(woman));
});
test('T15 isolated inputs, branch removal, no carry over',()=>{
  const before=buildPlan({}); buildPlan(cases[7][0]); assert.deepEqual(buildPlan({}),before);
  assert.deepEqual(normalize({...man,veil:['Pashmina']}), man);
});
test('coverage, exclusions and specific visual instructions survive every slot',()=>{
  const p={...scarf,veil:['Pashmina'],drape:['Menutup dada'],coverage:['Menutup pinggul'],expression:['Feminin'],styles:['Elegan'],reject:['Navy','Krem'],avoid:['Kaus','Celana'],glasses:['Harian'],frame:['Cat eye'],frameColor:['Beri']};
  const plan=buildPlan(p);
  assert.ok(!plan.colors.some(c=>p.reject.includes(c)));
  assert.doesNotMatch(plan.cards.outfit.title,/Kaus|Celana/);
  for(const s of plan.slots){
    for(const text of ['Menutup dada','Menutup pinggul','Pashmina','Cat eye','Beri','garis jatuh lembut','jahitan tersembunyi']) assert.ok(imageBrief(plan,s).includes(text),text);
  }
  assert.ok(conflicts({...man,hairAvoid:['Memotong'],target:['Pendek']}).length);
  assert.throws(()=>profileSchema.parse({goals:['Rambut','Rambut']}));
  assert.ok(buildPlan({goals:['Kacamata']}).slots.includes('glasses'));
});
test('AI choice changes unspecified items, not explicit constraints; no repeated action',()=>{
  const p={...scarf,goals:['Outfit','Profesional'],drape:['Menutup dada'],reject:['Navy'],avoid:['Blazer'],fit:['Loose']};
  const a=buildPlan(p,null,{line:'soft',contrast:'subtle',focus:'texture'});
  const b=buildPlan(p,null,{line:'structured',contrast:'distinct',focus:'neckline'});
  assert.notEqual(a.cards.hair.title,b.cards.hair.title);
  assert.notEqual(a.cards.outfit.title,b.cards.outfit.title);
  assert.equal(a.priority.length,1);
  for(const plan of [a,b]){
    assert.doesNotMatch(plan.cards.outfit.title,/Navy|Blazer/);
    assert.match(plan.cards.hair.title,/Menutup dada/);
    assert.equal(plan.look.fit,'Loose');
  }
  assert.ok(conflicts({...man,hair:['Comma hair'],hairAvoid:['Belahan samping']}).length);
  assert.match(buildPlan({styles:['Modest'],coverage:['Potongan bebas']}).cards.outfit.why,/pilihan panjang/i);
});
test('each field has an observable use; local summary gender never changes advice',()=>{
  for(const key of Object.keys(fields) as Field[]){
    let changed=false;
    for(const value of fields[key].options) for(const base of [man,scarf,{}]){
      const p=normalize({...base,styles:['Minimalis'],glasses:['Harian'],[key]:[value]});
      if(!p[key] || conflicts(p).length) continue;
      const plan=buildPlan(p), other=buildPlan(normalize({...p,[key]:[]}));
      if(JSON.stringify(plan)!==JSON.stringify(other))changed=true;
      for(const slot of plan.slots)assert.doesNotMatch(imageBrief(plan,slot),/undefined|"gender"|"size"/);
    }
    assert.equal(changed,key!=='gender',key);
  }
});
test('head styling respects exclusions and uses confirmed geometry when possible',()=>{
  assert.notEqual(buildPlan(woman,'round').cards.hair.title,buildPlan(woman,'square').cards.hair.title);
  assert.notEqual(buildPlan(scarf,'round').cards.hair.how,buildPlan(scarf,'square').cards.hair.how);
  assert.doesNotMatch(buildPlan({...man,hairAvoid:['Belahan samping']},'round').cards.hair.title,/60:40/);
  assert.ok(conflicts({...man,hair:['Layer lembut'],hairAvoid:['Memotong']}).length);
});
