import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaults, makeReport } from '../src/report.ts';
import { localOutfit } from '../src/outfit.ts';
import { quizSchema } from '../src/quiz.ts';
import type { VisionResult } from '../src/vision-result.ts';

const vision: VisionResult = { measurements: null, estimates: { shape: null, lighting: 'unverified' } };

test('quiz accepts optional answers, rejects out-of-catalog input', () => {
  assert.deepEqual(quizSchema.parse({}), {});
  assert.equal(quizSchema.safeParse({ age: '28', minutes: 'soon' }).success, false);
  assert.equal(quizSchema.safeParse({ photo: 'data:image/png' }).success, false);
});

test('quiz context changes recommendation order and practical steps, not photo facts', () => {
  const base = makeReport(vision, defaults, false);
  const tailored = makeReport(vision, defaults, false, { goal: 'outfit', age: '18-24', presentation: 'structured', texture: 'curly', length: 'long', framing: 'soft', context: 'formal', palette: 'cool', grooming: 'none', minutes: 'quick' });
  assert.equal(tailored.priority[0], 'outfit');
  assert.match(tailored.recommendations.hairstyle[0].step, /ikal/i);
  assert.match(tailored.recommendations.outfit[0].step, /blazer/i);
  assert.match(tailored.recommendations.grooming[1].step, /5 menit/);
  assert.equal(tailored.color.status, 'withheld');
  assert.equal(tailored.color.palette[0][0], 'Slate blue');
  assert.equal(tailored.measurements, null);
  assert.notDeepEqual(base.recommendations.eyewear, tailored.recommendations.eyewear);
});

test('confirmed stable geometry informs styling without overriding preferences', () => {
  const fixture = (shape: 'round' | 'oblong'): VisionResult => ({ measurements: { method: 'tfjs-mesh-2d-v1', ovalToCheek: shape === 'round' ? 1.1 : 1.7, jawToCheek: .85 }, estimates: { shape, lighting: 'unverified' } });
  const round = makeReport(fixture('round'), defaults, true);
  const oblong = makeReport(fixture('oblong'), defaults, true);
  assert.notEqual(round.recommendations.hairstyle[0].title, oblong.recommendations.hairstyle[0].title);
  assert.notEqual(round.recommendations.eyewear[0].title, oblong.recommendations.eyewear[0].title);
  assert.equal(round.recommendations.hairstyle[0].source, 'Estimasi tentatif');
  assert.deepEqual(makeReport(fixture('round'), defaults, false).recommendations, makeReport(fixture('oblong'), defaults, false).recommendations);
  assert.equal(makeReport(fixture('round'), defaults, true, {framing:'soft'}).recommendations.hairstyle[0].source, 'Preferensi');
  assert.deepEqual(makeReport({...fixture('round'), measurements: null}, defaults, true).recommendations, makeReport(vision, defaults, false).recommendations);
  assert.equal(round.color.status, 'withheld');
});
test('outfit summary follows the actual garment selection', () => {
  const minimal = { goal: 'outfit', context: 'formal', outfitStyle: 'minimalist', palette: 'cool' } as const;
  const noLayer = localOutfit(minimal);
  assert.equal(noLayer.outerwear, null);
  const summary = makeReport(vision, defaults, false, minimal).recommendations.outfit[0];
  assert.equal(summary.title, noLayer.title);
  assert.match(summary.step, /Kemeja polos .*Celana bahan/i);
  assert.doesNotMatch(summary.step, /blazer|luaran/i);
  const streetwear = { ...minimal, outfitStyle: 'streetwear', context: 'casual' } as const;
  assert.match(makeReport(vision, defaults, false, streetwear).recommendations.outfit[0].step, /Jaket ringan/i);
});
