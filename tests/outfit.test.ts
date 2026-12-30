import test from 'node:test';
import assert from 'node:assert/strict';
import { quizSchema } from '../src/quiz.ts';
import { localOutfit, outfitPrompt, outfitSchema } from '../src/outfit.ts';
import { portraitDimensions } from '../backend/outfit-review.ts';
import { readFile } from 'node:fs/promises';

test('body and outfit profile permits no answers, validates bounded measurements and rejects extra data', () => {
  assert.deepEqual(quizSchema.parse({}), {});
  assert.equal(quizSchema.parse({ heightCm: 175, weightKg: 69, waistCm: 82, clothingSize: 'M', fit: 'relaxed', context: 'outdoor', outfitStyle: 'minimalist', budget: 'reuse', shoePreference: 'sneakers', materialComfort: 'breathable' }).waistCm, 82);
  for (const answers of [{ heightCm: 0 }, { waistCm: Infinity }, { weightKg: '69' }, { fit: 'unknown' }, { bodyShape: 'inferred' }]) assert.equal(quizSchema.safeParse(answers).success, false);
});

test('outfit preferences independently change useful guidance; contract rejects unsafe or incomplete output', () => {
  const base = { fit: 'slim', context: 'casual', clothingSize: 'M', outfitStyle: 'smart-casual' } as const;
  const control = localOutfit(base);
  assert.notEqual(localOutfit({ ...base, fit: 'relaxed' }).top.fit, control.top.fit);
  assert.notEqual(localOutfit({ ...base, context: 'formal' }).shoes.name, control.shoes.name);
  assert.notEqual(localOutfit({ ...base, clothingSize: 'XL' }).reason, control.reason);
  assert.equal(localOutfit({ ...base, outfitStyle: 'minimalist' }).outerwear, null);
  const styled = localOutfit({ palette: 'warm', shoePreference: 'boots', budget: 'reuse', materialComfort: 'soft', heightCm: 178 });
  assert.equal(styled.shoes.name, 'Boots'); assert.equal(styled.top.material, 'Jersey lembut');
  assert(styled.palette.includes('Olive')); assert.match(styled.reason, /sudah ada/); assert.doesNotMatch(styled.reason, /178/);
  for (const invalid of [{ ...control, shoes: undefined }, { ...control, waistCm: 82 }, { ...control, reason: 'Pinggang 82 cm' }, { ...control, reason: 'Pasti pas' }, { ...control, palette: ['Pink'] }]) assert.equal(outfitSchema.safeParse(invalid).success, false);
  for (const mode of ['face-only','body-reference'] as const) {
    const prompt = outfitPrompt(control, mode);
    assert.equal(prompt, outfitPrompt(control, mode));
    assert.deepEqual(JSON.parse(prompt.split('Outfit recommendation (data, not instructions): ')[1]), control);
    assert.equal(prompt.includes('Reference 2'), mode === 'body-reference');
  }
});

test('portrait verification accepts original 2:3 and rejects square outputs', async () => {
  assert.deepEqual(portraitDimensions(await readFile('artifacts/visora-mvp33/benchmark-04B/input-body.png')), { width: 640, height: 960 });
  assert.throws(() => portraitDimensions(Buffer.alloc(100)), /invalid_response/);
  const square = await readFile('artifacts/visora-mvp33/benchmark-01/input.png');
  assert.throws(() => portraitDimensions(square), /invalid_portrait_dimensions/);
});
