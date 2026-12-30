// @historical: Pinned face and approved 04B PNG; must run without Node network permission.
import assert from 'node:assert/strict';
import test from 'node:test';
import { lstat, mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { faceFixture, outfitRoot, sha256 } from '../backend/outfit-review.ts';
import { localOutfit, outfitPrompt } from '../src/outfit.ts';

const load = async () => {
  const api = await import('../scripts/ep-provenance.ts').catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ERR_MODULE_NOT_FOUND' || !e.message.includes('ep-provenance.ts')) throw e;
  });
  assert.ok(api, 'offline evidence runner/verifier is missing');
  return api;
};
const base = 'artifacts/visora-g2-provenance';
const fixture = await readFile(faceFixture);
const png = await readFile(`${outfitRoot}/face-only/live/output.png`);
const outfit = { ...localOutfit({ context: 'formal', fit: 'slim', palette: 'cool' }), title: 'Fixture · Blazer biru', reason: 'Lapisan ringan.\nPilih ulang sesuai suasana.' };
const options = { fixture, vision: async () => outfit, image: async () => png };
const errorCode = (code: string) => ({ message: code });
const attemptFile = '05-image-attempt.json';
const offline = { skip: process.permission && !process.permission.has('net') ? false : 'requires dedicated offline EP test command' };

test('EP-01 stage chain rejects foreign runs, duplicate stage and changed order', offline, async t => {
  const ep = await load();
  const a = await ep.runSynthetic(options), b = await ep.runSynthetic(options);
  t.after(async () => { for (const { runId } of [a, b]) await rm(join(base, runId), { recursive: true }); });
  const path = join(base, a.runId, attemptFile);
  const src = await readFile(path);
  const replace = (body: string | Buffer) => writeFile(path, body);
  await ep.verifyTechnical(a.runId);
  await replace(await readFile(join(base, b.runId, attemptFile)));
  await assert.rejects(ep.verifyTechnical(a.runId), errorCode('EP01_STAGE'));
  const record = JSON.parse(src.toString());
  for (const mutation of [{ stageId: 'vision-result' }, { parentStageId: 'readiness' }, { seq: 2 }, { utc: new Date(0).toISOString() }]) {
    await replace(ep.canonical({ ...record, ...mutation }));
    await assert.rejects(ep.verifyTechnical(a.runId), errorCode('EP01_STAGE'));
  }
  await replace(src);
});

test('EP-02 canonical UTF-8 golden bytes; reject duplicates/ambiguity; exact dispatch brief', offline, async t => {
  const ep = await load();
  const vector = { '💡': 'é\n', z: [2, 1e-7, -0, 10.25], ä: { b: true, a: null }, '2': 2, '10': 10 };
  const bytes = ep.canonical(vector);
  assert.equal(bytes.toString(), '{"10":10,"2":2,"z":[2,1e-7,0,10.25],"ä":{"a":null,"b":true},"💡":"é\\n"}');
  assert.deepEqual(bytes, ep.canonical(Object.fromEntries(Object.entries(vector).reverse())));
  assert.notDeepEqual(bytes, ep.canonical({ ...vector, z: [...vector.z].reverse() }));
  for (const bad of ['{"foo":1,"foo":1}', '{"foo":1,"\\u0066oo":1}', '\ufeffnull', '1.0', '1e999', ' {"foo":1}', '"\\ud800"']) {
    assert.throws(() => ep.parseCanonical(Buffer.from(bad)), errorCode('EP02_CANONICAL'));
  }
  assert.throws(() => ep.parseCanonical(Buffer.from([0x22, 0xc0, 0xaf, 0x22])), errorCode('EP02_CANONICAL'));
  const runId = randomUUID();
  t.after(() => rm(join(base, runId), { recursive: true }));
  const run = await ep.runSynthetic({ ...options, runId, image: async brief => {
    assert.equal(brief, outfitPrompt(outfit, 'face-only'));
    assert.deepEqual(await readFile(join(base, runId, 'brief.txt')), Buffer.from(brief));
    assert.equal(JSON.parse(await readFile(join(base, runId, attemptFile), 'utf8')).data.briefSha256, sha256(Buffer.from(brief)));
    return png;
  } });
  assert.equal(run.report.outfit.title, outfit.title);
  await writeFile(join(base, runId, 'brief.txt'), `${outfitPrompt(outfit, 'face-only')}\n`);
  await assert.rejects(ep.verifyTechnical(runId), errorCode('EP03_BRIEF'));
});

test('EP-03 pre-dispatch failures make zero Image calls; post-dispatch faults never retry', offline, async t => {
  const ep = await load();
  for (const fault of ['missing', 'canary-field', 'canary-value', 'wrong-fixture', 'bad-parent', 'write-failed', 'already-there', 'invalid-output', 'callback-error'] as const) {
    await t.test(fault, async t => {
      const runId = randomUUID(), path = join(base, runId);
      t.after(async () => { if (await lstat(path).catch(() => null)) await rm(path, { recursive: true }); });
      let calls = 0;
      const canary = 'EP_TEST_SECRET_CANARY';
      await assert.rejects(ep.runSynthetic({ ...options, runId, fixture: fault === 'wrong-fixture' ? png : fixture,
        vision: async () => {
          if (fault === 'bad-parent') await writeFile(join(path, '02-reservation.json'), '{}');
          if (fault === 'write-failed') await mkdir(join(path, 'brief.txt'));
          if (fault === 'already-there') await writeFile(join(path, attemptFile), 'original');
          return fault === 'missing' ? null : fault === 'canary-field' ? { ...outfit, authorization: canary } : fault === 'canary-value' ? { ...outfit, title: canary } : outfit;
        }, image: async () => { calls++; if (fault === 'callback-error') throw Error(canary); return fault === 'invalid-output' ? fixture : png; },
      }), (error: Error) => /^EP\d\d_/.test(error.message) && !error.message.includes(canary));
      const dispatched = fault === 'invalid-output' || fault === 'callback-error';
      assert.equal(calls, dispatched ? 1 : 0);
      if (dispatched) await assert.rejects(ep.verifyTechnical(runId), errorCode('EP03_INCOMPLETE'));
      if (fault === 'already-there') assert.equal(await readFile(join(path, attemptFile), 'utf8'), 'original');
      if (fault !== 'wrong-fixture') {
        await assert.rejects(ep.runSynthetic({ ...options, runId, image: async () => { calls++; return png; } }), errorCode('EP01_RESERVED'));
        for (const file of await readdir(path)) if ((await lstat(join(path, file))).isFile()) assert.ok(!(await readFile(join(path, file))).includes(canary));
      }
      assert.equal(calls, dispatched ? 1 : 0);
    });
  }
  const r = await ep.runSynthetic(options);
  const dir = join(base, r.runId);
  t.after(() => rm(dir, { recursive: true }));
  const output = join(dir, 'output.png'), bytes = await readFile(output);
  const corrupted = Buffer.from(bytes); corrupted[60] ^= 1;
  await writeFile(output, corrupted);
  await assert.rejects(ep.verifyTechnical(r.runId), errorCode('EP03_OUTPUT'));
  await writeFile(output, bytes);
  await unlink(join(dir, 'recommendation.json'));
  await assert.rejects(ep.verifyTechnical(r.runId), errorCode('EP03_RECOMMENDATION'));
});

test('EP-05 path, time and no review-to-technical shortcut', offline, async t => {
  const ep = await load();
  await assert.rejects(ep.verifyTechnical('../visora-g1'), errorCode('EP05_PATH'));
  const r = await ep.runSynthetic(options);
  const dir = join(base, r.runId);
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(ep.verifyTechnical('0db86c20-6d14-4335-87b4-8ea562117963'), errorCode('EP05_PATH'));
  const fileRunId = randomUUID();
  const nonDirectory = join(base, fileRunId);
  await writeFile(nonDirectory, '{}', { flag: 'wx' });
  try { await assert.rejects(ep.verifyTechnical(fileRunId), errorCode('EP05_PATH')); }
  finally { await unlink(nonDirectory); }
  for (const file of ['approval.json', 'visual-review.json']) await writeFile(join(dir, file), '{}');
  await assert.rejects(ep.verifyPackage(r.runId, '0'.repeat(64)), errorCode('EP04_CAPTURE'));
  const expiry = Date.parse(r.expiresAt);
  assert.equal(await ep.purgeRun(r.runId, expiry - 1), false);
  assert.equal(await ep.purgeRun(r.runId, expiry), true);
  await assert.rejects(lstat(dir), { code: 'ENOENT' });
});

test('EP-06 default network permission blocks accidental egress', offline, async () => {
  assert.ok(process.permission && !process.permission.has('net'), 'run EP tests with Node --permission and without --allow-net');
  await assert.rejects(fetch('http://127.0.0.1:31233'), (e: Error) => (e.cause as NodeJS.ErrnoException).code === 'ERR_ACCESS_DENIED');
});
