import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import { crc32 } from 'node:zlib';
import { bodyFixture, faceFixture, outfitRoot, checks04B, outfitCaseIds, outfitModes, sha256 } from '../backend/outfit-review.ts';
import { localOutfit, outfitPrompt } from '../src/outfit.ts';
import { requestStyleAdvice } from '../backend/vision-hybrid.ts';
import { gateway, visionModel } from '../backend/provider.ts';
const haircut = (id: string) => ({ id, title: id, reason: 'Sesuai tekstur.', barber: 'Rapikan sisi.', maintenance: 'low', styling: 'Sisir ringan.' });
const advice = { photo: { contour: 'unclear', visibleHair: 'Gelap' }, interpretation: 'Contoh sintetis.', hair: ['crop','sweep','part'].map(haircut), glasses: { title: 'Tipis', details: 'Bingkai charcoal' }, outfit: localOutfit() };
const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, AI_API_KEY: 'stub-only', AI_APPROVED_MODELS: visionModel };
const tfjs = { measurements: null, estimates: { shape: null, lighting: 'unverified' as const } };
const visionEnvelope = (data: unknown) => ({ model: visionModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
const dataUrl = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;

test('Vision wire omits denied body without resolving its bytes and labels consented fixture roles', async t => {
  const [face, body] = await Promise.all([readFile(faceFixture), readFile(bodyFixture)]);
  const wire: { messages: { content: { type: string; image_url?: { url: string }; text?: string }[] }[] }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: { body: string }) => { wire.push(JSON.parse(init.body)); return Response.json(visionEnvelope(advice)); });
  const config = { base: new URL(gateway), key: env.AI_API_KEY, model: visionModel, timeout: 100 };
  const input = { preferences: {}, tfjs, image: () => dataUrl(face) };
  await requestStyleAdvice(config, { ...input, body: { consent: false, image: () => { throw Error('must not resolve denied reference'); } } });
  await requestStyleAdvice(config, { ...input, body: { consent: true, image: () => dataUrl(body) } });
  assert.deepEqual(wire.map(w => w.messages[1].content.filter(x => x.type === 'image_url').map(x => x.image_url?.url)), [[dataUrl(face)], [dataUrl(face), dataUrl(body)]]);
  assert.match(wire[1].messages[1].content[2].text ?? '', /First image is the face/);
});

test('fixture-only runner bounds inference, hands Vision output to both image modes, and requires hashed evidence for stage 05', async () => {
  const cwd = await mkdtemp(resolve('artifacts/visora-outfit-test-'));
  const path = (p: string) => resolve(cwd, p);
  const json = async (p: string, data: unknown) => { const bytes = Buffer.from(JSON.stringify(data)); await writeFile(path(p), bytes); return sha256(bytes); };
  const fixture04 = 'artifacts/visora-mvp33/benchmark-04/live';
  const fixture = `${outfitRoot}/fixture`;
  const composite = await readFile(bodyFixture);
  // Different valid PNG bytes for isolated transport tests, not photorealistic evidence.
  const text = Buffer.from('tEXtPurpose\0Wire stub');
  const chunk = Buffer.alloc(text.length + 8);
  chunk.writeUInt32BE(text.length - 4); text.copy(chunk, 4); chunk.writeUInt32BE(crc32(text), chunk.length - 4);
  const stubPortrait = Buffer.concat([composite.subarray(0, -12), chunk, composite.subarray(-12)]);
  const stub = `globalThis.fetch=async (url, init)=>{
    if(String(url)==='http://localhost:20128/api/version' && !init?.method) return Response.json({currentVersion:'0.6.3'});
    const {appendFileSync,readFileSync}=await import('node:fs');
    url=String(url);
    if(init?.method!=='POST'||!['http://localhost:20128/v1/chat/completions','http://localhost:20128/v1/images/generations'].includes(url)) throw Error('unexpected fetch');
    const request=JSON.parse(init.body); appendFileSync('requests.jsonl',JSON.stringify({url,request})+'\\n');
    if(url.endsWith('chat/completions')) return Response.json(${JSON.stringify(visionEnvelope(advice))});
    return Response.json({created:123,data:[{b64_json:readFileSync('stub-portrait.png').toString('base64')}]});
  };`;
  const run = (script: string, ...args: string[]) => {
    const result = spawnSync(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(stub)}`, resolve(script), ...args], { cwd, env, encoding: 'utf8' });
    assert.ifError(result.error); assert.equal(result.stderr, '');
    return { status: result.status, result: JSON.parse(result.stdout) };
  };
  const ben = (...args: string[]) => run('scripts/outfit-benchmark.ts', ...args);
  const next = (stage: string) => run('backend/portrait-benchmark.ts', '--stage', stage, '--live');
  try {
    for (const file of [bodyFixture, faceFixture]) { await mkdir(resolve(path(file), '..'), { recursive: true }); await cp(file, path(file)); }
    await writeFile(path('stub-portrait.png'), stubPortrait);
    await cp(fixture04, path(fixture04), { recursive: true });
    assert.equal(ben().result.status, 'PREPARED_NO_INFERENCE');
    assert.equal(ben('body-reference','--live').result.inferenceAttempts, 0);
    assert.equal(next('05').result.error, 'previous_review_required');
    assert.equal(next('06').result.error, 'previous_review_required');
    assert.equal(ben('vision','--live').result.error, 'fixture_review_required');
    assert.equal(ben('fixture','--live').result.status, 'PENDING_FIXTURE_REVIEW');
    assert.equal(ben('fixture','--live').result.error, 'already_reserved');
    assert.equal(ben('vision','--live').result.inferenceAttempts, 0);
    const resultSha256 = sha256(await readFile(path(`${fixture}/results.json`)));
    const fixtureReview = { verdict: 'PASS', resultSha256, checks: { sameFictionalCharacter: 'PASS', headAndBothShoes: 'PASS', naturalPose: 'PASS', consistentLight: 'PASS', simpleClothing: 'PASS', photorealism: 'PASS' } };
    await json(`${fixture}/review.json`, { ...fixtureReview, resultSha256: '0'.repeat(64) });
    assert.equal(ben('vision','--live').result.error, 'fixture_review_required');
    await json(`${fixture}/review.json`, fixtureReview);
    assert.equal(ben('vision','--live').result.inferenceAttempts, 5);
    assert.equal(ben('vision','--live').result.error, 'already_reserved');
    const visionSha256 = sha256(await readFile(path(`${outfitRoot}/vision/results.json`)));
    const face = dataUrl(await readFile(faceFixture)), body = dataUrl(stubPortrait);
    const modes: Record<string, string> = {};
    for (const mode of outfitModes) {
      await mkdir(path(`${outfitRoot}/${mode}`));
      await json(`${outfitRoot}/${mode}/vision-selection.json`, { approvedBy: 'Project Owner', id: 'control', visionSha256 });
      const args = mode === 'body-reference' ? ['--fixture-body-consent'] : [];
      assert.equal(ben(mode, '--live', ...args).result.status, 'PENDING_VISUAL_REVIEW');
      assert.equal(ben(mode, '--live', ...args).result.error, 'already_reserved');
      const p = `${outfitRoot}/${mode}/live`;
      modes[mode] = await json(`${p}/review.json`, { verdict: 'PASS', reviewer: 'Project Owner', resultSha256: sha256(await readFile(path(`${p}/results.json`))), outputSha256: sha256(await readFile(path(`${p}/output.png`))), checks: { framing: 'PASS', faceConsistency: 'PASS', outfitItems: 'PASS', paletteFit: 'PASS', artifacts: 'PASS' } });
    }
    const [fixtureReq, ...reqs] = (await readFile(path('requests.jsonl'), 'utf8')).trim().split('\n').map(s => JSON.parse(s).request);
    assert.equal(fixtureReq.model, 'cx/gpt-image-2'); assert.equal(fixtureReq.n, 1);
    assert.equal(fixtureReq.image, face); assert.equal(fixtureReq.images, undefined);
    assert.equal(reqs.length, 7);
    const keys = ['fit', 'context', 'clothingSize', 'outfitStyle'];
    const preferences = reqs.slice(0,5).map(r => { assert.equal(r.model, visionModel); assert.deepEqual(r.messages[1].content[1].image_url, { url: face }); return JSON.parse(r.messages[1].content[0].text).preferences; });
    assert.equal(preferences[0].palette, 'cool');
    for (let i = 0; i < keys.length; i++) assert.deepEqual(Object.keys(preferences[0]).filter(k => preferences[0][k] !== preferences[i+1][k]), [keys[i]]);
    for (const [i, mode] of outfitModes.entries()) {
      const image = reqs[5+i];
      assert.equal(image.model, 'cx/gpt-image-2'); assert.equal(image.n, 1); assert.equal(image.prompt, outfitPrompt(advice.outfit, mode));
      if (mode === 'face-only') { assert.equal(image.image, face); assert.equal(image.images, undefined); }
      else { assert.deepEqual(image.images, [face, body]); assert.equal(image.image, undefined); }
    }
    const acceptance = Object.fromEntries(checks04B.map(id => [id, 'PASS']));
    const regressionSha256 = await json(`${outfitRoot}/regression.json`, { verdict: 'PASS', acceptance });
    const review = { verdict: 'PASS', approvedBy: 'Project Owner', modes, acceptance, visionSha256, visionChecks: Object.fromEntries(outfitCaseIds.map(id => [id, 'PASS'])), regressionSha256 };
    await json(`${outfitRoot}/review.json`, { ...review, modes: { ...modes, 'body-reference': '0'.repeat(64) } });
    assert.equal(next('05').result.error, 'previous_review_required');
    await json(`${outfitRoot}/review.json`, review);
    assert.equal(next('05').result.status, 'PENDING_VISUAL_REVIEW');
    assert.equal(next('06').result.error, 'previous_review_required');
  } finally { await rm(cwd, { recursive: true, force: true }); }
});
