import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { aiConfig, complete, gatewayRequest, ProviderError } from './provider.ts';
import { colors, quadrantPng } from './fixture.ts';

const answer = z.strictObject({ quadrants: z.tuple([z.enum(colors), z.enum(colors), z.enum(colors), z.enum(colors)]).nullable() });
const prompt = 'Read the attached image only. Name the four quadrant colors in order top-left, top-right, bottom-left, bottom-right. Return JSON {"quadrants":[color,color,color,color]} using red, green, blue, yellow. If no image is available, return {"quadrants":null}. No guesses.';

try {
  const config = aiConfig();
  const catalog = z.object({ data: z.array(z.object({ id: z.string() })) });
  const listing = await gatewayRequest(config, 'models');
  const entries = catalog.safeParse(listing.raw);
  if (!entries.success) throw new ProviderError('invalid_catalog');
  const { model } = config;
  console.log(JSON.stringify({ probe: 'catalog', elapsedMs: listing.elapsedMs, candidatesListed: [{ model, listed: entries.data.data.some(x => x.id === model) }] }));
  const text = await complete(config, [{ role: 'user', content: 'Return only VISORA_OK, no formatting.' }]);
  const structured = await complete(config, [{ role: 'user', content: 'Return exactly this JSON object: {"status":"ready"}.' }], z.strictObject({ status: z.literal('ready') }));
  const control = await complete(config, [{ role: 'user', content: prompt }], answer);
  const used = new Set<string>(), fixtures = [];
  while (used.size < 3) {
    const indices = [0,1,2,3];
    for (let i = indices.length - 1; i > 0; i--) { const j = randomInt(i + 1); [indices[i], indices[j]] = [indices[j], indices[i]]; }
    const key = indices.join(''); if (used.has(key)) continue; used.add(key);
    const wanted = indices.map(i => colors[i]);
    const run = await complete(config, [{ role: 'user', content: [{ type: 'text', text: prompt },{ type: 'image_url', image_url: { url: quadrantPng(indices) } }] }], answer);
    const observed = typeof run.data === 'string' ? null : run.data.quadrants;
    fixtures.push({ expected: wanted, observed, pass: JSON.stringify(observed) === JSON.stringify(wanted), elapsedMs: run.elapsedMs });
  }
  const textPass = typeof text.data === 'string' && text.data.trim() === 'VISORA_OK';
  const controlPass = typeof control.data !== 'string' && control.data.quadrants === null;
  const pass = textPass && controlPass && fixtures.every(x => x.pass);
  console.log(JSON.stringify({ probe: 'synthetic', model, pass, textPass, textMs: text.elapsedMs, structuredMs: structured.elapsedMs, controlPass, controlMs: control.elapsedMs, fixtures }));
  if (!pass) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ probe: 'blocked', error: error instanceof ProviderError ? error.code : 'probe_failed', status: error instanceof ProviderError ? error.status : undefined }));
  process.exitCode = 1;
}
