import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createServer } from 'vite';
import { visoraConfig } from '../vite.config.ts';
import { reportAdviceSchema } from '../src/style-advice.ts';

const flag = 'VISORA_MAIN_AI_STUB';
const path = '/_visora/offline/vision';

test('main Vision and Image enforce one-shot, purpose, lineage, revocation and expiry', async t => {
  const previous = process.env[flag];
  process.env[flag] = 'true';
  const cfg = visoraConfig()({ command: 'serve', mode: 'development', isPreview: false });
  if (previous === undefined) delete process.env[flag]; else process.env[flag] = previous;
  const server = await createServer({ ...cfg, configFile: false, envDir: false, optimizeDeps: { noDiscovery: true }, server: { ...cfg.server, host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  try {
    const address = server.httpServer!.address();
    assert.ok(address && typeof address === 'object');
    const origin = `http://127.0.0.1:${address.port}`;
    const runId = randomUUID();
    const request = (url: string, extra = {}, method = 'POST', body?: string) => fetch(`${origin}${url}`, {
      method, headers: { Origin: origin, 'X-Visora-Run': runId, 'X-Visora-Notice': 'offline-v1', ...extra }, body,
    });
    assert.equal((await request(path)).status, 403, 'direct dispatch');
    assert.equal((await request(`${path}/consent`, { Origin: 'https://invalid.example' })).status, 403);
    assert.equal((await request(`${path}/consent`, {}, 'POST', 'synthetic-private-canary')).status, 400);
    const grant = await request(`${path}/consent`);
    assert.equal(grant.status, 200);
    assert.equal(grant.headers.get('cache-control'), 'no-store');
    const { receipt } = await grant.json();
    const proof = { 'X-Visora-Receipt': receipt };
    assert.equal((await request(path, { ...proof, 'X-Visora-Run': randomUUID() })).status, 403);
    assert.equal((await request(path, { ...proof, 'X-Visora-Notice': 'stale-notice' })).status, 403);
    const results = await Promise.all([request(path, proof), request(path, proof)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 403]);
    const result = await results.find(r => r.ok)!.json();
    assert.deepEqual([result.runId, result.stageId, result.parentStageId], [runId, 'vision-result', 'vision-attempt']);
    assert.ok(reportAdviceSchema.safeParse(result.advice).success);
    const slots = [
      ['hair', 'belah-samping-taper', 'df4d9e5bd3d8d7991421f93c89a6c3548037f40fdd45a4bd947c22fb6fa2564b'],
      ['glasses', 'soft-square-charcoal', '8c6319a5992217250e703fb7595ece49f9203b748d2c161377d69d4df8dec2ac'],
      ['future10', 'plus-10', '5c3dd90916f070c27e5af6325ef6f34682361391eb6c0082873cbfb345c916f1'],
      ['future20', 'plus-20', 'eeefc643ad38644dca4b119a398b273f21c0f1620a57b8de142e96397c369f8c'],
    ] as const;
    for (const [slot, choice, output] of slots) {
      const url = `/_visora/offline/image/${slot}`;
      const headers = { 'X-Visora-Choice': choice, 'X-Visora-Advice-Sha256': result.adviceSha256,
        ...(slot === 'future20' && { 'X-Visora-Parent-Sha256': slots[2][2] }) };
      assert.equal((await request(url, headers)).status, 403);
      assert.equal((await request(`${url}/consent`, { ...headers, 'X-Visora-Choice': 'unknown' })).status, 403);
      if (slot === 'future10') assert.equal((await request('/_visora/offline/image/future20/consent', {
        ...headers, 'X-Visora-Choice': 'plus-20', 'X-Visora-Parent-Sha256': slots[2][2],
      })).status, 403, '+20 cannot precede +10, even with the correct public digest');
      const grant = await request(`${url}/consent`, headers);
      assert.equal(grant.status, 200, slot);
      const auth = { ...headers, 'X-Visora-Receipt': (await grant.json()).receipt };
      assert.equal((await request(url, { ...auth, 'X-Visora-Run': randomUUID() })).status, 403);
      assert.equal((await request(url, { ...auth, 'X-Visora-Choice': 'foreign' })).status, 403);
      const responses = await Promise.all([request(url, auth), request(url, auth)]);
      assert.deepEqual(responses.map(r => r.status).sort(), [200, 403]);
      const png = responses.find(r => r.ok)!;
      assert.equal(png.headers.get('x-visora-output-sha256'), output);
      assert.equal(png.headers.get('x-visora-parent'), slot === 'future20' ? 'image-future10-result' : 'vision-result');
      assert.equal(png.headers.get('x-visora-width'), '1254');
      assert.equal(png.headers.get('x-visora-slot'), slot);
      assert.ok((await png.arrayBuffer()).byteLength > 0);
    }
    const image = '/_visora/offline/image';
    assert.equal((await request(image, proof)).status, 403, 'Vision receipt cannot authorize Image');
    assert.equal((await request(`${image}/consent`, { 'X-Visora-Run': randomUUID() })).status, 403, 'Image cannot precede Vision');
    const lineage = { 'X-Visora-Outfit-Sha256': result.outfitSha256, 'X-Visora-Brief-Sha256': result.briefSha256 };
    assert.equal((await request(`${image}/consent`, { ...lineage, 'X-Visora-Brief-Sha256': '0'.repeat(64) })).status, 403);
    const imageConsent = await request(`${image}/consent`, lineage);
    assert.equal(imageConsent.status, 200);
    const imageReceipt = (await imageConsent.json()).receipt;
    assert.equal((await request(image, { ...lineage, ...proof })).status, 403);
    const imageResult = await request(image, { ...lineage, 'X-Visora-Receipt': imageReceipt });
    assert.equal(imageResult.status, 200);
    assert.equal(imageResult.headers.get('x-visora-run'), runId);
    assert.equal(imageResult.headers.get('x-visora-parent'), 'vision-result');
    assert.equal(imageResult.headers.get('x-visora-output-sha256'), 'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487');
    assert.equal((await request(image, { ...lineage, 'X-Visora-Receipt': imageReceipt })).status, 403);
    assert.equal((await request(`${path}/consent`)).status, 403, 'no implicit rearm');
    const other = randomUUID();
    const pending = await request(`${path}/consent`, { 'X-Visora-Run': other });
    const pendingReceipt = (await pending.json()).receipt;
    assert.equal((await request('/_visora/offline/run', { 'X-Visora-Run': other }, 'DELETE')).status, 204);
    assert.equal((await request(path, { 'X-Visora-Run': other, 'X-Visora-Receipt': pendingReceipt })).status, 403);
    const clock = Date.now();
    const expired = randomUUID();
    const expiring = await request(`${path}/consent`, { 'X-Visora-Run': expired });
    const expiredReceipt = (await expiring.json()).receipt;
    const mocked = t.mock.method(Date, 'now', () => clock + 301_000);
    try { assert.equal((await request(path, { 'X-Visora-Run': expired, 'X-Visora-Receipt': expiredReceipt })).status, 403); }
    finally { mocked.mock.restore(); }
  } finally { await server.close(); }
});

test('stub excluded from default dev, invalid flags, preview and production build', () => {
  const dev = { command: 'serve', mode: 'development', isPreview: false } as const;
  const old = process.env[flag];
  const enabled = (arg: Parameters<ReturnType<typeof visoraConfig>>[0]) => visoraConfig()(arg).define['import.meta.env.VISORA_MAIN_AI_STUB'];
  try {
    delete process.env[flag]; assert.equal(enabled(dev), 'false');
    process.env[flag] = 'TRUE'; assert.equal(enabled(dev), 'false');
    process.env[flag] = 'true'; assert.equal(enabled({ ...dev, isPreview: true }), 'false');
    assert.equal(enabled({ command: 'build', mode: 'production', isPreview: false }), 'false');
  } finally { if (old === undefined) delete process.env[flag]; else process.env[flag] = old; }
});
