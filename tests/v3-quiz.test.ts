import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as contract from '../src/studio-v3.ts';
import type { Intake } from '../src/studio-v3.ts';

function render(answers: Intake) {
  // Node's TypeScript loader does not handle TSX or stylesheet imports.
  const source = readFileSync(new URL('../src/IntakeQuiz.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: 'IntakeQuiz.tsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const require = createRequire(import.meta.url);
  const exports: Record<string, ComponentType<{ answers: Intake; onChange: () => void; onBack: () => void; onFinish: () => void }>> = {};
  new Function('require', 'exports', outputText)((id: string) => {
    if (id === './intake-quiz.css') return {};
    if (id === './studio-v3') return contract;
    if (id === './HairPortrait') return {HairPortrait: () => null}; // Portrait rendering is exercised in Chrome UAT.
    return require(id);
  }, exports);
  return renderToStaticMarkup(createElement(exports.IntakeQuiz, { answers, onChange() {}, onBack() {}, onFinish() {} }));
}

test('intake starts with a mandatory native adult age input and a three-step indicator', () => {
  const html = render({});
  assert.match(html, /<h1[^>]*>Kenali dirimu<\/h1>/);
  assert.match(html, /<progress[^>]*max="3"[^>]*value="1"/);
  const age = html.match(/<input[^>]*name="age"[^>]*>/)?.[0] ?? '';
  for (const attr of ['type="number"', 'min="18"', 'step="1"', 'required=""']) assert.ok(age.includes(attr));
  for (const name of ['height', 'weight']) {
    const field = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0] ?? '';
    assert.match(field, /type="number"/);
    assert.doesNotMatch(field, /required/);
  }
  assert.doesNotMatch(html, /name="(?:texture|job)"/);
});

test('women are prompted about hijab without excluding other users', () => {
  const woman = render({gender: 'Wanita'});
  assert.match(woman, /Apakah kamu biasa memakai hijab\?/);
  assert.match(woman, /<select[^>]*name="hijab"/);
  const other = render({gender: 'Memilih tidak menjawab', hijab: 'Tergantung aktivitas'});
  assert.match(other, /Hijab dalam keseharianmu/);
  assert.match(other, /<select[^>]*name="hijab"/);
  assert.match(other, /<option[^>]*value="Tergantung aktivitas"[^>]*selected/);
});
