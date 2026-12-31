import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import test, { type TestContext } from 'node:test';
import { crc32 } from 'node:zlib';
import type { Connect, ViteDevServer } from 'vite';
import { fixturePng } from '../backend/fixture.ts';
import { imageModel } from '../backend/image-provider.ts';
import { sha256 } from '../backend/outfit-review.ts';
import { visionModel } from '../backend/provider.ts';
import { studioV3 } from '../backend/studio-v3.ts';
import { imagePrompt } from '../src/guide-validation.ts';
import type { Guide } from '../src/studio-v3.ts';

const png = fixturePng(320, () => [233, 200, 100]).split(',')[1];
const vision = (session = randomUUID()) => ({ action: 'vision', session, consent: true, adultSelfPhoto: true,
  png, profile: {age:27}, evidence: { shape: null, lighting: 'unverified' } });
const advice = { why: 'Coba garis sederhana.', how: 'Rapikan sebelum berangkat.', alternative: 'Pilih warna netral.', brief: 'Pertahankan ekspresi alami.' };
const guide: Guide = { summary: 'Siapkan pilihan untuk rutinitas kerja.', changes: ['Siapkan atasan.', 'Padukan dua warna.', 'Pilih sepatu nyaman.'],
  observed: ['Cahaya tampak tidak merata.'], estimates: [], unknown: ['Bentuk wajah belum pasti.'], face: 'Coba pembingkaian yang sederhana.',
  colors: [{ name: 'Biru', hex: '#102030' }, { name: 'Gading', hex: '#F3F0DE' }, { name: 'Arang', hex: '#252525' }],
  colorTip: 'Bandingkan warna dalam cahaya yang sama.', headType: 'none', heads: [], eyewear: null,
  looks: ['Kerja', 'Lapangan', 'Santai'].map((name,i) => ({ name, ...advice, top: ['Kemeja longgar','Atasan seragam','Polo biru'][i], bottom: 'Celana lurus', outer: null,
    shoes: 'Sepatu tertutup', accessories: 'Tas ringan', colors: 'Biru dan gading', fit: 'Longgar', fabric: 'Katun', weather: 'Cuaca hangat' })),
  grooming: { name: 'Rutinitas singkat', ...advice }, plan: { today: 'Coba satu atasan.', week: 'Siapkan dua kombinasi.', month: 'Tinjau pilihan yang dipakai.' } };
const visionResult = (data: unknown) => Response.json({ model: visionModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
const imageResult = (bytes: string) => Response.json({ model: imageModel, data: [{ b64_json: bytes }] });
const source = (seed: number) => fixturePng(320, () => [seed, 100, 233]).split(',')[1];
const digest = (base64: string) => sha256(Buffer.from(base64, 'base64'));
const imageInput = (result: { session: string; reference: string; recommendation: string }) => ({ action: 'image', consent: true,
  session: result.session, reference: result.reference, recommendation: result.recommendation, slot: 'outfit', head: 0, look: 1 });
function gate<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function chunk(type: string, value: Buffer) {
  const bytes = Buffer.alloc(value.length + 12);
  bytes.writeUInt32BE(value.length); bytes.write(type, 4); value.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
  return bytes;
}
function tagged(base64: string) {
  const bytes = Buffer.from(base64, 'base64');
  return Buffer.concat([bytes.subarray(0, 33), chunk('tEXt', Buffer.from('Synthetic\0private metadata')), bytes.subarray(33)]).toString('base64');
}

async function serverPost(t: TestContext, transport: typeof fetch) {
  const server = createServer();
  const configure = studioV3(transport).configureServer;
  assert.equal(typeof configure, 'function');
  if (typeof configure === 'function') configure.call(null as never, {
    config: { server: { host: '127.0.0.1' } }, httpServer: server,
    middlewares: { use: (handler: Connect.NextHandleFunction) => server.on('request',
      (req, res) => handler(req, res, () => res.writeHead(404).end())) },
  } as unknown as ViteDevServer);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const origin = `http://127.0.0.1:${addr.port}`;
  const url = `${origin}/_visora/studio-v3`;
  const post = (payload: object, headers?: Record<string, string>, options?: RequestInit) => fetch(url, {
    method: 'POST', body: JSON.stringify(payload), ...options,
    headers: { 'content-type': 'application/json', 'x-visora-intent': 'studio-v3', origin, ...headers },
  });
  return Object.assign(post, { url, origin });
}

test('V3 refuses global fetch, cross-origin requests and non-strict intake before dispatch', async t => {
  assert.throws(() => studioV3(fetch), /Offline transport required/);
  let calls = 0;
  const post = await serverPost(t, async () => { calls++; throw Error('unexpected dispatch'); });
  const denied: Record<string, string>[] = [{ origin: 'https://other.invalid' }, { 'x-visora-intent': 'style-v1' }, { 'sec-fetch-site': 'cross-site' }];
  for (const headers of denied) {
    const response = await post(vision(), headers);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
  }
  assert.equal((await post({}, {}, { method: 'OPTIONS', body: undefined })).status, 403);
  assert.equal((await post(vision(), { 'content-type': 'text/plain' })).status, 400);
  const wrongHost = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(post.url, { method: 'POST', headers: { host: 'other.invalid', origin: post.origin, 'x-visora-intent': 'studio-v3' } }, res => {
      res.resume(); resolve(res.statusCode);
    });
    req.on('error', reject).end();
  });
  assert.equal(wrongHost, 403);
  const base = vision();
  const bytes = Buffer.from(png, 'base64');
  const junkRaster = Buffer.concat([bytes.subarray(0, 33), chunk('IDAT', Buffer.from('not compressed pixels')), bytes.subarray(-12)]).toString('base64');
  for (const invalid of [{ consent: false }, { adultSelfPhoto: false }, {profile:{}}, { profile: { age: 17 } }, { bodyPng: 'b25seQ==' },
    { evidence: { shape: 'unknown', lighting: 'unverified' } }, { prompt: 'unrequested' }, { png: junkRaster }]) {
    assert.equal((await post({ ...base, ...invalid })).status, 400);
  }
  assert.equal(calls, 0);
});

test('V3 authoring, ordered clean references, bound edit and five total attempts', async t => {
  let visionCalls = 0, imageCalls = 0;
  const bodyPng = source(127), input = { ...vision(), png: tagged(png), bodyPng: tagged(bodyPng), profile: { age:35,job: 'Pekerja lapangan' } as const };
  const post = await serverPost(t, async (target, init) => {
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body));
    if (String(target).endsWith('/chat/completions')) {
      visionCalls++;
      assert.equal(body.model, visionModel);
      assert.deepEqual(body.response_format, { type: 'json_object' });
      assert.match(body.messages[0].content, /bahasa Indonesia/);
      assert.match(body.messages[0].content, /perkiraan geometri 2D/);
      assert.deepEqual(body.messages[1].content, [
        { type: 'text', text: JSON.stringify({ profile: {job:input.profile.job,age:input.profile.age}, evidence: input.evidence }) },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${png}` } },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${bodyPng}` } },
      ]);
      return visionResult(guide);
    }
    assert.match(String(target), /\/images\/generations$/);
    assert.equal(body.model, imageModel);
    assert.equal(body.n, 1);
    const portrait = imageCalls === 4;
    assert.equal(body.prompt, imagePrompt(guide, input.profile, portrait ? 'future10' : 'outfit', 0, 1));
    if (portrait) assert.equal(body.image, `data:image/png;base64,${png}`);
    else assert.deepEqual(body.images, [`data:image/png;base64,${png}`, `data:image/png;base64,${bodyPng}`]);
    imageCalls++;
    if (imageCalls === 2) return imageResult(tagged(source(1))); // same cleaned PNG as the first edit
    if (imageCalls === 3) return imageResult(tagged(bodyPng)); // must never echo the body reference
    return imageResult(tagged(source(imageCalls)));
  });
  const response = await post(input);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result, { session: input.session, recommendation: result.recommendation, reference: digest(input.png), guide });
  assert.equal((await post({ ...input, session: input.session.toUpperCase() })).status, 409);
  const edit = imageInput(result);
  for (const [invalid, code] of [[{ session: randomUUID() }, 409], [{ reference: digest(png) }, 409], [{ recommendation: randomUUID() }, 409],
    [{ head: 1 }, 409], [{ slot: 'eyewear' }, 409], [{ look: 3 }, 400], [{ consent: false }, 400], [{ guide }, 400]] as const) {
    assert.equal((await post({ ...edit, ...invalid })).status, code);
  }
  assert.equal(imageCalls, 0);
  const first = await post(edit);
  assert.equal(first.status, 200);
  const { action: _action, consent: _consent, ...binding } = edit;
  assert.deepEqual(await first.json(), { ...binding, png: source(1), output: digest(source(1)), brief: imagePrompt(guide, input.profile, 'outfit', 0, 1) });
  for (const status of [502, 502, 200]) assert.equal((await post(edit)).status, status);
  assert.equal((await post({ ...edit, slot: 'future10' })).status, 200);
  assert.equal((await post(edit)).status, 409);
  assert.equal((await post({ action: 'clear', session: input.session })).status, 200);
  assert.equal((await post(input)).status, 409);
  assert.equal((await post(edit)).status, 409);
  assert.equal(visionCalls, 1);
  assert.equal(imageCalls, 5);
});

test('V3 rejects invalid provider output and consumes the Vision attempt', async t => {
  let calls = 0;
  const post = await serverPost(t, async () => {
    if (++calls === 1) return visionResult({ ...guide, extra: 'unrequested' });
    return visionResult({ ...guide, headType: 'hair', heads: [] });
  });
  for (let i = 0; i < 2; i++) {
    const input = vision();
    const failed = await post(input);
    assert.equal(failed.status, 502);
    assert.deepEqual(await failed.json(), { error: 'Permintaan tidak dapat diproses.' });
    assert.equal((await post(input)).status, 409);
  }
  assert.equal(calls, 2);
});

test('V3 serializes calls and clear cancels even a transport that resolves late', { timeout: 5000 }, async t => {
  for (const blockVision of [true, false]) {
    const observed = gate<AbortSignal>();
    const resume = gate<void>();
    t.after(() => resume.resolve());
    let calls = 0;
    const post = await serverPost(t, async (target, init) => {
      calls++;
      const isVision = String(target).endsWith('/chat/completions');
      if (isVision === blockVision) { assert.ok(init?.signal); observed.resolve(init.signal); await resume.promise; }
      return isVision ? visionResult(guide) : imageResult(source(18));
    });
    const input = vision();
    let action: object = input;
    if (!blockVision) {
      const result = await post(input);
      assert.equal(result.status, 200);
      action = imageInput(await result.json());
    }
    const late = post(action);
    const signal = await observed.promise;
    assert.equal((await post(action)).status, 409);
    const clear = await post({ action: 'clear', session: input.session });
    assert.equal(clear.status, 200);
    assert.deepEqual(await clear.json(), { cleared: true });
    assert.equal(signal.aborted, true);
    assert.equal((await late).status, 504);
    resume.resolve();
    assert.equal((await post(input)).status, 409);
    assert.equal((await post(action)).status, 409);
    assert.equal(calls, blockVision ? 1 : 2);
  }
});

test('V3 15-minute expiry invalidates image binding and keeps a replay tombstone', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  let calls = 0;
  const post = await serverPost(t, async () => { calls++; return visionResult(guide); });
  const input = vision(), response = await post(input);
  assert.equal(response.status, 200);
  const edit = imageInput(await response.json());
  t.mock.timers.tick(15 * 60_000);
  assert.equal((await post(edit)).status, 409);
  assert.equal((await post(input)).status, 409);
  assert.equal(calls, 1);
});

test('V3 client disconnect revokes the active session', { timeout: 5000 }, async t => {
  const started = gate<AbortSignal>(), ended = gate<void>();
  const post = await serverPost(t, async (_target, init) => {
    assert.ok(init?.signal);
    init.signal.addEventListener('abort', () => ended.resolve(), { once: true });
    started.resolve(init.signal);
    await ended.promise;
    return visionResult(guide);
  });
  const input = vision(), controller = new AbortController();
  const disconnected = post(input, {}, { signal: controller.signal });
  const signal = await started.promise;
  controller.abort();
  await assert.rejects(disconnected, { name: 'AbortError' });
  await ended.promise;
  assert.equal(signal.aborted, true);
  assert.equal((await post(input)).status, 409);
});
