import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { quadrantPng } from '../backend/fixture.ts';
import { createImageFixtureAdapter } from '../backend/image-provider.ts';

const id = 'test/synthetic-grid';
const encoded = quadrantPng([3,1,2,0]).split(',')[1];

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
