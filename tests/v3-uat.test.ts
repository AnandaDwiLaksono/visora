import assert from 'node:assert/strict';
import test from 'node:test';
import {imagePrompt} from '../src/guide-validation.ts';
import {localGuide} from '../src/local-guide.ts';
import {examples} from '../src/studio-examples.ts';
import {visoraConfig} from '../vite.config.ts';

const evidence = {shape: null, lighting: 'unverified'} as const;

test('live Studio mode keeps personal dispatch closed without verified provider readiness', () => {
  const config = visoraConfig()({command: 'serve', mode: 'ai'});
  assert.equal(config.define['import.meta.env.VISORA_STUDIO_LIVE'], 'false');
  assert.ok(!config.plugins.some(p => p && 'name' in p && p.name === 'visora-studio-v3'));
});

test('a keep recommendation still has a restrained standalone visual', () => {
  const p = examples.A, g = localGuide(p, evidence);
  g.heads[0].action = 'keep';
  assert.match(imagePrompt(g, p, 'head', 0, 0), /subtle refinement/);
  assert.match(imagePrompt(g, p, 'head', 0, 0), /facial geometry, skin tone/);
});

test('local eyewear guide has three actual frame choices with distinct prompts', () => {
  const p = examples.A, g = localGuide(p, evidence);
  assert.equal(g.eyewearAlternatives?.length, 2);
  const prompts = [0, 1, 2].map(frame => imagePrompt(g, p, 'eyewear', 0, 0, frame));
  assert.equal(new Set(prompts).size, 3);
  assert.match(prompts[1], new RegExp(g.eyewearAlternatives![0].name));
});
