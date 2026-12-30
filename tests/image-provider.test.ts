import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quadrantPng } from '../backend/fixture.ts';
import { createImageFixtureAdapter } from '../backend/image-provider.ts';

const id = 'test/synthetic-grid';
const encoded = quadrantPng([3,1,2,0]).split(',')[1];

test('benchmark 01 sends only the pinned fictional fixture once without audit assertions', async () => {
  const cwd = await mkdtemp(resolve('artifacts/visora-benchmark-test-'));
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

test('image fixture adapter separates generate and edit, gates requests and fails closed', async () => {
  const seen: { path?: string; body: Buffer; auth?: string; mime?: string }[] = [];
  let invalid = false;
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    seen.push({ path: req.url, body: Buffer.concat(chunks), auth: req.headers.authorization, mime: req.headers['content-type'] });
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ model: invalid ? 'unknown' : id, data: [{ b64_json: encoded }] }));
  }).listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const config = { base: new URL(`http://127.0.0.1:${address.port}/v1`), model: id, key: 'fixture-only' };
    assert.throws(() => createImageFixtureAdapter({ ...config, key: 'bad\nkey' }), /configuration/);
    assert.throws(() => createImageFixtureAdapter({ ...config, base: new URL('https://example.invalid/v1') }), /configuration/);
    assert.equal(seen.length,0);
    const adapter = createImageFixtureAdapter(config);
    const generated = await adapter('generate'); const edited = await adapter('edit');
    for (const result of [generated, edited]) { assert.equal(result.model,id); assert.equal(result.png.readUInt32BE(16),256); assert.equal(result.png.toString('base64'),encoded); }
    assert.deepEqual(seen.map(x=>x.path),['/v1/images/generations','/v1/images/edits']);
    assert.ok(seen.every(x=>x.auth==='Bearer fixture-only'));
    assert.equal(JSON.parse(seen[0].body.toString()).model,id);
    assert.match(seen[1].mime ?? '', /^multipart\/form-data;/);
    assert.ok(seen[1].body.includes(Buffer.from(quadrantPng([0,1,2,3]).split(',')[1],'base64')));
    invalid = true; await assert.rejects(adapter('generate'), /invalid_response/);
    const out = 'artifacts/visora-mvp2'; await mkdir(out,{recursive:true});
    await writeFile(`${out}/stub-image-fixture.png`,edited.png);
    await writeFile(`${out}/stub-image-test.json`,JSON.stringify({ source:'localhost test stub; prebuilt synthetic quadrant fixture; NOT generated by 9Router', generate:'transport PASS', edit:'transport PASS', exactModel:'PASS', rejectedInvalidCredential:'PASS', rejectedWrongModel:'PASS' },null,2));
  } finally { server.closeAllConnections(); await new Promise<void>(resolve=>server.close(()=>resolve())); }
});

test('9Router v0.6.3 Codex fixture uses JSON references and rejects conflicting model echoes', async () => {
  const model = 'cx/gpt-image-2';
  const seen: { path?: string; mime?: string; body: Record<string, unknown> }[] = [];
  let response: object = { created: 1_798_000_000, data: [{ b64_json: encoded }] };
  let status = 200;
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    seen.push({ path: req.url, mime: req.headers['content-type'], body: JSON.parse(Buffer.concat(chunks).toString()) });
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(response));
  }).listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const config = { base: new URL(`http://127.0.0.1:${address.port}/v1`), model, key: 'fixture-only', transport: '9router-codex-v063' as const };
    assert.throws(() => createImageFixtureAdapter({ ...config, model: id }), /configuration/);
    const adapter = createImageFixtureAdapter(config);
    const generated = await adapter('generate'); const edited = await adapter('edit');
    assert.equal(generated.reportedModel, null);
    assert.equal(edited.png.toString('base64'), encoded);
    assert.deepEqual(seen.map(x => [x.path, x.mime, x.body.model]), Array(2).fill(['/v1/images/generations', 'application/json', model]));
    assert.equal(seen[0].body.image, undefined);
    assert.equal(seen[1].body.image, quadrantPng([0, 1, 2, 3]));
    const reference = Buffer.from(encoded, 'base64');
    await adapter('edit', undefined, { reference, prompt: 'Edit only the hair: 60:40 side part.' });
    assert.equal(seen.length, 3);
    assert.equal(seen[2].body.image, `data:image/png;base64,${encoded}`);
    assert.equal(seen[2].body.prompt, 'Edit only the hair: 60:40 side part.');
    await assert.rejects(adapter('edit', undefined, { reference: Buffer.from('not PNG'), prompt: 'test' }), /configuration/);
    await assert.rejects(adapter('generate', undefined, { reference, prompt: 'test' }), /configuration/);
    assert.equal(seen.length, 3);
    response = { ...response, model: id };
    await assert.rejects(adapter('edit'), /invalid_response/);
    response = { data: [{ b64_json: encoded }] };
    await assert.rejects(adapter('generate'), /invalid_response/);
    for (const rejection of [401, 403, 429]) {
      status = rejection;
      const calls: number = seen.length;
      await assert.rejects(adapter('edit'), { code: 'provider_http', status: rejection });
      assert.equal(seen.length, calls + 1);
    }
    await assert.rejects(adapter('edit', AbortSignal.abort()), { code: 'timeout' });
  } finally { server.closeAllConnections(); await new Promise<void>(resolve=>server.close(()=>resolve())); }
});
