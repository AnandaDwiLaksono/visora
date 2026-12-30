import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { build } from 'vite';

const brand = 'Visora-Brand-Kit/Visora-Brand-Kit/';
const baseline = 'experiments/tfjs-feasibility/';
const verified: { path: string; sha256: string }[] = JSON.parse(await readFile(`${baseline}evidence/model-inventory.json`, 'utf8'));
const root = 'public/generated/';
for (const [source, file] of [
  [brand + 'logos/svg/visora-logo-primary-light.svg', 'wordmark.svg'],
  [brand + 'web/favicon.svg', 'favicon.svg'],
  ['node_modules/@tensorflow/tfjs/dist/tf.es2017.min.js', 'vision/tf.js'],
  ['node_modules/@tensorflow-models/face-detection/dist/face-detection.min.js', 'vision/face.js'],
  ['node_modules/@tensorflow-models/face-landmarks-detection/dist/face-landmarks-detection.min.js', 'vision/mesh.js'],
]) {
  await mkdir(dirname(root + file), { recursive: true }); await copyFile(source, root + file);
}
for (const model of ['detector','mesh']) for (const file of ['model.json','group1-shard1of1.bin']) {
  const path = `assets/${model}/${file}`, bytes = await readFile(baseline + path);
  const entry = verified.find(x => x.path.replaceAll('\\', '/') === path);
  if (!entry || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`Model integrity mismatch: ${path}`);
  const target = `${root}models/${model}/${file}`;
  await mkdir(dirname(target), { recursive: true }); await writeFile(target, bytes);
}
// Bundle the shared geometry into a classic worker; the staged TF.js runtime uses importScripts.
const built = await build({ configFile: false, publicDir: false, logLevel: 'error', build: {
  write: false, lib: { entry: 'src/vision.worker.ts', name: 'VisoraVision', formats: ['iife'] },
} });
const output = (Array.isArray(built) ? built[0] : built);
if (!('output' in output) || output.output.length !== 1 || output.output[0].type !== 'chunk') throw new Error('Expected one classic worker bundle');
await writeFile(`${root}vision/worker.js`, output.output[0].code);
