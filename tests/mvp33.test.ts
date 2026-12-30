import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { quizSchema } from '../src/quiz.ts';
import { localOutfit } from '../src/outfit.ts';
import { styleAdviceSchema } from '../src/style-advice.ts';
import { controlledCases, evaluateControlled, requestStyleAdvice } from '../backend/vision-hybrid.ts';
import { createHybridRun, imageBriefs } from '../src/hybrid.ts';

const hair = (id: string, title: string) => ({ id, title, reason: 'Menyesuaikan rutinitas dan arah jatuh rambut.', barber: 'Pertahankan panjang atas, rapikan pelipis.', maintenance: 'low', styling: 'Sisir searah tumbuh saat rambut lembap.' });
const advice = (contour = 'round', first = hair('side-part', '60:40 Side Part + Low Taper')) => ({
  photo: { contour, visibleHair: 'Rambut tampak pada foto.' }, interpretation: 'Potongan dapat dicoba tanpa menyimpulkan bentuk wajah pasti.',
  hair: [first, hair('crop', 'Textured Crop'), hair('sweep', 'Soft Sweep')],
  glasses: { title: 'Bingkai persegi tipis', details: 'Bingkai persegi charcoal dengan lensa bening.' },
  outfit: localOutfit({ outfitStyle: 'smart-casual' }),
});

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

test('photorealistic Vision CLI pins fixtures, isolates comparisons and stops on transport failure', async () => {
  const cwd = await mkdtemp(resolve('artifacts/visora-vision-test-'));
  const dir = 'artifacts/visora-mvp33/vision-photorealistic';
  const cli = fileURLToPath(new URL('../scripts/vision-photorealistic.ts', import.meta.url));
  const stub = `let count=0; globalThis.fetch = async (url, init) => {
    if (String(url) !== 'http://localhost:20128/v1/chat/completions' || init.method !== 'POST') throw new Error('unexpected fetch');
    const { appendFileSync } = await import('node:fs');
    appendFileSync('requests.jsonl', init.body + '\\n');
    if (++count === Number(process.env.FAIL_AT)) return new Response(null, { status: 401 });
    return Response.json({ model: 'cx/gpt-6.2-sol', choices: [{ finish_reason: 'stop', message: { content: ${JSON.stringify(JSON.stringify(advice()))} } }] });
  };`;
  const run = (key: string, failAt = 0, ...args: string[]) => {
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, AI_API_KEY: key, AI_APPROVED_MODELS: 'cx/gpt-6.2-sol', FAIL_AT: String(failAt) };
    const result = spawnSync(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(stub)}`, cli, ...args], { cwd, env, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.stderr, '');
    return { exit: result.status, result: JSON.parse(result.stdout) };
  };
  try {
    await mkdir(resolve(cwd, dir), { recursive: true });
    await Promise.all(['wider', 'narrower', 'control'].map(id => cp(`${dir}/${id}.png`, resolve(cwd, dir, `${id}.png`))));
    assert.equal(run('').result.status, 'PREPARED_NO_INFERENCE');
    const blocked = run('', 0, '--live');
    assert.equal(blocked.exit, 1);
    assert.equal(blocked.result.status, 'BLOCKED');
    await assert.rejects(readFile(resolve(cwd, 'requests.jsonl')), { code: 'ENOENT' });
    const ok = run('local-test-only', 0, '--live');
    assert.equal(ok.exit, 0);
    assert.equal(ok.result.status, 'PENDING_QUALITATIVE_REVIEW');
    assert.equal(JSON.parse(await readFile(resolve(cwd, ok.result.evidence), 'utf8')).runs.length, 5);
    const fail = run('local-test-only', 2, '--live');
    assert.equal(fail.exit, 1);
    assert.equal(fail.result.failed.httpStatus, 401);
    const partial = JSON.parse(await readFile(resolve(cwd, fail.result.evidence), 'utf8'));
    assert.equal(partial.attempts, 2);
    assert.equal(partial.runs.length, 1);
    const requests = (await readFile(resolve(cwd, 'requests.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.equal(requests.length, 7);
    assert(requests.every(x => x.model === 'cx/gpt-6.2-sol'));
    assert.doesNotMatch(JSON.stringify(requests), /"fixture"|"expected"|wider-side-part|narrower-short-comma/);
    const sent = requests.slice(0, 5).map(x => ({ text: JSON.parse(x.messages[1].content[0].text), image: x.messages[1].content[1].image_url.url }));
    assert.equal(new Set(sent.map(x => x.image)).size, 3);
    assert.equal(sent[0].image, sent[1].image);
    assert.equal(sent[2].image, sent[3].image);
    assert.deepEqual(sent[0].text, sent[2].text);
    assert.deepEqual(sent[0].text, sent[4].text);
    assert.deepEqual(sent[1].text, sent[3].text);
    assert.deepEqual(sent[1].text, { ...sent[0].text, preferences: { ...sent[0].text.preferences, hairStyle: 'short-comma' } });
  } finally { await rm(cwd, { recursive: true, force: true }); }
});
