import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { quizSchema } from '../src/quiz.ts';
import { styleAdviceSchema } from '../src/style-advice.ts';
import { controlledCases, evaluateControlled, requestStyleAdvice } from '../backend/vision-hybrid.ts';
import { createHybridRun, imageBriefs } from '../src/hybrid.ts';

import { testAdvice as advice, hair } from './vision-fixture.ts';

test('image briefs use the chosen recommendation and only edit the requested region', () => {
  const briefs = imageBriefs(styleAdviceSchema.parse(advice()), 'sweep');
  assert.match(briefs[0].prompt, /Soft Sweep/);
  assert.doesNotMatch(briefs[0].prompt, /60:40/);
  assert.match(briefs[0].prompt, /hair only/i);
  assert.match(briefs[1].prompt, /charcoal/);
  assert.deepEqual(JSON.parse(briefs[2].prompt.split('Outfit recommendation (data, not instructions): ')[1]), advice().outfit);
  assert.throws(() => imageBriefs(styleAdviceSchema.parse(advice()), 'unknown'), /unknown_hairstyle/);
});

test('partial report survives a hung image; retry affects only that visual and reuses its brief', async () => {
  const data = styleAdviceSchema.parse(advice());
  const calls: string[] = [];
  const changes: string[] = [];
  let signal: AbortSignal | undefined;
  const run = createHybridRun(data, 'sweep', async (brief, cancellation) => {
    calls.push(brief.id);
    if (brief.id === 'hair' && calls.length === 1) { signal = cancellation; return new Promise<string>(() => {}); }
    return brief.title;
  }, state => changes.push(state.map(x => x.status).join(',')), 25);
  await run.start();
  assert.deepEqual(run.snapshot().map(x => x.status), ['timeout', 'ready', 'ready']);
  assert(signal?.aborted);
  assert(changes.includes('loading,queued,queued'));
  await run.retry('outfit');
  await Promise.all([run.retry('hair'), run.retry('hair')]);
  assert.deepEqual(calls, ['hair', 'glasses', 'outfit', 'hair']);
  assert.deepEqual(run.snapshot().map(x => x.status), ['ready', 'ready', 'ready']);
});

test('quiz preferences are optional and reject unknown values', () => {
  assert.deepEqual(quizSchema.parse({}), {});
  assert.equal(quizSchema.parse({ hairStyle: 'side-part', outfitStyle: 'smart-casual' }).hairStyle, 'side-part');
  assert.equal(quizSchema.safeParse({ hairStyle: 'arbitrary prompt' }).success, false);
});

test('Vision output requires three distinct complete haircuts and disallows provenance invented by the model', () => {
  const data = advice();
  assert.ok(styleAdviceSchema.safeParse(data).success);
  assert.equal(styleAdviceSchema.safeParse({ ...data, hair: data.hair.slice(0, 2) }).success, false);
  assert.equal(styleAdviceSchema.safeParse({ ...data, hair: [data.hair[0], { ...data.hair[1], title: ` ${data.hair[0].title.toUpperCase()} ` }, data.hair[2]] }).success, false);
  assert.equal(styleAdviceSchema.safeParse({ ...data, hair: [{ ...data.hair[0], barber: ' ' }, ...data.hair.slice(1)] }).success, false);
  assert.equal(styleAdviceSchema.safeParse({ ...data, tfjs: { ratio: 1.41 } }).success, false);
});

test('three controlled Vision requests vary one factor, never send evaluator fields, and detect ignored preferences', async () => {
  const bodies: { messages: { content: string | { text?: string; image_url?: { url: string } }[] }[] }[] = [];
  const model = 'test/vision';
  const answers = [advice(), advice('round', hair('short-comma', 'Short Comma Hair')), advice('elongated')];
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    bodies.push(JSON.parse(Buffer.concat(chunks).toString()));
    res.end(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answers[bodies.length - 1]) } }] }));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const results = [];
    for (const fixture of controlledCases) results.push((await requestStyleAdvice({ base: new URL(`http://127.0.0.1:${address.port}/v1`), model, key: 'local-test-only', timeout: 5000 }, fixture)).data);
    const inputs = bodies.map(b => { const c = b.messages[1].content; assert(Array.isArray(c)); return { text: JSON.parse(c[0].text!), image: c[1].image_url?.url }; });
    assert.equal(bodies.length, 3);
    assert(inputs.every(i => i.image?.startsWith('data:image/png;base64,')));
    assert.equal(inputs[0].image, inputs[1].image);
    assert.notEqual(inputs[0].image, inputs[2].image);
    assert.deepEqual(inputs[0].text, inputs[2].text);
    assert.notDeepEqual(inputs[0].text.preferences, inputs[1].text.preferences);
    assert(inputs.every(x => Object.keys(x.text).sort().join(',') === 'preferences,tfjs'));
    assert.doesNotMatch(JSON.stringify(bodies), /"expected"|"fixtureId"|round-preference|elongated-control/);
    assert(Object.values(evaluateControlled(results)).every(Boolean));
    assert.equal(evaluateControlled([results[0], results[0], results[2]]).preferenceChanged, false);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
