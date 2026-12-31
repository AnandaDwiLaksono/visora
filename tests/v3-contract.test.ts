import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';

test('V3 rejects minors, extraneous styling answers and stale branches',async()=>{
  assert.ok(existsSync('src/studio-v3.ts'), 'missing adult intake');
  const {intakeSchema,normalizeIntake}=await import('../src/studio-v3.ts');
  assert.ok(!intakeSchema.safeParse({age:17}).success);
  assert.ok(!intakeSchema.safeParse({hairStyle:'Side part'}).success);
  assert.ok(!intakeSchema.safeParse({hijab:'Ya',texture:'Lurus'}).success);
  assert.deepEqual(normalizeIntake({hijab:'Ya',texture:'Lurus',length:'Pendek'}),{hijab:'Ya'});
  assert.deepEqual(normalizeIntake({gender:'Pria',hijab:'Tidak',coverage:'Menutup dada',makeup:'Sesekali'}),{gender:'Pria',hijab:'Tidak'});
});
