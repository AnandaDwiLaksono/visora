// @historical: Three pinned fictional photorealistic inputs; transport is mocked.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { testWorkspace } from './fixtures.ts';
import { testAdvice as advice } from './vision-fixture.ts';

test('photorealistic Vision CLI pins fixtures, isolates comparisons and stops on transport failure', async () => {
  const cwd = await testWorkspace();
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
