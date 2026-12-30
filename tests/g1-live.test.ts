// @historical: G1/04B pinned input and reviewed metadata.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testWorkspace } from './fixtures.ts';
import { readdir, readFile, rm } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const canary = 'offline-g1-fake-key-never-use';
const env = { VISORA_G1_LAB: 'true', VISORA_G1_SESSION_ID: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', AI_API_KEY: canary, AI_APPROVED_MODELS: 'cx/gpt-6.2-sol' };
const load = async () => {
  // Dynamic import lets the first RED report an assertion rather than a loader crash.
  const module = await import('../backend/g1-live.ts').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || !error.message.includes('g1-live.ts')) throw error;
  });
  assert.ok(module, 'G1 preflight/readiness is not implemented');
  return module;
};

export function metadataStub(version: unknown = '0.6.5'): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'http://localhost:20128');
    assert.equal(new Headers(init?.headers).has('authorization'), false);
    assert.equal(init?.body, undefined);
    assert.equal(init?.redirect, 'error');
    if (url.pathname === '/api/version') return Response.json({ currentVersion: version });
    if (url.pathname === '/v1/models') return Response.json({ data: [{ id: 'cx/gpt-6.2-sol' }] });
    if (url.pathname === '/v1/models/image') return Response.json({ data: [{ id: 'cx/gpt-image-2' }] });
    if (url.pathname === '/v1/models/info') {
      const id = url.searchParams.get('id');
      if (id === 'cx/gpt-6.2-sol') return Response.json({ id, kind: 'llm', endpoint: '/v1/chat/completions' });
      if (id === 'cx/gpt-image-2') return Response.json({ id, kind: 'image', endpoint: '/v1/images/generations', capabilities: ['text2img', 'edit', 'multiImage'] });
    }
    if (['/v1/chat/completions', '/v1/images/generations'].includes(url.pathname)) {
      assert.equal(init?.method, 'OPTIONS');
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'OPTIONS, POST' } });
    }
    assert.fail('Unexpected metadata route');
  };
}

test('offline preflight verifies fixed fixture without network, key or reservation', async () => {
  const { preflightG1 } = await load();
  const before = globalThis.fetch;
  globalThis.fetch = async () => assert.fail('Preflight must not fetch');
  try {
    const result = await preflightG1();
    assert.equal(result.status, 'PREPARED_NO_INFERENCE');
    assert.equal(result.fixtureSha256, '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4');
    assert.deepEqual(result.attempts, { vision: 0, image: 0 });
    for (const tamper of ['input.png', 'vision-selection.json', 'review.json']) {
      await assert.rejects(preflightG1(async path => String(path).endsWith(tamper) ? Buffer.from('not approved') : readFile(path)), /fixture_blocked/);
    }
  } finally { globalThis.fetch = before; }
});

test('readiness issues only a redacted receipt after exact metadata checks; blockers never reserve', async () => {
  const { readinessG1 } = await load();
  const root = await testWorkspace();
  try {
    for (const bad of [{ AI_API_KEY: '' }, { AI_FALLBACK_MODEL: 'other' }, { AI_BASE_URL: 'http://localhost:20129/v1' }, { AI_MODEL: 'gpt-6.2-sol' }, { VISORA_G0_LAB: 'true' }, { VITE_AI_API_KEY: canary }]) {
      await assert.rejects(readinessG1({ env: { ...env, ...bad }, root, request: async () => assert.fail('Blocked config must not use gateway') }), /blocked/);
    }
    for (const version of ['0.6.3', '0.6.5 ', '0.6.5+1', 0.65, null, '0.6.6']) {
      await assert.rejects(readinessG1({ env, root, request: metadataStub(version) }), /version_blocked/);
    }
    const stub = metadataStub();
    for (const failure of [
      (url: URL) => url.pathname === '/api/version' ? new Response(null, { status: 302, headers: { Location: 'http://invalid.test/' } }) : null,
      (url: URL) => url.pathname === '/v1/models/image' ? Response.json({ data: [{ id: 'gpt-image-2' }] }) : null,
      (url: URL) => url.searchParams.get('id') === 'cx/gpt-image-2' ? Response.json({ id: 'cx/gpt-image-2', kind: 'image', endpoint: '/v1/images/edits', capabilities: ['edit'] }) : null,
      (url: URL) => url.pathname === '/v1/images/generations' ? new Response(null, { status: 204, headers: { Allow: 'GET' } }) : null,
    ]) {
      await assert.rejects(readinessG1({ env, root, request: async (input, init) => failure(new URL(String(input))) ?? stub(input, init) }), /blocked/);
    }
    let observedAbort = false;
    await assert.rejects(readinessG1({ env, root, metadataTimeout: 15, request: (_input, init) => {
      assert.ok(init?.signal, 'Metadata request must receive an AbortSignal');
      // Simulate the socket's ref'ed lifetime; the real deadline aborts and cleans up this timer.
      return delay(1_000, new Response(null, { status: 503 }), { signal: init.signal }).catch(error => {
        observedAbort = error.name === 'AbortError' && error.cause?.name === 'TimeoutError';
        throw error;
      });
    } }), { code: 'timeout' });
    assert.ok(observedAbort, 'Metadata mock must receive the deadline abort');
    assert.deepEqual(await readdir(root), []);
    const result = await readinessG1({ env, root, request: stub });
    assert.equal(result.status, 'READY_NO_INFERENCE');
    assert.equal(result.version, '0.6.5');
    assert.deepEqual(result.attempts, { vision: 0, image: 0 });
    const [file] = await readdir(`${root}/readiness`);
    assert.equal(file, `${result.runId}.json`);
    assert.match(result.receiptSha256, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(await readFile(`${root}/readiness/${file}`, 'utf8'), new RegExp(canary));
    assert.deepEqual(await readdir(root), ['readiness']);
  } finally { await rm(root, { recursive: true, force: true }); }
});
