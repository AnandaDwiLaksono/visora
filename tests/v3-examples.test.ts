import test from 'node:test';
import assert from 'node:assert/strict';
import {examples} from '../src/studio-examples.ts';
import {covered, eyewear, intakeSchema} from '../src/studio-v3.ts';
import {localGuide} from '../src/local-guide.ts';
import {validateGuide} from '../src/guide-validation.ts';

test('summary, primary look and hairstyle reflect the actual routine, not demographics',()=>{
  const e={shape:'round',lighting:'unverified'} as const;
  const guides=Object.values(examples).map(p=>validateGuide(localGuide(p,e),p,e));
  assert.equal(new Set(guides.map(g=>g.summary)).size,8);
  assert.ok(new Set(guides.map(g=>g.heads[0]?.name)).size>=6);
  const a=localGuide(examples.A,e);
  assert.notEqual(a.heads[0].fit,localGuide(examples.A,{...e,shape:'oblong'}).heads[0].fit);
  for(const change of [{gender:'Lainnya' as const},{age:56},{height:155},{weight:89}])assert.deepEqual(localGuide({...examples.A,...change},e),a);
});

test('V3 examples exercise distinct intake branches without stale answers', () => {
  assert.deepEqual(Object.keys(examples).sort(), [...'ABCDEFGH']);
  const {A, B, C, D, E, F, G, H} = examples;
  for (const [id, profile] of Object.entries(examples)) {
    assert.deepEqual(intakeSchema.parse(profile), profile, id);
  }
  const adults = [A, B, C, D, E, F, G];
  assert.deepEqual(adults.map(p => p.age), [27, 35, 24, 29, 32, 38, 22]);
  assert.deepEqual(adults.map(p => p.gender), ['Pria', 'Pria', 'Wanita', 'Wanita', 'Wanita', 'Wanita', 'Pria']);
  for (const key of ['height', 'weight'] as const) {
    const values = adults.map(p => p[key]);
    assert.ok(values.every(v => v !== undefined) && new Set(values).size > 1, key);
  }
  assert.deepEqual(adults.filter(covered), [D, E]);
  assert.deepEqual(adults.filter(eyewear), [A, D]);
  assert.deepEqual([A.job, A.texture, A.length, A.glasses, A.environment, A.time],
    ['Pekerja kantoran', 'Bergelombang', 'Pendek', 'Setiap hari', 'Indoor ber-AC', '5–15 menit']);
  assert.deepEqual([B.job, B.texture, B.environment, B.time],
    ['Pekerja lapangan', 'Keriting', 'Outdoor', 'Kurang dari 5 menit']);
  assert.deepEqual([C.hijab, C.job, C.length, C.environment], ['Tidak', 'Mahasiswa', 'Sebahu', 'Kombinasi indoor dan outdoor']);
  assert.deepEqual([D.hijab, D.job, D.glasses, D.coverage], ['Ya', 'Pekerja kantoran', 'Setiap hari', 'Menutup dada']);
  assert.deepEqual([E.hijab, E.activity, E.environment], ['Ya', 'Sangat aktif', 'Outdoor']);
  assert.deepEqual([F.hijab, F.job, F.length, F.dress], ['Tidak', 'Pekerja kantoran', 'Pendek', 'Formal']);
  assert.deepEqual([G.job, G.texture], ['Mahasiswa', 'Lurus']);
  assert.match(G.limits ?? '', /anggaran terbatas/i);
  assert.deepEqual(H, {gender: 'Memilih tidak menjawab', age: 26, time: 'Kurang dari 5 menit', glasses: 'Tidak'});
});
