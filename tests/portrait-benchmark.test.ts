// @historical: Pinned Stage 01 fictional input required even with mock transport.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { testWorkspace } from './fixtures.ts';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { quadrantPng } from '../backend/fixture.ts';
import { benchmarkRoot, faceDigest, faceFixture, sha256 } from '../backend/outfit-review.ts';

const previous = `${benchmarkRoot}/benchmark-05/live`;
const output = `${previous}/output.png`;
const image = quadrantPng([0, 1, 2, 3]).split(',')[1];
const result = { stage: '05', status: 'PENDING_VISUAL_REVIEW', inferenceAttempts: 1, requestedModel: 'cx/gpt-image-2', input: faceFixture, inputSha256: faceDigest, output };
const cli = resolve('backend/portrait-benchmark.ts');
const versionGet = ['http://localhost:20128/api/version', 'GET'];
const inferencePost = ['http://localhost:20128/v1/images/generations', 'POST'];
// Stub every fetch; even a gate regression cannot reach 9Router or a live provider.
const stub = `globalThis.fetch = async (url, init) => {
  const { appendFileSync, readFileSync } = await import('node:fs');
  appendFileSync('fetches.jsonl', JSON.stringify([String(url), init?.method ?? 'GET']) + '\\n');
  if (String(url) === 'http://localhost:20128/api/version' && !init?.method) {
    if (init.redirect !== 'error' || init.headers || init.body) throw Error('invalid metadata request');
    if (process.env.STUB_VERSION === 'timeout') {
      const { setTimeout } = await import('node:timers/promises');
      await setTimeout(12_000, undefined, { signal: init.signal });
      throw Error('metadata deadline did not abort');
    }
    if (process.env.STUB_VERSION === 'http-error') return new Response('{"currentVersion":"0.6.3"}', { status: 503 });
    return new Response(process.env.STUB_VERSION);
  }
  if (String(url) !== 'http://localhost:20128/v1/images/generations' || init?.method !== 'POST') throw Error('unexpected fetch');
  const body = JSON.parse(init.body);
  if (body.n !== 1 || body.model !== 'cx/gpt-image-2' || body.image !== 'data:image/png;base64,' + readFileSync('${faceFixture}').toString('base64') || body.output_format !== 'png' || body.response_format !== 'b64_json' || body.images !== undefined || init.headers.Authorization !== 'Bearer stub-only' || init.redirect !== 'error') throw Error('invalid fixture request');
  if (process.env.STUB_IMAGE_ERROR) return Response.json({ created: 1, data: [] });
  return Response.json({ created: 1, data: [{ b64_json: '${image}' }] });
};`;

async function workspace(t: TestContext, { changes, badResult, badPng, missingOutput }: {
  changes?: object | null; badResult?: boolean; badPng?: boolean; missingOutput?: boolean;
} = {}) {
  const cwd = await testWorkspace();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const path = (file: string) => join(cwd, file);
  await mkdir(join(path(faceFixture), '..'), { recursive: true });
  await copyFile(faceFixture, path(faceFixture));
  await mkdir(path(previous), { recursive: true });
  const raw = Buffer.from(JSON.stringify(badResult ? { ...result, stage: '04' } : result));
  const png = badPng ? Buffer.from('not a PNG') : Buffer.from(image, 'base64');
  await writeFile(path(`${previous}/results.json`), raw);
  if (!missingOutput) await writeFile(path(output), png);
  if (changes !== null) await writeFile(path(`${previous}/review.json`), JSON.stringify({ verdict: 'PASS_WITH_LIMITATIONS', approvedBy: 'Project Owner', inputSha256: faceDigest, resultSha256: sha256(raw), outputSha256: sha256(png), ...changes }));
  const run = (intent?: string, metadata = '{"currentVersion":"0.6.3"}', key = 'stub-only', stage = '06', imageError = false) => {
    const child = spawnSync(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(stub)}`, cli, '--stage', stage, ...(intent ? [intent] : [])], {
      cwd, encoding: 'utf8', timeout: 15_000, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, AI_API_KEY: key, STUB_VERSION: metadata, ...(imageError && { STUB_IMAGE_ERROR: '1' }) },
    });
    assert.ifError(child.error);
    assert.equal(child.stderr, '');
    assert.ok(!child.stdout.includes('stub-only'));
    return { exit: child.status, ...JSON.parse(child.stdout) };
  };
  const fetches = path('fetches.jsonl');
  const calls = async () => existsSync(fetches) ? (await readFile(fetches, 'utf8')).trim().split('\n').map(line => JSON.parse(line)) : [];
  return { path, run, calls, liveDir: path(`${benchmarkRoot}/benchmark-06/live`) };
}

for (const { name, changes, allow, badResult, badPng, missingOutput } of [
  { name: 'PASS', changes: { verdict: 'PASS' }, allow: true },
  { name: 'PASS_WITH_LIMITATIONS', allow: true },
  { name: 'FAIL', changes: { verdict: 'FAIL' } },
  { name: 'pending review', changes: { verdict: 'PENDING_VISUAL_REVIEW' } },
  { name: 'missing review', changes: null },
  { name: 'invalid owner', changes: { approvedBy: 'Operator' } },
  { name: 'missing owner', changes: { approvedBy: undefined } },
  { name: 'wrong baseline hash', changes: { inputSha256: '0'.repeat(64) } },
  { name: 'wrong results hash', changes: { resultSha256: '0'.repeat(64) } },
  { name: 'wrong output hash', changes: { outputSha256: '0'.repeat(64) } },
  { name: 'missing output hash', changes: { outputSha256: undefined } },
  { name: 'missing output evidence', missingOutput: true },
  { name: 'invalid PNG despite matching hash', badPng: true },
  { name: 'wrong evidence stage despite matching hash', badResult: true },
]) {
  test(`Benchmark 06 ${allow ? 'allows' : 'blocks'} ${name} offline and on the stubbed live path`, async t => {
    const { run, calls, liveDir } = await workspace(t, { changes, badResult, badPng, missingOutput });
    const preflight = run(undefined, '', '');
    assert.deepEqual(await calls(), []);
    assert.equal(existsSync(liveDir), false);
    const live = run('--live');
    if (allow) {
      assert.deepEqual([preflight.exit, preflight.status, preflight.inferenceAttempts], [0, 'PREPARED_NO_INFERENCE', 0]);
      assert.deepEqual([live.exit, live.status, live.inferenceAttempts], [0, 'PENDING_VISUAL_REVIEW', 1]);
      assert.deepEqual(await calls(), [versionGet, inferencePost]);
    } else {
      const blocked = { exit: 1, status: 'FAILED', error: 'previous_review_required', inferenceAttempts: 0 };
      assert.deepEqual(preflight, blocked);
      assert.deepEqual(live, { ...blocked, status: 'BLOCKED' });
      assert.deepEqual(run('--live-readiness'), { ...blocked, status: 'BLOCKED' });
      assert.deepEqual(await calls(), []);
      assert.equal(existsSync(liveDir), false);
    }
  });
}

for (const version of ['0.6.3', '0.6.5']) {
  test(`Benchmark 06 allows ${version}, records it separately from transport, and never reserves on readiness`, async t => {
    const { run, calls, liveDir } = await workspace(t);
    const metadata = JSON.stringify({ currentVersion: version });
    const readiness = run('--live-readiness', metadata);
    assert.deepEqual([readiness.exit, readiness.status, readiness.stage, readiness.inferenceAttempts], [0, 'READY_NO_INFERENCE', '06', 0]);
    assert.deepEqual([readiness.gatewayVersion, readiness.apiKeyPresent, readiness.dependencyGate, readiness.reservation], [version, true, 'PASS', 'UNRESERVED']);
    assert.deepEqual(await calls(), [versionGet]);
    assert.equal(existsSync(liveDir), false);
    const live = run('--live', metadata);
    assert.deepEqual([live.exit, live.status, live.inferenceAttempts], [0, 'PENDING_VISUAL_REVIEW', 1]);
    const evidence = JSON.parse(await readFile(join(liveDir, 'results.json'), 'utf8'));
    assert.deepEqual([evidence.gatewayVersion, evidence.transportContract], [version, '9router-codex-v063']);
    assert.equal(run('--live-readiness', metadata).error, 'already_reserved');
    assert.equal(run('--live', metadata).error, 'already_reserved');
    assert.deepEqual(await calls(), [versionGet, versionGet, inferencePost, versionGet]);
  });
}

for (const [name, metadata] of [
  ...['0.6.4', '0.6.6', '0.7.0', '0.6.5-rc.1', '0.6.5+build', 'v0.6.5', ' 0.6.5', '', 0.65, null].map(value => [JSON.stringify(value), JSON.stringify({ currentVersion: value, latestVersion: '0.6.5' })]),
  ['missing currentVersion', '{"latestVersion":"0.6.5"}'], ['array', '[{"currentVersion":"0.6.5"}]'], ['null JSON', 'null'],
  ['invalid JSON', '{'], ['HTTP error', 'http-error'], ['timeout', 'timeout'],
]) {
  test(`Benchmark 06 blocks ${name} without reservation or inference`, async t => {
    const { run, calls, liveDir } = await workspace(t);
    const readiness = run('--live-readiness', metadata);
    assert.deepEqual([readiness.exit, readiness.status, readiness.inferenceAttempts], [1, 'BLOCKED', 0]);
    const live = run('--live', metadata);
    assert.deepEqual([live.exit, live.status, live.inferenceAttempts], [1, 'BLOCKED', 0]);
    assert.deepEqual(await calls(), [versionGet, versionGet]);
    assert.equal(existsSync(liveDir), false);
  });
}

test('Benchmark 06 readiness reports verified metadata but blocks absent or malformed credentials', async t => {
  const { run, calls, liveDir } = await workspace(t);
  for (const key of ['', 'bad\nkey']) {
    const readiness = run('--live-readiness', '{"currentVersion":"0.6.5"}', key);
    assert.deepEqual([readiness.exit, readiness.status, readiness.apiKeyPresent, readiness.gatewayVersion, readiness.inferenceAttempts], [1, 'BLOCKED', false, '0.6.5', 0]);
    assert.deepEqual(readiness.missing, ['AI_API_KEY']);
  }
  assert.deepEqual(await calls(), [versionGet, versionGet]);
  assert.equal(existsSync(liveDir), false);
});

test('Benchmark 06 failure evidence retains actual version after the single stubbed POST', async t => {
  const { run, calls, liveDir } = await workspace(t);
  const live = run('--live', '{"currentVersion":"0.6.5"}', 'stub-only', '06', true);
  assert.deepEqual([live.exit, live.status, live.error, live.inferenceAttempts], [1, 'FAILED', 'invalid_response', 1]);
  const evidence = JSON.parse(await readFile(join(liveDir, 'results.json'), 'utf8'));
  assert.deepEqual([evidence.gatewayVersion, evidence.transportContract, evidence.status], ['0.6.5', '9router-codex-v063', 'FAILED']);
  assert.deepEqual(await calls(), [versionGet, inferencePost]);
  assert.equal(existsSync(join(liveDir, 'output.png')), false);
});

test('Benchmark 03 still pins 0.6.3 and does not expose Stage 06 readiness', async t => {
  const { path, run, calls } = await workspace(t);
  const prior = `${benchmarkRoot}/benchmark-02/live`;
  const destination = path(`${benchmarkRoot}/benchmark-03/live`);
  await mkdir(path(prior), { recursive: true });
  await writeFile(path(`${prior}/results.json`), JSON.stringify({ ...result, stage: '02', output: `${prior}/output.png` }));
  await writeFile(path(`${prior}/review.json`), '{"verdict":"PASS"}');
  await writeFile(path(`${prior}/output.png`), Buffer.from(image, 'base64'));
  const run03 = (intent: string, currentVersion: string) => run(intent, JSON.stringify({ currentVersion }), 'stub-only', '03');
  assert.equal(run03('--live-readiness', '0.6.3').exit, 1);
  assert.deepEqual(await calls(), []);
  assert.deepEqual(run03('--live', '0.6.5'), { exit: 1, status: 'FAILED', error: 'configuration', inferenceAttempts: 0 });
  assert.equal(existsSync(destination), false);
  assert.equal(run03('--live', '0.6.3').exit, 0);
  const evidence = JSON.parse(await readFile(join(destination, 'results.json'), 'utf8'));
  assert.equal(evidence.gatewayVersion, undefined);
  assert.deepEqual(await calls(), [versionGet, versionGet, inferencePost]);
});
