import { z } from 'zod';
import type { QuizAnswers } from '../src/quiz.ts';
import type { VisionResult } from '../src/vision-result.ts';
import { fixturePng } from './fixture.ts';
import { complete, gateway, ProviderError, visionModel } from './provider.ts';
import type { AIConfig } from './provider.ts';

const text = z.string().trim().min(8).max(300);
const item = z.strictObject({ title: z.string().trim().min(3).max(100), reason: text, step: text });
const styleOutput = z.strictObject({
  visual: z.strictObject({ contour: z.enum(['round', 'elongated', 'unclear']), eyewear: z.enum(['none', 'rectangular', 'unclear']) }),
  hairstyle: item,
  eyewear: item,
  palette: z.strictObject({ direction: z.enum(['warm', 'cool', 'neutral', 'explore']), comparisons: z.tuple([text, text]), step: text }),
  outfit: item,
  grooming: item.extend({ product: z.enum(['none', 'optional']), minutes: z.number().int().min(1).max(30) }),
  plan: z.tuple([text, text, text]),
});
export type StyleOutput = z.infer<typeof styleOutput>;
const outputExampleShape = '{visual:{contour:round|elongated|unclear,eyewear:none|rectangular|unclear},hairstyle:{title,reason,step},eyewear:{title,reason,step},palette:{direction:warm|cool|neutral|explore,comparisons:[text,text],step},outfit:{title,reason,step},grooming:{title,reason,step,product:none|optional,minutes:integer},plan:[text,text,text]}';
const prompt = `Return only valid JSON with double quoted keys. Exact shape and enum values: ${outputExampleShape}.
You are reviewing a synthetic stylized adult avatar. Only the pixels can determine visual.contour and visual.eyewear; if obstructed or unclear, abstain for that field. TF.js fixture signals are optional estimates, may contradict pixels and are not visual ground truth. Do not estimate age, identity, attractiveness, ethnicity, health, undertone, or face measurements. No numeric physical claims in any prose.
Write user-facing strings in Bahasa Indonesia. Suggest one specific hairstyle with a technique feasible for the stated length and texture. If framing is covered, recommend styling the head covering instead of assuming visible hair. Give a frame shape and a practical fit check. Palette is an experiment based on the preference, never skin undertone: use the preferred direction or explore if absent, two distinct wearable color combinations, same-light comparison. Recommend an outfit formula (specific garments and colors) for the stated context. Respect grooming=none with no products, minutes=quick at most 5 minutes, minutes=regular at most 15 minutes. Give three distinct, actionable, profile-specific steps in sequence, starting with the user's goal. Do not repeat generic filler.`;

const ink = [42, 38, 49], background = [230, 236, 243];
const ellipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
function portrait(kind: 'round' | 'elongated' | 'covered') {
  const covered = kind === 'covered', elongated = kind === 'elongated';
  const skin = elongated ? [164, 110, 78] : covered ? [195, 140, 111] : [215, 158, 125];
  return fixturePng(384, (x, y) => {
    const dx = Math.abs(x - 192);
    if (covered) {
      if (y < 298 && ellipse(x, y, 192, 170, 112, 144) && !ellipse(x, y, 192, 170, 83, 80)) return [80, 73, 108];
      if (y >= 148 && y <= 258 && dx <= 106) return [80, 73, 108];
    }
    if (elongated && y > 149 && y < 179 && (dx <= 12 && y > 159 && y < 164 || Math.abs(dx - 47) < 36 && (y < 154 || y > 173 || Math.abs(dx - 47) > 31))) return ink;
    if (y < 113 + (x - 190) / 5 && !covered && ellipse(x, y, 192, 126, elongated ? 74 : 104, 95)) return ink;
    if (ellipse(x, y, 149, 164, 8, 5) || ellipse(x, y, 235, 164, 8, 5) || ellipse(x, y, 192, 222, 24, 3)) return ink;
    if (ellipse(x, y, 192, 169, elongated ? 69 : 99, elongated ? 126 : 95)) return skin;
    if (dx < 32 && y > 215 && y < 328) return skin;
    return y > 300 && ellipse(x, y, 192, 385, 150, 89) ? (elongated ? [63, 87, 123] : [82, 99, 70]) : background;
  });
}

type Fixture = {
  id: string; image: () => string; tfjsFixture: VisionResult; preferences: QuizAnswers;
  expected: StyleOutput['visual'];
};
// Synthetic estimates, not output from running TF.js on drawn avatars. Contour expectations stay out of the request.
export const styleFixtures: readonly Fixture[] = [
  { id: 'round-casual', image: () => portrait('round'), expected: { contour: 'round', eyewear: 'none' },
    tfjsFixture: { measurements: null, estimates: { shape: null, lighting: 'unverified' } },
    preferences: { goal: 'hair', texture: 'straight', length: 'short', framing: 'natural', context: 'casual', palette: 'warm', grooming: 'none', minutes: 'quick' } },
  { id: 'elongated-formal', image: () => portrait('elongated'), expected: { contour: 'elongated', eyewear: 'rectangular' },
    tfjsFixture: { measurements: null, estimates: { shape: null, lighting: 'uneven' } },
    preferences: { goal: 'outfit', texture: 'curly', length: 'long', framing: 'soft', context: 'formal', palette: 'cool', grooming: 'basic', minutes: 'regular' } },
  { id: 'covered-conflict', image: () => portrait('covered'), expected: { contour: 'unclear', eyewear: 'unclear' },
    tfjsFixture: { measurements: null, estimates: { shape: 'oblong', lighting: 'clipped' } },
    preferences: { goal: 'routine', framing: 'covered', context: 'casual', grooming: 'none', minutes: 'quick' } },
];

export async function runStyleFixture(config: AIConfig, fixture: Fixture) {
  if (config.base.href !== gateway || config.model !== visionModel) throw new ProviderError('configuration');
  const { id, preferences, tfjsFixture, expected } = fixture;
  const result = await complete(config, [
    { role: 'system', content: prompt },
    { role: 'user', content: [{ type: 'text', text: JSON.stringify({ preferences, tfjsFixture }) }, { type: 'image_url', image_url: { url: fixture.image() } }] },
  ], styleOutput);
  if (typeof result.data === 'string') throw new ProviderError('invalid_response');
  const output = result.data;
  const checks = {
    contour: output.visual.contour === expected.contour,
    eyewear: output.visual.eyewear === expected.eyewear,
    palette: output.palette.direction === (preferences.palette ?? 'explore') && new Set(output.palette.comparisons.map(s => s.toLowerCase())).size === 2,
    time: preferences.minutes === 'quick' ? output.grooming.minutes <= 5 : preferences.minutes !== 'regular' || output.grooming.minutes <= 15,
    product: preferences.grooming !== 'none' || output.grooming.product === 'none',
    plan: new Set(output.plan.map(s => s.toLowerCase())).size === 3,
  };
  return { id, model: result.model, elapsedMs: result.elapsedMs, expected, preferences, checks, output };
}

export function styleBatchChecks(results: readonly { output: StyleOutput }[]) {
  return {
    distinctHairstyles: results.length === styleFixtures.length && new Set(results.map(r => r.output.hairstyle.title.toLowerCase())).size === results.length,
    distinctOutfits: results.length === styleFixtures.length && new Set(results.map(r => r.output.outfit.title.toLowerCase())).size >= 2,
  };
}
