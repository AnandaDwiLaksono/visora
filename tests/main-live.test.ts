import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import * as mainLive from '../backend/main-ai-live.ts';
const { approveMainLive, createMainLiveAdapter, mainLiveIdentity, readinessMainLive } = mainLive;
import { qualifiedVision, outfitRoot, sha256 } from '../backend/outfit-review.ts';
import { visoraConfig } from '../vite.config.ts';
import { mainPortraits, mainLiveBase, mainLiveNotice } from '../src/main-ai-contract.ts';

const key = 'MAIN_SYNTHETIC_TEST_CANARY_DO_NOT_EXPOSE';
const advice = { ...qualifiedVision(JSON.parse(await readFile(`${outfitRoot}/vision/results.json`, 'utf8'))).find(item => item.id === 'occasion')!.data,
  guidance: { grooming: 'Rapikan rambut sebelum acara.', color: 'Bandingkan dua warna di cahaya alami.', plan: ['Pilih referensi.', 'Bandingkan warna.', 'Coba outfit.'] } };
const config = () => ({ VISORA_MAIN_AI_LIVE: 'true', AI_API_KEY: key, AI_APPROVED_MODELS: 'cx/gpt-6.2-sol' });

async function fixture(t: TestContext) {
  const root = join(tmpdir(), `visora-main-live-test-${randomUUID()}`);
  await mkdir(root);
  t.after(() => rm(root, { recursive: true, force: true }));
  const posts: { route: string; payload: any }[] = [];
  let rejectImages = false;
  const png = await readFile('artifacts/visora-mvp33/benchmark-03/live/output.png');
  const outfit = await readFile(`${outfitRoot}/face-only/live/output.png`);
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input)), { pathname } = url;
    assert.equal(url.origin, 'http://localhost:20128');
    if (init?.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-methods': 'POST, OPTIONS' } });
    if (init?.method === 'GET') {
      if (pathname === '/api/version') return Response.json({ currentVersion: '0.6.5' });
      const model = pathname === '/v1/models/image' || url.searchParams.get('id') === mainLiveIdentity.imageModel ? mainLiveIdentity.imageModel : mainLiveIdentity.visionModel;
      if (pathname === '/v1/models/info') return Response.json({ id: model, kind: model === mainLiveIdentity.imageModel ? 'image' : 'llm', endpoint: model === mainLiveIdentity.imageModel ? mainLiveIdentity.imageEndpoint : mainLiveIdentity.visionEndpoint, capabilities: ['text2img', 'edit', 'multiImage'] });
      assert.ok(['/v1/models/image', '/v1/models'].includes(pathname));
      return Response.json({ data: [{ id: model }] });
    }
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${key}`);
    const payload = JSON.parse(String(init?.body));
    posts.push({ route: pathname, payload });
    const isVision = pathname === mainLiveIdentity.visionEndpoint;
    const reference = isVision ? payload.messages[1].content[1].image_url.url : payload.image;
    assert.equal(sha256(Buffer.from(reference.split(',')[1], 'base64')), mainLiveIdentity.fixtureSha256);
    if (isVision) {
      assert.equal(payload.model, mainLiveIdentity.visionModel);
      assert.deepEqual(JSON.parse(payload.messages[1].content[0].text).preferences, mainLiveIdentity.preferences);
      return Response.json({ model: payload.model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(advice) } }] });
    }
    assert.equal(pathname, mainLiveIdentity.imageEndpoint); assert.equal(payload.model, mainLiveIdentity.imageModel);
    assert.equal(payload.n, 1); assert.ok(!payload.images);
    if (rejectImages) return new Response(null, { status: 429 });
    return Response.json({ created: 1, data: [{ b64_json: (posts.length === 2 ? outfit : png).toString('base64') }] });
  };
  const opts = { root, request, env: config() as NodeJS.ProcessEnv };
  const receipt = await readinessMainLive(opts);
  Object.assign(opts.env, { VISORA_MAIN_LIVE_RUN_ID: receipt.runId, VISORA_MAIN_LIVE_RECEIPT_SHA256: receipt.receiptSha256 });
  assert.equal(posts.length, 0);
  return { opts, receipt, posts, reject: () => { rejectImages = true; } };
}

test('credentialed readiness checks only local metadata without writing approval or reserving a run', async t => {
  const { opts, posts } = await fixture(t);
  const calls: string[] = [];
  const request: typeof fetch = (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'http://localhost:20128');
    const route = `${init?.method} ${url.pathname}`;
    calls.push(route);
    const catalog = ['GET /v1/models', 'GET /v1/models/image'].includes(route);
    assert.equal(new Headers(init?.headers).get('authorization'), catalog ? `Bearer ${key}` : null);
    return opts.request(input, init);
  };
  await assert.rejects(() => mainLive.credentialedReadinessMainLive({ ...opts, request, env: {} }));
  assert.deepEqual(calls, []);
  assert.deepEqual(await mainLive.credentialedReadinessMainLive({ ...opts, request }), {
    status: 'CREDENTIALED_METADATA_READY_NO_INFERENCE', attempts: 0,
  });
  assert.deepEqual(calls, ['GET /api/version', 'GET /v1/models', 'GET /v1/models/info', 'OPTIONS /v1/chat/completions',
    'GET /v1/models/image', 'GET /v1/models/info', 'OPTIONS /v1/images/generations']);
  assert.deepEqual(posts, []);
  assert.deepEqual(await readdir(opts.root), ['readiness']);
  await assert.rejects(createMainLiveAdapter(opts));
});

test('readiness CLI reports missing Node network permission before any request', () => {
  const result = spawnSync(process.execPath, ['--permission', '--allow-fs-read=.', 'backend/main-ai-live.ts', 'readiness'],
    { encoding: 'utf8', env: { SystemRoot: process.env.SystemRoot }, timeout: 10_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.deepEqual(JSON.parse(result.stderr), { status: 'BLOCKED_NO_INFERENCE', error: 'node_network_permission_required' });
});

test('main AI reads the backend dotenv template without requiring credential exports', async t => {
  const { opts, posts } = await fixture(t);
  const envFile = join(opts.root, '.env');
  const template = await readFile('.env.example', 'utf8');
  await writeFile(envFile, template.replace(/^AI_API_KEY=$/m, `AI_API_KEY=${key}`) + '\nVISORA_MAIN_AI_LIVE=true\n', { flag: 'wx' });
  const env = { VISORA_MAIN_AI_LIVE: 'true', VISORA_MAIN_LIVE_RUN_ID: opts.env.VISORA_MAIN_LIVE_RUN_ID,
    VISORA_MAIN_LIVE_RECEIPT_SHA256: opts.env.VISORA_MAIN_LIVE_RECEIPT_SHA256 };
  const fromFile = { ...opts, env, envFile };
  await assert.rejects(createMainLiveAdapter(fromFile));
  await approveMainLive(opts.env.VISORA_MAIN_LIVE_RUN_ID!, opts.env.VISORA_MAIN_LIVE_RECEIPT_SHA256!, fromFile);
  const adapter = await createMainLiveAdapter(fromFile);
  assert.equal(adapter.runId, env.VISORA_MAIN_LIVE_RUN_ID);
  await assert.rejects(createMainLiveAdapter({ ...fromFile, env: { ...env, VISORA_MAIN_AI_LIVE: undefined } }));
  await assert.rejects(createMainLiveAdapter({ ...fromFile, env: { ...env, AI_IMAGE_MODEL: 'unapproved' } }));
  assert.deepEqual(posts, []);
});

test('Vite cannot expose dotenv or process variables in the default client', () => {
  for (const config of [{ command: 'serve', mode: 'development' }, { command: 'build', mode: 'production' }] as const) {
    const client = visoraConfig()(config);
    assert.equal(client.envDir, false);
    assert.deepEqual(client.envPrefix, []);
    assert.ok(client.server.fs.deny.includes('.env'));
  }
});

test('main synthetic live: one browser session, one Vision and five per-action images, write-once lineage', async t => {
  const { opts, receipt, posts } = await fixture(t);
  const approve = () => approveMainLive(receipt.runId, receipt.receiptSha256, opts);
  await assert.rejects(createMainLiveAdapter(opts));
  await assert.rejects(approveMainLive(receipt.runId, '0'.repeat(64), opts));
  await approve(); assert.equal(posts.length, 0);
  const saved = Object.fromEntries(Object.keys(opts.env).map(k => [k, process.env[k]]));
  Object.assign(process.env, opts.env);
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const settings = visoraConfig(undefined, opts)({ command: 'serve', mode: 'development' });
  const server = await createServer({ ...settings, configFile: false, server: { ...settings.server, host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close()); await server.listen();
  const origin = server.resolvedUrls!.local[0].replace(/\/$/, '');
  const session = randomUUID();
  const post = (path: string, headers: Record<string,string> = {}, method = 'POST') => fetch(origin + mainLiveBase + path, { method,
    headers: { Origin: origin, 'X-Visora-Run': receipt.runId, 'X-Visora-Session': session, 'X-Visora-Notice': mainLiveNotice, ...headers } });
  const grant = async (path: string, headers: Record<string,string> = {}) => {
    const response = await post(`${path}/consent`, headers); assert.equal(response.status, 200, path);
    return { ...headers, 'X-Visora-Receipt': (await response.json()).receipt as string };
  };
  assert.equal((await post('/vision')).status, 403);
  const vr = await grant('/vision');
  assert.equal((await post('/vision', { ...vr, 'X-Visora-Session': randomUUID() })).status, 403);
  const v = await post('/vision', vr); assert.equal(v.status, 200);
  const result = await v.json(); assert.deepEqual(result.advice, advice);
  assert.equal((await post('/vision', vr)).status, 403);
  const proof = { 'X-Visora-Advice-Sha256': result.adviceSha256 };
  assert.equal((await post('/image/future20/consent', { ...proof, 'X-Visora-Choice': 'plus-20' })).status, 403);
  let parent = '';
  for (const slot of ['outfit', 'hair', 'glasses', 'future10', 'future20'] as const) {
    const url = slot === 'outfit' ? '/image' : `/image/${slot}`;
    const headers: Record<string, string> = slot === 'outfit' ? { 'X-Visora-Outfit-Sha256': result.outfitSha256, 'X-Visora-Brief-Sha256': result.briefSha256 } :
      { ...proof, 'X-Visora-Choice': mainPortraits[slot].choice, ...(slot === 'future20' && { 'X-Visora-Parent-Sha256': parent }) };
    assert.equal((await post(url, headers)).status, 403);
    const consent = await grant(url, headers);
    const rs = await Promise.all([post(url, consent), post(url, consent)]);
    assert.deepEqual(rs.map(r => r.status).sort(), [200, 403]);
    const image = rs.find(r => r.ok)!; const output = sha256(Buffer.from(await image.arrayBuffer()));
    assert.equal(image.headers.get('x-visora-output-sha256'), output);
    if (slot === 'future10') parent = output;
    if (slot === 'future20') assert.equal(image.headers.get('x-visora-parent-sha256'), parent);
  }
  assert.equal(posts.length, 6);
  assert.match(posts[2].payload.prompt, new RegExp(advice.hair[0].title));
  assert.match(posts[3].payload.prompt, new RegExp(advice.glasses.title));
  const evidence = join(opts.root, 'runs', receipt.runId);
  assert.equal((await readdir(evidence)).length, 23);
  const plus20 = JSON.parse(await readFile(join(evidence, 'image-future20-result.json'), 'utf8'));
  assert.equal(plus20.parentSha, parent); assert.equal(plus20.adviceSha256, result.adviceSha256);
  assert.equal(plus20.sessionSha256, sha256(Buffer.from(session)));
  await assert.rejects(createMainLiveAdapter(opts));
  process.env.VISORA_MAIN_AI_LIVE = 'false';
  assert.equal((await post('/vision/consent')).status, 403);
  assert.equal(posts.length, 6);
});

test('main live stops on gateway failure or expiry without retry; receipt and approval do not dispatch', async t => {
  const { opts, receipt, posts, reject } = await fixture(t);
  await approveMainLive(receipt.runId, receipt.receiptSha256, opts);
  await assert.rejects(createMainLiveAdapter({ ...opts, now: () => receipt.expiresAt }));
  const adapter = await createMainLiveAdapter(opts);
  const signal = new AbortController().signal;
  const advice = await adapter.vision(signal, 'a'.repeat(64)); reject();
  await assert.rejects(adapter.image('outfit', advice, signal));
  await assert.rejects(adapter.image('hair', advice, signal));
  assert.equal(posts.length, 2);
  const failed = JSON.parse(await readFile(join(opts.root, 'runs', receipt.runId, 'image-outfit-failure.json'), 'utf8'));
  assert.equal(failed.httpStatus, 429);
});
