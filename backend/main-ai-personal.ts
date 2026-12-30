import { crc32 } from 'node:zlib';
import { createImageFixtureAdapter, imageModel } from './image-provider.ts';
import { aiConfig, gateway, visionModel } from './provider.ts';
import { validateAdvice } from './g1-live.ts';
import { portraitDimensions, sha256 } from './outfit-review.ts';
import { requestStyleAdvice } from './vision-hybrid.ts';
import { outfitPrompt } from '../src/outfit.ts';
import { personalVisionInput } from '../src/main-ai-contract.ts';
import type { MainPortrait } from '../src/main-ai-contract.ts';
import type { StyleAdvice } from '../src/style-advice.ts';

const signature = Buffer.from('89504e470d0a1a0a', 'hex');
export function personalInput(value: unknown) {
  const { png, preferences } = personalVisionInput.parse(value);
  return { preferences, face: cleanPng(Buffer.from(png, 'base64'), 640) };
}

export function cleanPng(bytes: Buffer, maxSide: number) {
  if (bytes.length < 57 || !bytes.subarray(0, 8).equals(signature)) throw Error('png');
  const chunks: Buffer[] = [signature];
  let hasData = false, ended = false;
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(i), end = i + size + 12;
    if (end > bytes.length || crc32(bytes.subarray(i + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) throw Error('png');
    const name = bytes.toString('ascii', i + 4, i + 8);
    if (!/^[A-Za-z]{4}$/.test(name) || (i === 8) !== (name === 'IHDR')) throw Error('png');
    if (name === 'IHDR') {
      if (size !== 13) throw Error('png');
      const w = bytes.readUInt32BE(i + 8), h = bytes.readUInt32BE(i + 12);
      if (!w || !h || w > maxSide || h > maxSide || bytes[i + 16] !== 8 || ![2, 6].includes(bytes[i + 17]) || bytes.subarray(i + 18, i + 21).some(Boolean)) throw Error('png');
    } else if (name === 'acTL') throw Error('png');
    else if (name === 'IDAT') hasData ||= size > 0;
    else if (name === 'IEND') {
      if (size || !hasData || end !== bytes.length) throw Error('png');
      ended = true;
    } else if (name[0] === name[0].toUpperCase()) throw Error('png');
    if (['IHDR', 'IDAT', 'IEND'].includes(name)) chunks.push(bytes.subarray(i, end));
    i = end;
  }
  if (!ended) throw Error('png');
  return Buffer.concat(chunks);
}

// ponytail: injected transport only. No runtime flag, real key, or live route before separate route/Owner approval.
export function createPersonalTestAdapter(request: typeof fetch) {
  const key = 'visora-offline-test-placeholder';
  const config = aiConfig({ AI_API_KEY: key, AI_APPROVED_MODELS: visionModel, AI_TIMEOUT_MS: '60000' });
  const transport: typeof fetch = (target, init) => {
    if (init?.method !== 'POST' || ![`${gateway}/chat/completions`, `${gateway}/images/generations`].includes(String(target))) throw Error('route');
    init.signal?.throwIfAborted();
    return request(target, init);
  };
  return {
    async vision(input: ReturnType<typeof personalInput>, signal: AbortSignal) {
      const { data } = await requestStyleAdvice(config, { preferences: input.preferences,
        tfjs: { measurements: null, estimates: { shape: null, lighting: 'unverified' } }, image: () => `data:image/png;base64,${input.face.toString('base64')}` }, signal, transport, true);
      signal.throwIfAborted(); validateAdvice(data, key);
      return data;
    },
    async image(slot: 'outfit' | MainPortrait, advice: StyleAdvice, face: Buffer, signal: AbortSignal) {
      const edit = slot === 'hair' ? `Change only hair to ${advice.hair[0].title}. ${advice.hair[0].barber}` : slot === 'glasses' ?
        `Add only eyeglasses: ${advice.glasses.title}. ${advice.glasses.details} Do not imply optical performance or measured fit.` :
        `Create an illustrative adult styling exploration inspired by ${slot === 'future10' ? '10' : '20'} years ahead, not a prediction or an age assessment.`;
      const prompt = slot === 'outfit' ? outfitPrompt(advice.outfit, 'face-only') :
        `Edit the single consenting adult reference. ${edit} Preserve identity cues, framing and expression. No medical claims or text. Return one square PNG.`;
      const { png } = await createImageFixtureAdapter({ ...config, model: imageModel, transport: '9router-codex-v063' }, transport)('edit', signal, { reference: face, prompt });
      signal.throwIfAborted();
      if (png.length > 4_000_000 || png.includes(Buffer.from(key))) throw Error('image');
      const { width, height } = slot === 'outfit' ? portraitDimensions(png) : { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
      if (slot !== 'outfit' && (width !== height || width > 2048)) throw Error('image dimensions');
      return { png, width, height, outputSha256: sha256(png), prompt };
    },
  };
}
export type PersonalTestAdapter = ReturnType<typeof createPersonalTestAdapter>;
