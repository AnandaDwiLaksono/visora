import assert from 'node:assert/strict';
import test from 'node:test';
import {localGuide} from '../src/local-guide.ts';
import {guideSchema, type Evidence, type Intake} from '../src/studio-v3.ts';

const evidence: Evidence = {shape: 'round', lighting: 'unverified'};

function guide(profile: Intake, photo = evidence) {
  return guideSchema.parse(localGuide(profile, photo));
}

test('without intake, gives three usable looks but no head or eyewear inference', async () => {
  const result = await guide({});
  assert.equal(result.headType, 'none');
  assert.deepEqual(result.heads, []);
  assert.equal(result.eyewear, null);
  assert.equal(new Set(result.looks.map(look => look.name)).size, 3);
  assert.match(result.face, /perkiraan.*bulat/i);
  const clipped = await guide({}, {...evidence, lighting: 'clipped'});
  assert.doesNotMatch(JSON.stringify(clipped), /bulat/i);
  assert.match(clipped.face, /belum.*bentuk/i);
});

const hair: Intake = {hijab: 'Tidak', length: 'Sebahu', texture: 'Lurus', density: 'Tebal', time: 'Kurang dari 5 menit'};
const headMethods = (result: Awaited<ReturnType<typeof guide>>) => result.heads.map(head => head.instructions).join(' ');

test('prep time alone changes the hair routine, attainable tools and planned practice', async () => {
  const fast = await guide(hair);
  const spare = await guide({...hair, time: '15–30 menit'});
  assert.equal(fast.headType, 'hair');
  assert.equal(fast.heads.length, 3);
  assert.ok(fast.heads.every(head => head.minutes <= 4));
  assert.ok(spare.heads.every(head => head.minutes <= 30));
  assert.match(headMethods(fast), /tanpa alat panas/i);
  assert.doesNotMatch(headMethods(fast), /pelindung panas/i);
  assert.match(headMethods(spare), /pelindung panas/i);
  assert.notEqual(fast.plan.today, spare.plan.today);
});

test('texture alone changes finishing, cutting instructions and upkeep', async () => {
  const straight = await guide(hair);
  const curly = await guide({...hair, texture: 'Keriting'});
  assert.equal(new Set(curly.heads.map(head => head.name)).size, 3);
  assert.match(headMethods(straight), /sisir/i);
  assert.match(headMethods(curly), /remas|gumpal/i);
  assert.doesNotMatch(headMethods(curly), /sisir saat kering/i);
  assert.ok(curly.heads.some(head => /menyusut/i.test(head.brief)));
  assert.notDeepEqual(curly.heads.map(head => head.maintenance), straight.heads.map(head => head.maintenance));
  assert.notDeepEqual(curly.heads.map(head => head.alternative), straight.heads.map(head => head.alternative));
});

test('glasses alone add frame fitting, change how the head is styled, and alter grooming', async () => {
  const none = await guide({...hair, glasses: 'Tidak'});
  const daily = await guide({...hair, glasses: 'Setiap hari'});
  assert.equal(none.eyewear, null);
  assert.match(daily.eyewear?.how ?? '', /pangkal hidung|batang hidung/);
  assert.match(headMethods(daily), /gagang/i);
  assert.doesNotMatch(headMethods(none), /gagang/i);
  assert.match(daily.grooming.how, /lensa/i);
  assert.equal((await guide({...hair, glasses: 'Sesekali', limits: 'tanpa kacamata'})).eyewear, null);
});

test('coverage alone lengthens all three hijab folds and changes the outfit fit check', async () => {
  const base: Intake = {hijab: 'Tergantung aktivitas', glasses: 'Sesekali', time: '5–15 menit'};
  const chest = await guide({...base, coverage: 'Menutup dada'});
  const hips = await guide({...base, coverage: 'Menutup pinggul'});
  assert.equal(hips.headType, 'hijab');
  assert.equal(hips.heads.length, 3);
  assert.equal(new Set(hips.heads.map(head => head.name)).size, 3);
  assert.ok(chest.heads.every(head => /dada/i.test(head.instructions) && !/pinggul/i.test(head.instructions)));
  assert.ok(hips.heads.every(head => /pinggul/i.test(head.instructions) && head.minutes <= 15));
  assert.match(hips.heads[0].instructions, /lipat hanya tepi atas/i);
  assert.doesNotMatch(chest.heads[0].instructions, /lipat hanya tepi atas/i);
  assert.match(hips.heads[1].brief, /ukur dari bahu/i);
  assert.ok(hips.looks.every(look => /pinggul/i.test(look.top) && /meraih/i.test(look.fit)));
  assert.match(headMethods(hips), /gagang/i);
  assert.doesNotMatch(JSON.stringify(hips), /rambut|haircut|poni|salon|barber/i);
});

const work: Intake = {job: 'Pekerja kantoran', environment: 'Indoor ber-AC', dress: 'Kasual', activity: 'Lebih banyak duduk'};

test('job alone changes work storage, footwear, and movement priority', async () => {
  const office = (await guide(work)).looks[1];
  const field = (await guide({...work, job: 'Pekerja lapangan'})).looks[1];
  assert.match(office.accessories, /dokumen|laptop/i);
  assert.match(field.accessories, /tertutup|resleting|ritsleting/i);
  assert.match(field.shoes, /APD|keselamatan/i);
  assert.notEqual(office.shoes, field.shoes);
  assert.match(field.fit, /jongkok|langkah/i);
  assert.notEqual(office.fit, field.fit);
});

test('environment alone swaps AC layers for outdoor ventilation and sun/rain preparation', async () => {
  const ac = await guide(work);
  const sun = await guide({...work, environment: 'Outdoor'});
  assert.match(ac.looks[0].outer ?? '', /kardigan|jaket|overshirt/i);
  assert.equal(sun.looks[0].outer, null);
  assert.match(ac.looks[0].weather, /AC/);
  assert.match(sun.looks[0].weather, /matahari|hujan/i);
  assert.notEqual(ac.looks[0].fabric, sun.looks[0].fabric);
  assert.notEqual(ac.looks[0].accessories, sun.looks[0].accessories);
});

test('dress alone changes work/campus garments, footwear and how to assemble the look', async () => {
  const casual = (await guide(work)).looks[1];
  const formal = (await guide({...work, dress: 'Formal'})).looks[1];
  assert.match(formal.top, /kerah/i);
  assert.match(formal.bottom, /lipit|bahan/i);
  assert.match(formal.shoes, /loafer|derby/i);
  assert.doesNotMatch(casual.shoes, /loafer|derby/i);
  assert.notEqual(casual.top, formal.top);
  assert.notEqual(casual.how, formal.how);
  const uniform = (await guide({...work, dress: 'Seragam', hijab: 'Ya', coverage: 'Menutup pinggul'})).looks[1];
  assert.match(uniform.top, /seragam.*pinggul/i);
  assert.match(uniform.shoes, /diwajibkan|aturan/i);
  assert.match(uniform.brief, /aturan|izin/i);
});

test('higher activity alone changes an off-duty look for stride, traction and secure carry', async () => {
  const seated = (await guide(work)).looks[2];
  const moving = (await guide({...work, activity: 'Sangat aktif'})).looks[2];
  assert.match(moving.bottom, /lentur|langkah/i);
  assert.match(moving.shoes, /cengkeram|traksi/i);
  assert.match(moving.accessories, /ritsleting/i);
  assert.match(moving.fit, /jongkok|langkah/i);
  assert.notEqual(seated.bottom, moving.bottom);
  assert.notEqual(seated.fit, moving.fit);
});

test('mutually exclusive and optional advice respects actual input without parroting free text', async () => {
  const privateText = 'token-contoh-jangan-salin';
  const hidden = await guide({...hair, length: 'Tidak terlihat', beard: 'Janggut', limits: privateText});
  assert.equal(hidden.headType, 'none');
  assert.deepEqual(hidden.heads, []);
  assert.match(hidden.grooming.how, /janggut/i);
  assert.doesNotMatch(JSON.stringify(hidden), /makeup|riasan|token-contoh-jangan-salin/i);
  const conditional = await guide({...hair, hijab: 'Tergantung aktivitas', makeup: 'Sesekali'});
  assert.equal(conditional.headType, 'hijab');
  assert.match(conditional.grooming.how, /riasan/i);
  assert.doesNotMatch(JSON.stringify(conditional), /rambut|salon|barber/i);
});

test('known limits stay in force across suggestions, without reflecting custom text', () => {
  const result = guide({...hair, time: 'Lebih dari 30 menit', limits: 'Tanpa alat panas, tanpa perubahan permanen; hindari bahan katun; kode rahasia ABC123'});
  assert.match(headMethods(result), /tanpa alat panas/i);
  assert.doesNotMatch(headMethods(result), /pelindung panas/i);
  assert.ok(result.heads.every(head => /tanpa memotong/i.test(head.brief)));
  assert.doesNotMatch(JSON.stringify(result), /katun|ABC123/i);
  const covered = guide({hijab: 'Ya', coverage: 'Seperti foto', activity: 'Sangat aktif', limits: 'Hindari bahan jersey'});
  assert.match(covered.heads[0].name, /instan/i);
  assert.ok(covered.heads.every(head => /foto/i.test(head.fit)));
  assert.doesNotMatch(JSON.stringify(covered), /jersey|rambut/i);
});
