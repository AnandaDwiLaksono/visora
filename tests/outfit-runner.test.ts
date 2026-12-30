import assert from 'node:assert/strict';
import test from 'node:test';
import { requestStyleAdvice } from '../backend/vision-hybrid.ts';
import { gateway, visionModel } from '../backend/provider.ts';
import { testPng } from './fixtures.ts';
import { outfitWireFixture } from './outfit-wire-fixture.ts';

const { advice, env, visionEnvelope, dataUrl, tfjs } = outfitWireFixture;

test('Vision wire omits denied body without resolving its bytes and labels consented fixture roles', async t => {
  const face = testPng(24, 24, 1), body = testPng(24, 36, 2);
  const wire: { messages: { content: { type: string; image_url?: { url: string }; text?: string }[] }[] }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: { body: string }) => { wire.push(JSON.parse(init.body)); return Response.json(visionEnvelope(advice)); });
  const config = { base: new URL(gateway), key: env.AI_API_KEY, model: visionModel, timeout: 100 };
  const input = { preferences: {}, tfjs, image: () => dataUrl(face) };
  await requestStyleAdvice(config, { ...input, body: { consent: false, image: () => { throw Error('must not resolve denied reference'); } } });
  await requestStyleAdvice(config, { ...input, body: { consent: true, image: () => dataUrl(body) } });
  assert.deepEqual(wire.map(w => w.messages[1].content.filter(x => x.type === 'image_url').map(x => x.image_url?.url)), [[dataUrl(face)], [dataUrl(face), dataUrl(body)]]);
  assert.match(wire[1].messages[1].content[2].text ?? '', /First image is the face/);
});
