import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { z } from 'zod';
import { aiConfig, complete, ProviderError } from '../backend/provider.ts';
import { createStatusServer } from '../backend/server.ts';

const primary = 'cx/gpt-6.2-sol';
const output = z.strictObject({ answer: z.literal('known') });
const messages = [{ role: 'user' as const, content: 'Synthetic test' }];
const env = { AI_API_KEY: 'fixture-only', AI_MODEL: primary, AI_APPROVED_MODELS: primary };
const code = (expected: string) => (e: unknown) => e instanceof ProviderError && e.code === expected;

test('live config only allows the pinned Vision model and gateway; no app fallback', () => {
  assert.equal(aiConfig(env).model, primary);
  assert.throws(() => aiConfig({ ...env, AI_API_KEY: '' }), code('configuration'));
  assert.throws(() => aiConfig({ ...env, AI_APPROVED_MODELS: 'cx/*' }), code('configuration'));
  assert.throws(() => aiConfig({ ...env, AI_MODEL: 'other/route', AI_APPROVED_MODELS: 'other/route' }), code('configuration'));
  assert.throws(() => aiConfig({ ...env, AI_FALLBACK_MODEL: 'other/route', AI_APPROVED_MODELS: `${primary},other/route` }), code('configuration'));
  assert.throws(() => aiConfig({ ...env, AI_BASE_URL: 'http://example.com/v1' }), code('configuration'));
  assert.throws(() => aiConfig({ ...env, AI_BASE_URL: 'https://example.com/v1' }), code('configuration'));
});

const codexModel = 'cx/gpt-6.2-sol';
const codexGateway = 'http://localhost:20128/v1';
const codexAlias = 'gpt-6.2-sol';
for (const [name, base, requested, returned, succeeds] of [
  ['local exact identifier', codexGateway, codexModel, codexModel, true],
  ['local mapped alias without attestations', codexGateway, codexModel, codexAlias, true],
  ['local unexpected model', codexGateway, codexModel, 'codex/gpt-6.2-sol', false],
  ['unmapped provider on the same gateway', codexGateway, 'other/gpt-6.2-sol', codexAlias, false],
  ['same alias on a different gateway', 'https://gateway.example/v1', codexModel, codexAlias, false],
  ['same alias on a different loopback port', 'http://localhost:20129/v1', codexModel, codexAlias, false],
  ['same alias on a different path', 'http://localhost:20128/other/v1', codexModel, codexAlias, false],
] as const) {
  test(`model identity: ${name}`, async t => {
    const fetchFixture = t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
      assert.equal(url.href, `${base}/chat/completions`);
      assert.equal(JSON.parse(String(init.body)).model, requested);
      return Response.json({ model: returned, choices: [{ finish_reason: 'stop', message: { content: 'VISORA_OK' } }] });
    });
    const config = { base: new URL(base), key: env.AI_API_KEY, model: requested, timeout: 500 };
    const result = complete(config, messages);
    if (succeeds) {
      const completion = await result;
      assert.equal(completion.model, requested);
      assert.equal(completion.data, 'VISORA_OK');
    } else {
      await assert.rejects(result, code('model_mismatch'));
    }
    assert.equal(fetchFixture.mock.callCount(), 1);
  });
}

test('provider response validation, timeout and rejection use one attempt on loopback HTTP', async () => {
  let mode = 'ok'; const calls: string[] = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const { model, stream, response_format } = JSON.parse(raw);
    calls.push(model);
    if (req.url !== '/v1/chat/completions' || req.headers.authorization !== 'Bearer fixture-only' || stream !== false || response_format?.type !== 'json_object') return res.writeHead(400).end();
    if (mode === 'slow') return;
    if (mode === 'auth') return res.writeHead(401).end();
    if (mode === 'quota' && model === primary) return res.writeHead(429).end();
    if (mode === 'redirect') return res.writeHead(307, { Location: '/unapproved' }).end();
    const content = mode === 'bad' ? '{"answer":"known","extra":1}' : '{"answer":"known"}';
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ model: mode === 'wrong' ? 'other/route' : model, choices: [{ finish_reason: 'stop', message: { content } }] }));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const config = { ...aiConfig(env), base: new URL(`http://127.0.0.1:${address.port}/v1`), timeout: 500 };
    assert.deepEqual((await complete(config, messages, output)).data, { answer: 'known' });
    for (const [scenario, reason] of [['bad','invalid_response'], ['wrong','model_mismatch'], ['auth','provider_http'], ['redirect','provider_http'], ['quota','provider_http'], ['slow','timeout']]) {
      mode = scenario; calls.length = 0;
      await assert.rejects(complete(config, messages, output), code(reason)); assert.deepEqual(calls, [primary]);
    }
  } finally { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); }
});

test('public status is truthful; analysis uploads are rejected', async () => {
  const server = createStatusServer().listen(0, '127.0.0.1'); await once(server,'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const status = await fetch(`${base}/api/status`);
    assert.equal(status.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await status.json(), { visionAnalysis: 'blocked', photoTransfer: false });
    const denied = await fetch(`${base}/api/analysis`, { method: 'POST', body: 'synthetic' });
    assert.equal(denied.status, 503); assert.deepEqual(await denied.json(), { error: 'vision_unverified' });
  } finally { await new Promise<void>(r => server.close(() => r())); }
});

test('hybrid fixture is opt-in; user analysis cannot reach the provider', async () => {
  const server = createStatusServer().listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const blocked = await fetch(`${base}/api/analysis/fixture`, { method: 'POST' });
    assert.equal(blocked.status, 503);
    assert.deepEqual(await blocked.json(), { error: 'fixture_disabled' });
    const payload = await fetch(`${base}/api/analysis/fixture`, { method: 'POST', body: '{"face":"not forwarded"}' });
    assert.equal(payload.status, 400);
  } finally { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); }
});
