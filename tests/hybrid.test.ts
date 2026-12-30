import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { aiConfig, ProviderError } from '../backend/provider.ts';
import { createStatusServer } from '../backend/server.ts';
import { liveFixtureConfig } from '../backend/fixture.ts';
import { fixtureReportSchema } from '../src/analysis-contract.ts';
import { assessLighting, assessShape } from '../src/vision-result.ts';
import { defaults, makeReport } from '../src/report.ts';

const model = 'cx/gpt-6.2-sol';
const env = { AI_ENABLE_SYNTHETIC_FIXTURE: 'true', AI_API_KEY: 'fixture-only', AI_APPROVED_MODELS: model };
test('synthetic live config pins local model without audit assertions or fallback', () => {
  assert.equal(liveFixtureConfig({ ...env, AI_ENABLE_SYNTHETIC_FIXTURE: 'false' }), undefined);
  assert.equal(liveFixtureConfig({ ...env, NODE_ENV: 'production' }), undefined);
  assert.equal(liveFixtureConfig(env)?.model, model);
  for (const overrides of [{ AI_API_KEY: '' }, { AI_BASE_URL: 'https://example.com/v1' }, { AI_FALLBACK_MODEL: 'g/test', AI_APPROVED_MODELS: `${model},g/test` }]) {
    assert.throws(() => liveFixtureConfig({ ...env, ...overrides }), (e: unknown) => e instanceof ProviderError && e.code === 'configuration');
  }
});

test('fixture API uses only synthetic inputs; fails closed on timeout, invalid JSON, invented measurements and incorrect vision', async () => {
  let mode = 'valid', calls = 0;
  const gateway = createServer(async (req, res) => {
    calls++;
    let raw = ''; for await (const part of req) raw += part;
    const body = JSON.parse(raw);
    assert.equal(body.model, model);
    assert.equal(req.headers.authorization, 'Bearer fixture-only');
    assert.equal(body.messages.length, 2);
    const inputs = body.messages[1].content;
    assert.equal(inputs.length, 2);
    const input = JSON.parse(inputs[0].text);
    assert.equal(input.measurements.method, 'fixture-mesh-2d');
    assert.deepEqual(Object.keys(input).sort(), ['estimates','measurements']);
    const png = Buffer.from(inputs[1].image_url.url.split(',')[1], 'base64');
    assert.equal(png.readUInt32BE(16), 256);
    const bytes = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    const names = new Map([['238,22,28','red'],['0,158,62','green'],['18,66,221','blue'],['249,221,12','yellow']]);
    const quadrants = [[10,10],[200,10],[10,200],[200,200]].map(([x,y]) => names.get([...bytes.subarray(y*769+1+x*3,y*769+1+x*3+3)].join(',')));
    if (mode === 'slow') return;
    const content = { quadrants: mode === 'wrong-vision' ? [...quadrants].reverse() : quadrants, interpretation: { focus: 'palette', priority: mode === 'duplicate' ? ['outfit','outfit','grooming'] : ['outfit','hairstyle','grooming'] }, ...(mode === 'invented' ? { measurements: { madeUp: true } } : {}) };
    res.end(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { content: mode === 'invalid' ? 'not json' : JSON.stringify(content) } }] }));
  }).listen(0, '127.0.0.1'); await once(gateway,'listening');
  const address = gateway.address(); assert(address && typeof address !== 'string');
  const config = { ...aiConfig(env), base: new URL(`http://127.0.0.1:${address.port}/v1`), timeout: 500 };
  const server = createStatusServer(config).listen(0, '127.0.0.1'); await once(server,'listening');
  try {
    const a = server.address(); assert(a && typeof a !== 'string'); const base = `http://127.0.0.1:${a.port}`;
    const run = (extra: RequestInit = {}) => fetch(`${base}/api/analysis/fixture`, { method: 'POST', headers: { 'x-visora-fixture': 'synthetic' }, ...extra });
    assert.equal((await run({ body: 'user-data' })).status, 400);
    assert.equal((await run({ headers: { Origin: 'https://example.com', 'x-visora-fixture': 'synthetic' } })).status, 400);
    assert.equal((await run({ headers: {} })).status, 403); assert.equal(calls, 0);
    const response = await run(); const payload = await response.json(); assert.equal(response.status, 200, JSON.stringify(payload));
    const report = fixtureReportSchema.parse(payload);
    assert.equal(report.estimates.shape, 'oval'); assert.equal(report.estimates.color, 'warm');
    assert.deepEqual(report.recommendations.map(option => option.category), ['outfit','hairstyle','grooming']);
    assert.equal(report.recommendations[0].source, 'synthetic-estimate');
    assert.ok(Math.abs(report.measurements.ovalToCheek - 250/285*1.4) < .001);
    for (const scenario of ['invalid','invented','wrong-vision','duplicate','slow']) {
      mode = scenario; const failed = await run(); assert.equal(failed.status, scenario === 'slow' ? 504 : 502);
      assert.deepEqual(await failed.json(), { error: scenario === 'slow' ? 'timeout' : 'invalid_response' });
    }
    assert.equal(calls, 6);
  } finally {
    gateway.closeAllConnections(); server.closeAllConnections();
    await Promise.all([new Promise<void>(r => gateway.close(() => r())), new Promise<void>(r => server.close(() => r()))]);
  }
});

test('production does not mount the fixture endpoint even with a config', async () => {
  const prior = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const server = createStatusServer(aiConfig(env));
  if (prior === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prior;
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address(); assert(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/analysis/fixture`, { method: 'POST', headers: { 'x-visora-fixture': 'synthetic' } });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'not_found' });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('unreliable lighting and geometry withhold photo claims; preferences remain independent', () => {
  const luma = new Float32Array(96*96).fill(128);
  assert.equal(assessLighting(luma),'unverified');
  luma.fill(255); assert.equal(assessLighting(luma),'clipped');
  for (let i = 0; i < luma.length; i++) luma[i] = i%96 < 48 ? 80 : 180;
  assert.equal(assessLighting(luma),'uneven');
  const vision = assessShape([],640,640,'unverified');
  assert.equal(vision.measurements,null); assert.equal(vision.estimates.shape,null);
  const report = makeReport(vision, { ...defaults, coverage: 'covered', palette: 'cool' }, true);
  assert.equal(report.shape,null); assert.equal(report.color.status,'withheld'); assert.equal(report.color.source,'Preferensi');
  assert.equal(report.interpretation.status,'blocked');
  assert.equal(report.recommendations.hairstyle.every(x => x.source === 'Preferensi'),true);
  const candidate = { ...vision, estimates: { ...vision.estimates, shape: 'oval' as const } };
  assert.equal(makeReport(candidate, defaults, false).shape, null);
  assert.equal(makeReport(candidate, defaults, true).shape, null); // Category without valid measurements is withheld.
  assert.deepEqual(makeReport(candidate, defaults, true).recommendations, makeReport(candidate, defaults, false).recommendations);
});
