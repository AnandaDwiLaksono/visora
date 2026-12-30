import { randomInt } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { z } from 'zod';
import { estimateShape, recommend, sampleColor } from '../experiments/ai-feasibility/algorithms.ts';
import { fixtureReportSchema, interpretationSchema } from '../src/analysis-contract.ts';
import { aiConfig, complete, ProviderError, visionModel as model } from './provider.ts';
import type { AIConfig } from './provider.ts';
import { assessShape } from '../src/vision-result.ts';

export const colors = ['red', 'green', 'blue', 'yellow'] as const;
const rgb = [[238, 22, 28], [0, 158, 62], [18, 66, 221], [249, 221, 12]];

function chunk(type: string, content: Buffer) {
  const size = Buffer.alloc(4), sum = Buffer.alloc(4), data = Buffer.concat([Buffer.from(type), content]);
  size.writeUInt32BE(content.length); sum.writeUInt32BE(crc32(data));
  return Buffer.concat([size, data, sum]);
}

export function fixturePng(width: number, colorAt: (x: number, y: number) => readonly number[]) {
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(width, 4); header[8] = 8; header[9] = 2;
  const stride = width * 3 + 1, pixels = Buffer.alloc(stride * width);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    pixels.set(colorAt(x, y), y * stride + 1 + 3 * x);
  }
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}

export function quadrantPng(indices: number[]) {
  return fixturePng(256, (x, y) => rgb[indices[Number(y >= 128) * 2 + Number(x >= 128)]]);
}

const providerSchema = z.strictObject({ quadrants: z.tuple([z.enum(colors), z.enum(colors), z.enum(colors), z.enum(colors)]), interpretation: interpretationSchema });

export function liveFixtureConfig(env = process.env) {
  if (env.NODE_ENV === 'production' || env.AI_ENABLE_SYNTHETIC_FIXTURE !== 'true') return undefined;
  return aiConfig(env);
}

export async function runFixture(config: AIConfig, signal?: AbortSignal) {
  if (config.model !== model) throw new ProviderError('configuration');
  // Known-answer geometry and neutral-illuminant patches; neither originated from a photo.
  const third = 280 / 2.85;
  const points = Array.from({ length: 478 }, () => ({ x: .5, y: .5 }));
  const mesh: Record<number, [number, number]> = {
    9: [0, -.15], 10: [0, -.65], 2: [0, .85], 1: [0, .57], 152: [0, 1.85],
    33: [-62, 0], 263: [62, 0], 133: [-27, 0], 362: [27, 0],
    54: [-89, -.45], 284: [89, -.45], 103: [-89/1.12, -.58], 332: [89/1.12, -.58],
    234: [-100, .35], 454: [100, .35], 172: [-78, 1.15], 397: [78, 1.15], 149: [-39, 1.65], 378: [39, 1.65],
  };
  for (const [i, [x, y]] of Object.entries(mesh)) points[Number(i)] = { x: .5 + x/640, y: .5 + y*third/640 };
  const geometry = assessShape(points, 640, 640, 'unverified');
  if (!geometry.measurements || geometry.estimates.shape !== 'oval') throw new ProviderError('fixture_quality');
  const measurements = { method: 'fixture-mesh-2d' as const, ovalToCheek: geometry.measurements.ovalToCheek };
  const patch = [208, 170, 125, 255];
  const rgba = Uint8ClampedArray.from({ length: 48 * 48 * 4 }, (_, i) => patch[i % 4]);
  const color = sampleColor({ rgba, width: 48, height: 48, illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
    rois: [{label: 'A', x: 2, y: 2, width: 16, height: 16}, {label: 'B', x: 25, y: 25, width: 16, height: 16}], perturbationTest: true });
  if (!color.photoAnalysisUsed || color.direction === 'uncertain') throw new ProviderError('fixture_quality');
  const estimates = { shape: geometry.estimates.shape, color: color.direction };
  const indices = [0, 1, 2, 3];
  for (let i = indices.length - 1; i > 0; i--) { const j = randomInt(i + 1); [indices[i], indices[j]] = [indices[j], indices[i]]; }
  const result = await complete(config, [
    { role: 'system', content: 'Synthetic wardrobe QA. Return JSON with quadrants (four colors in top-left, top-right, bottom-left, bottom-right order; allowed red, green, blue, yellow), and interpretation with focus (framing, palette, or routine) and priority (permutation of hairstyle, outfit, grooming). Use the given estimates only to order the three categories. No other keys. Do not invent any measurements.' },
    { role: 'user', content: [{ type: 'text', text: JSON.stringify({ measurements, estimates }) }, { type: 'image_url', image_url: { url: quadrantPng(indices) } }] },
  ], providerSchema, signal);
  if (typeof result.data === 'string' || result.data.quadrants.some((c, i) => c !== colors[indices[i]])) throw new ProviderError('invalid_response');
  const interpretation = result.data.interpretation;
  const ideas = recommend({ faceShape: estimateShape(points, 640, 640, { validated: true, faceCount: 1 }), colorAnalysis: color }).modules;
  const recommendations = interpretation.priority.map(category => {
    const option = ideas[category].options[0];
    if (!option) throw new ProviderError('fixture_quality');
    return { category, title: option.title, step: option.tryStep, source: option.source === 'photo' ? 'synthetic-estimate' : 'general' };
  });
  return fixtureReportSchema.parse({ version: 'visora.hybrid.v1', source: 'synthetic', measurements, estimates, interpretation, recommendations, model: result.model, elapsedMs: result.elapsedMs });
}
