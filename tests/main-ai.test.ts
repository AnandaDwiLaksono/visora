import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visoraConfig } from '../vite.config.ts';
import { mainAiStub } from '../backend/main-ai-stub.ts';
import { sha256 } from '../backend/outfit-review.ts';
import { hair, testAdvice } from './vision-fixture.ts';
import { reportAdviceSchema } from '../src/style-advice.ts';
import { testPng } from './fixtures.ts';
import { mainAiChecks } from './main-ai-cases.ts';

const flag = 'VISORA_MAIN_AI_STUB';

const advice = reportAdviceSchema.parse({
  ...testAdvice('unclear', hair('belah-samping-taper', 'Belah samping, taper rendah')),
  guidance: { grooming: 'Rapikan rambut.', color: 'Bandingkan warna.', plan: ['Pilih referensi.', 'Bandingkan warna.', 'Coba outfit.'] },
});
const variants = { hair: testPng(1254, 1254, 1), glasses: testPng(1254, 1254, 2), future10: testPng(1254, 1254, 3), future20: testPng(1254, 1254, 4) };
const outfit = testPng(24, 36, 5);
mainAiChecks({
  plugin: mainAiStub(undefined, undefined, {
    vision: async () => advice,
    portrait: async slot => ({ png: variants[slot], outputSha256: sha256(variants[slot]), width: 1254, height: 1254, prompt: 'Synthetic PNG protocol fixture' }),
    outfit: async () => ({ png: outfit, width: 24, height: 36, outputSha256: sha256(outfit) }),
  }),
  digests: { hair: sha256(variants.hair), glasses: sha256(variants.glasses), future10: sha256(variants.future10), future20: sha256(variants.future20), outfit: sha256(outfit) },
});

test('stub excluded from default dev, invalid flags, preview and production build', () => {
  const dev = { command: 'serve', mode: 'development', isPreview: false } as const;
  const old = process.env[flag];
  const enabled = (arg: Parameters<ReturnType<typeof visoraConfig>>[0]) => visoraConfig()(arg).define['import.meta.env.VISORA_MAIN_AI_STUB'];
  try {
    delete process.env[flag]; assert.equal(enabled(dev), 'false');
    process.env[flag] = 'TRUE'; assert.equal(enabled(dev), 'false');
    process.env[flag] = 'true'; assert.equal(enabled({ ...dev, isPreview: true }), 'false');
    assert.equal(enabled({ command: 'build', mode: 'production', isPreview: false }), 'false');
  } finally { if (old === undefined) delete process.env[flag]; else process.env[flag] = old; }
});
