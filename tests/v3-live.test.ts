import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test, { type TestContext } from 'node:test';
import type { Connect, Plugin, ViteDevServer } from 'vite';
import { fixturePng } from '../backend/fixture.ts';
import { imageModel } from '../backend/image-provider.ts';
import { visionModel } from '../backend/provider.ts';
import { studioV3, studioV3Live } from '../backend/studio-v3.ts';
import { matchVisual } from '../backend/visual-match.ts';
import { guideRules, imagePrompt, validateGuide } from '../src/guide-validation.ts';
import { localGuide } from '../src/local-guide.ts';
import { examples } from '../src/studio-examples.ts';
import { intakeSchema, normalizeIntake } from '../src/studio-v3.ts';
import { visoraConfig } from '../vite.config.ts';

const key = 'sk-test-only-not-a-secret';
const env = { AI_API_KEY: key, AI_APPROVED_MODELS: visionModel };
const evidence = { shape: null, lighting: 'unverified' } as const;
const png = (red: number) => fixturePng(320, () => [red, 100, 200]).split(',')[1];
const reply = (data: unknown) => Response.json({ model: visionModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });

async function mount(t: TestContext, plugin: Plugin) {
  const server = createServer();
  const configure = plugin.configureServer;
  if (typeof configure === 'function') configure.call(null as never, {
    config: { server: { host: '127.0.0.1' } }, httpServer: server,
    middlewares: { use: (handler: Connect.NextHandleFunction) => server.on('request', (req, res) => handler(req, res, () => res.end())) },
  } as unknown as ViteDevServer);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return (body: object) => fetch(`${origin}/_visora/studio-v3`, { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-visora-intent': 'studio-v3', origin } });
}

test('live adapter requires backend configuration and keeps the key server side', async t => {
  assert.throws(() => studioV3Live({}), /configuration/);
  const profile = examples.D, seen: string[] = [];
  const post = await mount(t, studioV3Live(env, async (target, init) => {
    seen.push(String(target));
    assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${key}`);
    const body = JSON.parse(String(init?.body));
    if (String(target).endsWith('/chat/completions')) {
      for (const rule of guideRules(profile, evidence)) assert.ok(body.messages[0].content.includes(rule), rule);
      return reply(localGuide(profile, evidence));
    }
    assert.equal(body.model, imageModel);
    return Response.json({ model: imageModel, data: [{ b64_json: png(9) }] });
  }));
  const session = randomUUID();
  const analysed = await post({ action: 'vision', session, consent: true, adultSelfPhoto: true, png: png(1), profile, evidence });
  assert.equal(analysed.status, 200);
  const result = await analysed.json();
  const edited = await post({ action: 'image', consent: true, session, recommendation: result.recommendation, reference: result.reference, slot: 'glow', head: 0, look: 0 });
  assert.equal(edited.status, 200);
  assert.doesNotMatch(JSON.stringify([result, await edited.json()]), new RegExp(key));
  assert.deepEqual(seen.map(url => new URL(url).pathname), ['/v1/chat/completions', '/v1/images/generations']);
});

test('automatic visuals require session scope, reserve once, cap attempts, and serve cached choices at the cap', async t => {
  const profile=examples.A;
  let calls=0, release:()=>void=()=>{}, notify:()=>void=()=>{};
  const started=new Promise<void>(resolve=>{notify=resolve;});
  const post=await mount(t,studioV3(async target=>{
    if(String(target).endsWith('/chat/completions'))return reply(localGuide(profile,evidence));
    const current=++calls;
    if(current===1)await new Promise<void>(resolve=>{release=resolve;notify();});
    return Response.json({model:imageModel,data:[{b64_json:png(100+current)}]});
  }));
  const session=randomUUID(), vision={action:'vision',session,consent:true,adultSelfPhoto:true,visuals:'automatic',png:png(1),profile,evidence};
  assert.equal((await post({...vision,consent:false})).status,400);
  assert.equal((await post({...vision,profile:{...profile,age:17}})).status,400);
  const analysed=await post(vision);assert.equal(analysed.status,200);
  const {reference,recommendation}=await analysed.json();
  const base={action:'image',session,reference,recommendation,consent:true,slot:'glow',head:0,look:0,frame:0};
  const first=post(base);
  await started;
  try{assert.equal((await post(base)).status,409);}finally{release();}
  const res=await first;assert.equal(res.status,200);
  const saved=await res.json();
  for(const [slot,head,look,frame] of [['head',0,0,0],['eyewear',0,0,0],['outfit',0,0,0],['future10',0,0,0],['future20',0,0,0],['head',1,0,0],['eyewear',0,0,1],['outfit',0,1,0]]){
    assert.equal((await post({...base,slot,head,look,frame})).status,200);
  }
  assert.equal(calls,9);
  assert.equal((await post({...base,look:2})).status,429);
  assert.deepEqual(await (await post(base)).json(),saved);
  assert.equal((await post({action:'clear',session})).status,200);
  assert.equal((await post(base)).status,409);
  assert.equal(calls,9);
});

test('only dev --mode ai with an injected transport exercises live wiring; key never reaches client defines', () => {
  const name = 'import.meta.env.VISORA_STUDIO_LIVE';
  const dev = { command: 'serve' as const, mode: 'development' };
  const live = visoraConfig(undefined, undefined, undefined, undefined, undefined, env, async () => { throw Error('No provider access'); });
  assert.equal(live({ ...dev, mode: 'ai' }).define[name], 'true');
  assert.doesNotMatch(JSON.stringify(live({ ...dev, mode: 'ai' }).define), new RegExp(key));
  assert.equal(live(dev).define[name], 'false');
  assert.equal(live({ command: 'serve', mode: 'ai', isPreview: true }).define[name], 'false');
  assert.equal(live({ command: 'build', mode: 'ai' }).define[name], 'false');
});

test('men carry no hijab answer and still get hair advice', () => {
  assert.deepEqual(normalizeIntake({ gender: 'Pria', hijab: 'Ya', coverage: 'Menutup dada' }), { gender: 'Pria' });
  for (const profile of Object.values(examples)) intakeSchema.parse(profile);
  const man = { gender: 'Pria', age: 30 } as const;
  const guide = localGuide(man, evidence);
  assert.equal(guide.headType, 'hair');
  validateGuide(guide, man, evidence);
});

test('single category prompts carry only their own change', () => {
  for (const id of ['A', 'D']) {
    const p = examples[id], g = localGuide(p, evidence);
    g.eyewear = { ...g.eyewear!, name: 'BINGKAI-UNIK' };
    g.heads[0] = { ...g.heads[0], name: 'TATANAN-UNIK' };
    g.looks[0] = { ...g.looks[0], top: 'ATASAN-UNIK' };
    g.grooming = { ...g.grooming, name: 'GROOMING-UNIK' };
    const tags = ['TATANAN-UNIK', 'BINGKAI-UNIK', 'ATASAN-UNIK', 'GROOMING-UNIK'];
    for (const [slot, wanted] of [['head', [0]], ['eyewear', [1]], ['outfit', [2]], ['glow', [0, 1, 2, 3]], ['future10', []]] as const) {
      const prompt = imagePrompt(g, p, slot, 0, 0);
      assert.deepEqual(tags.map(tag => prompt.includes(tag)), tags.map((_, i) => (wanted as readonly number[]).includes(i)), `${id} ${slot}`);
    }
  }
  const covered = imagePrompt(localGuide(examples.D, evidence), examples.D, 'head', 0, 0);
  assert.match(covered, /hijab/i);
  assert.doesNotMatch(covered, /Preserve all existing coverings/);
});

test('semantic match passes only when every applicable detail is verified', async () => {
  const config = { base: new URL('http://localhost:20128/v1'), key, model: visionModel, timeout: 1000 };
  const profile = normalizeIntake(examples.A), guide = localGuide(profile, evidence);
  const input = { reference: Buffer.from(png(1), 'base64'), output: Buffer.from(png(2), 'base64'),
    guide, profile, slot: 'glow' as const, head: 0, look: 0, prompt: 'PROMPT-AKTUAL' };
  const all = { identity: 'match', head: 'match', coverage: 'not_applicable', eyewear: 'match', items: 'match', colors: 'match', artifacts: 'match', unrequested: 'match' };
  let content: { text?: string }[] = [];
  const run = (change: object) => matchVisual(config, input, undefined, async (_target, init) => {
    content = JSON.parse(String(init?.body)).messages[1].content;
    return reply({ checks: { ...all, ...change }, notes: 'Catatan.' });
  });
  assert.equal((await run({})).verdict, 'match');
  assert.equal(content.length, 3);
  for (const part of ['PROMPT-AKTUAL', guide.heads[0].name, guide.looks[0].shoes]) assert.ok(content[0].text!.includes(part), part);
  for (const key of ['identity', 'head', 'eyewear', 'items', 'colors'])
    for (const value of ['unverified', 'not_applicable']) {
      const result = await run({ [key]: value });
      assert.deepEqual([result.pass, result.verdict, result.unverified], [false, 'unverified', [key]], `${key} ${value}`);
    }
  assert.equal((await run({ head: 'mismatch', items: 'unverified' })).verdict, 'mismatch');
  const covered = normalizeIntake(examples.D);
  const veiled = await matchVisual(config, { ...input, profile: covered, guide: localGuide(covered, evidence) }, undefined,
    async () => reply({ checks: all, notes: 'x' }));
  assert.deepEqual(veiled.unverified, ['coverage']);
  await assert.rejects(matchVisual(config, input, undefined, async () => reply({ checks: {}, notes: 'x' })));
});

test('glow prompt keeps visual data only and states pose, frame and hijab length', () => {
  const p = normalizeIntake(examples.D), g = localGuide(p, evidence);
  g.eyewear = { ...g.eyewear!, brief: 'BINGKAI-VISUAL' };
  g.looks[0] = { ...g.looks[0], fit: 'CEK-SAAT-DUDUK', colors: 'RINGKASAN-WARNA' };
  const prompt = imagePrompt(g, p, 'glow', 0, 0);
  assert.match(prompt, /BINGKAI-VISUAL/);
  assert.doesNotMatch(prompt, /CEK-SAAT-DUDUK|RINGKASAN-WARNA/);
  assert.ok(prompt.includes(g.looks[0].how));
  assert.match(prompt, /standing upright/);
  assert.match(prompt, /hands out of pockets/);
  assert.match(prompt, /ends just below the chest/);
  assert.doesNotMatch(imagePrompt(g, p, 'head', 0, 0), /standing upright/);
});

test('outfit prompt has one colour source and forbids invented props', () => {
  const p = normalizeIntake(examples.A);
  const guide = localGuide(p, { shape: null, lighting: 'unverified' });
  const prompt = imagePrompt(guide, p, 'glow', 0, 0);
  assert.doesNotMatch(prompt, /"palette"/);
  assert.match(prompt, /no new objects, furniture or plants/i);
  assert.match(prompt, /instead of copying the arrangement/);
  assert.ok(guideRules(p, { shape: null, lighting: 'unverified' }).some(rule => /looks\[0\]/.test(rule)));
});
