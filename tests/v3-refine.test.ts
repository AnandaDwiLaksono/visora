// Regression on the two archived synthetic recommendations (copied from the 8fe9af3f live run). No inference.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { matchVisual } from '../backend/visual-match.ts';
import { visionModel } from '../backend/provider.ts';
import { guideRules, imagePrompt, outfitPalette, validateGuide } from '../src/guide-validation.ts';
import { examples } from '../src/studio-examples.ts';
import { normalizeIntake } from '../src/studio-v3.ts';

const evidence = { shape: null, lighting: 'unverified' } as const;
const fixture = (name: string, id: 'A' | 'D') => {
  const profile = normalizeIntake(examples[id]);
  return { profile, guide: validateGuide(JSON.parse(readFileSync(`tests/fixtures/studio-v3-${name}.json`, 'utf8')), profile, evidence) };
};
const man = fixture('man', 'A'), hijab = fixture('hijab', 'D');
const section = (prompt: string, name: 'CHANGE' | 'KEEP' | 'FRAMING') => prompt.split('\n').find(line => line.startsWith(name))!;

test('prompt forwards every visual instruction and separates change from keep', () => {
  for (const { guide, profile } of [man, hijab]) {
    const prompt = imagePrompt(guide, profile, 'glow', 0, 0), head = guide.heads[0], look = guide.looks[0];
    for (const value of [head.how, head.brief, head.instructions, look.how, look.brief, look.top, look.outer!, guide.eyewear!.brief])
      assert.ok(prompt.includes(value), value);
    assert.ok(section(prompt, 'CHANGE') && section(prompt, 'KEEP'));
    assert.match(section(prompt, 'KEEP'), /identity/);
  }
});

test('close-up for head and eyewear, full length for outfit and glow', () => {
  for (const slot of ['head', 'eyewear'] as const) assert.match(section(imagePrompt(man.guide, man.profile, slot, 0, 0), 'FRAMING'), /close-up/i);
  for (const slot of ['outfit', 'glow'] as const) assert.match(section(imagePrompt(man.guide, man.profile, slot, 0, 0), 'FRAMING'), /full length/i);
  assert.match(section(imagePrompt(hijab.guide, hijab.profile, 'head', 0, 0), 'FRAMING'), /chest/);
});

test('required hijab coverage wins over showing every garment', () => {
  const prompt = imagePrompt(hijab.guide, hijab.profile, 'glow', 0, 0);
  assert.match(prompt, /coverage takes priority/i);
  assert.doesNotMatch(prompt, /garment, both shoes and each accessory are visible and unobstructed/);
  assert.match(imagePrompt(man.guide, man.profile, 'glow', 0, 0), /visible and unobstructed/);
});

test('a kept feature is preserved, not redrawn', () => {
  const guide = { ...man.guide, eyewear: { ...man.guide.eyewear!, action: 'keep' as const } };
  const prompt = imagePrompt(guide, man.profile, 'glow', 0, 0);
  assert.doesNotMatch(section(prompt, 'CHANGE'), /eyeglasses/);
  assert.match(section(prompt, 'KEEP'), /eyeglasses already worn/);
  assert.match(imagePrompt(man.guide, man.profile, 'glow', 0, 0).split('\n')[1], /eyeglasses/);
});

test('long wearing instructions are not silently cut', () => {
  const how = `${'Masukkan kemeja rapi. '.repeat(14)}UJUNG-INSTRUKSI`;
  const guide = { ...man.guide, looks: man.guide.looks.map(look => ({ ...look, how })) };
  assert.match(imagePrompt(guide, man.profile, 'outfit', 0, 0), /UJUNG-INSTRUKSI/);
});

test('outfit palette follows the selected look and never invents a colour', () => {
  const names = (i: number) => outfitPalette(man.guide.looks[i]).map(c => c.name);
  assert.deepEqual(names(0), ['putih gading', 'abu-abu arang', 'biru dongker', 'cokelat tua']);
  assert.deepEqual(names(1), ['hijau zaitun', 'krem', 'abu-abu muda', 'putih', 'hitam']);
  assert.ok(outfitPalette(man.guide.looks[0]).every(c => /^#[0-9a-f]{6}$/i.test(c.hex)));
  assert.deepEqual(outfitPalette({ ...man.guide.looks[0], top: 'Atasan seragam', bottom: 'Bawahan resmi', outer: null, shoes: 'Sepatu', accessories: 'Tas' }), []);
});

test('Vision is asked for recognisable styles, barber notes and keep or change', () => {
  const rules = guideRules(man.profile, evidence).join(' ');
  assert.match(rules, /nama tatanan yang dikenal/);
  assert.match(rules, /barber/);
  assert.match(rules, /action/);
});

test('matcher judges only the targets of the category and stays strict about them', async () => {
  const config = { base: new URL('http://localhost:20128/v1'), key: 'offline-placeholder', model: visionModel, timeout: 1000 };
  const all = { identity: 'match', head: 'match', coverage: 'not_applicable', eyewear: 'unverified', items: 'unverified', colors: 'mismatch', artifacts: 'match', unrequested: 'match' };
  const run = (checks: object) => matchVisual(config, { reference: Buffer.from('a'), output: Buffer.from('b'), ...man, slot: 'head', head: 0, look: 0, prompt: 'P' }, undefined,
    async () => Response.json({ model: visionModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ checks, notes: 'x' }) } }] }));
  assert.equal((await run(all)).verdict, 'match');
  assert.equal((await run({ ...all, head: 'unverified' })).verdict, 'unverified');
  assert.equal((await run({ ...all, unrequested: 'mismatch' })).verdict, 'mismatch');
});
