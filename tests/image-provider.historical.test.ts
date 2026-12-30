// @historical: Benchmark 01 pinned fictional input; transport is mocked.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quadrantPng } from '../backend/fixture.ts';
import { testWorkspace } from './fixtures.ts';

const encoded = quadrantPng([3,1,2,0]).split(',')[1];

test('benchmark 01 sends only the pinned fictional fixture once without audit assertions', async () => {
  const cwd = await testWorkspace();
  const root = 'artifacts/visora-mvp33/benchmark-01';
  const path = (name: string) => join(cwd, root, name);
  const cli = fileURLToPath(new URL('../backend/portrait-benchmark.ts', import.meta.url));
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  // Intercept every fetch: even a regression cannot contact the real gateway.
  const stub = `globalThis.fetch = async (url, init) => {
    if (String(url) === 'http://localhost:20128/api/version' && !init?.method) return Response.json({ currentVersion: '0.6.3' });
    if (String(url) !== 'http://localhost:20128/v1/images/generations' || init.method !== 'POST') throw new Error('unexpected fetch');
    const { appendFileSync } = await import('node:fs');
    appendFileSync('requests.jsonl', init.body + '\\n');
    return Response.json({ created: 1_798_000_000, data: [{ b64_json: '${encoded}' }] });
  };`;
  const run = (key: string, ...args: string[]) => {
    const result = spawnSync(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(stub)}`, cli, ...(args.length ? args : ['--retry'])], { cwd, env: { ...env, AI_API_KEY: key }, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.stderr, '');
    return { exit: result.status, result: JSON.parse(result.stdout) };
  };
  try {
    await mkdir(path('live'), { recursive: true });
    await writeFile(path('input.png'), Buffer.from(encoded, 'base64'));
    const original = JSON.stringify({ status: 'PENDING_VISUAL_AND_ROUTE_REVIEW', inferenceAttempts: 1, requestedModel: 'cx/gpt-image-2', inputSha256: '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4', output: `${root}/live/output.png` });
    await writeFile(path('live/results.json'), original);
    await writeFile(path('live/output.png'), Buffer.from(encoded, 'base64'));
    assert.deepEqual(run('local-test-only'), { exit: 1, result: { status: 'FAILED', error: 'fixture_digest_mismatch', inferenceAttempts: 0 } });
    await copyFile(`${root}/input.png`, path('input.png'));
    assert.deepEqual(run(''), { exit: 1, result: { status: 'BLOCKED', missing: ['AI_API_KEY'], inferenceAttempts: 0 } });
    const first = run('local-test-only');
    assert.equal(first.exit, 0);
    assert.equal(first.result.inferenceAttempts, 1);
    assert.deepEqual(run('local-test-only'), { exit: 1, result: { status: 'FAILED', error: 'already_reserved', inferenceAttempts: 0 } });
    const requests = (await readFile(join(cwd, 'requests.jsonl'), 'utf8')).trim().split('\n');
    assert.equal(requests.length, 1);
    const body = JSON.parse(requests[0]);
    assert.equal(body.model, 'cx/gpt-image-2');
    assert.equal(body.n, 1);
    assert.equal(body.images, undefined);
    assert.equal(body.image, `data:image/png;base64,${(await readFile(path('input.png'))).toString('base64')}`);
    assert.match(body.prompt, /short, neat 60:40 side part/i);
    assert.match(body.prompt, /both sides/i);
    assert.match(body.prompt, /low taper around the temples and sideburns/i);
    assert.match(body.prompt, /5–7 cm/i);
    assert.equal(await readFile(path('live/results.json'), 'utf8'), original);
    assert.deepEqual(await readFile(path('live/output.png')), Buffer.from(encoded, 'base64'));
    assert.equal(JSON.parse(await readFile(path('retry-01/results.json'), 'utf8')).status, 'PENDING_VISUAL_REVIEW');
    // No subsequent POST until the previous visual review is explicitly accepted.
    assert.equal(run('local-test-only', '--stage', '02', '--live').result.error, 'previous_review_required');
    await writeFile(path('retry-01/review.json'), JSON.stringify({ verdict: 'PASS_WITH_LIMITATIONS', approvedUse: 'Fictional MVP hairstyle inspiration only' }));
    for (const [stage, target] of [['02', /short comma/i], ['03', /charcoal/i], ['04', /navy/i]] as const) {
      const dry = run('', '--stage', stage);
      assert.equal(dry.result.status, 'PREPARED_NO_INFERENCE');
      assert.equal(dry.result.inferenceAttempts, 0);
      assert.match(dry.result.prompt, target);
      assert.equal(run('', '--stage', stage, '--live').result.status, 'BLOCKED');
      const live = run('local-test-only', '--stage', stage, '--live');
      assert.equal(live.exit, 0);
      assert.equal(live.result.inferenceAttempts, 1);
      assert.equal(run('local-test-only', '--stage', stage, '--live').result.error, 'already_reserved');
      const stageDir = join(cwd, `artifacts/visora-mvp33/benchmark-${stage}/live`);
      const result = JSON.parse(await readFile(join(stageDir, 'results.json'), 'utf8'));
      assert.equal(result.inputSha256, '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4');
      assert.equal(run('local-test-only', '--stage', String(Number(stage) + 1).padStart(2, '0'), '--live').result.error, 'previous_review_required');
      await writeFile(join(stageDir, 'review.json'), JSON.stringify({ verdict: 'PASS' }));
    }
    const blocked = (stage: string) => assert.deepEqual(run('local-test-only', '--stage', stage, '--live'), { exit: 1, result: { status: stage === '06' ? 'BLOCKED' : 'FAILED', error: 'previous_review_required', inferenceAttempts: 0 } });
    blocked('05'); // Historical upper-body PASS cannot unlock 05.
    blocked('06');
    const gate = join(cwd, 'artifacts/visora-mvp33/benchmark-04B');
    await mkdir(gate);
    for (const fake of [{ verdict: 'PASS' }, { verdict: 'PASS', approvedBy: 'Project Owner', modes: { 'face-only': { verdict: 'PASS' } } }, { verdict: 'PASS', approvedBy: 'Project Owner', modes: { 'face-only': '0'.repeat(64), 'body-reference': '1'.repeat(64) } }]) {
      await writeFile(join(gate, 'review.json'), JSON.stringify(fake));
      blocked('05');
    }
    const all = (await readFile(join(cwd, 'requests.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.equal(all.length, 4);
    assert.ok(all.every(request => request.model === body.model && request.n === 1 && request.image === body.image && request.images === undefined));
  } finally { await rm(cwd, { recursive: true, force: true }); }
});
