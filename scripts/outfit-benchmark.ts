import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { aiConfig, gateway, ProviderError, visionModel } from '../backend/provider.ts';
import { createImageFixtureAdapter, imageModel } from '../backend/image-provider.ts';
import { bodyDigest, bodyFixture, faceDigest, faceFixture, outfitModes, outfitRoot, photoFixtureRoot, portraitDimensions, qualifiedVision, requirePhotoFixture, sha256 } from '../backend/outfit-review.ts';
import { requestStyleAdvice } from '../backend/vision-hybrid.ts';

import { outfitPrompt } from '../src/outfit.ts';
import type { QuizAnswers } from '../src/quiz.ts';
import type { VisionResult } from '../src/vision-result.ts';

const base = { goal: 'outfit', fit: 'slim', context: 'casual', clothingSize: 'M', outfitStyle: 'smart-casual', palette: 'cool' } as const;
const cases: { id: string; preferences: QuizAnswers }[] = [
  { id: 'control', preferences: base },
  { id: 'fit', preferences: { ...base, fit: 'relaxed' } },
  { id: 'occasion', preferences: { ...base, context: 'formal' } },
  { id: 'clothing-size', preferences: { ...base, clothingSize: 'XL' } },
  { id: 'style', preferences: { ...base, outfitStyle: 'minimalist' } },
];
const tfjs: VisionResult = { measurements: null, estimates: { shape: null, lighting: 'unverified' } };
const visionPath = `${outfitRoot}/vision/results.json`;
const json = (path: string, data: unknown, flag = 'w') => writeFile(path, JSON.stringify(data, null, 2), { flag });
const dataUrl = (bytes: Buffer) => `data:image/png;base64,${bytes.toString('base64')}`;
const fixturePrompt = 'Create one photorealistic studio reference photograph of the same fictional adult character as the supplied synthetic face portrait. Preserve the recognizable facial features, skin tone, hair and expression; no retouch or identity replacement. Single person standing naturally, head to both shoes fully visible with generous margins in a vertical 2:3 or 3:4 composition. Neutral plain background, consistent soft daylight and realistic floor shadow; natural anatomy, hands and fabric. Plain neutral crew-neck T-shirt, straight-leg dark trousers and simple unbranded neutral sneakers. No accessories, text, logos, collage or illustration. Body proportions are fictional, not measured from the face. Output PNG.';
const verify04 = async () => {
  const dir = 'artifacts/visora-mvp33/benchmark-04/live';
  try {
    const [reviewFile, raw, output] = await Promise.all(['review.json','results.json','output.png'].map(name => readFile(`${dir}/${name}`)));
    const review = JSON.parse(reviewFile.toString()), result = JSON.parse(raw.toString());
    if (review.verdict === 'PASS' && review.approvedBy === 'Project Owner' && review.inputSha256 === faceDigest && review.resultSha256 === sha256(raw) && review.outputSha256 === sha256(output) && result.stage === '04' && result.inputSha256 === faceDigest && result.requestedModel === imageModel && result.inferenceAttempts === 1) return;
  } catch { /* Report gate failure without raw artifact content. */ }
  throw new ProviderError('previous_review_required');
};
async function reserve(dir: string) {
  try { await mkdir(dir); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new ProviderError('already_reserved'); throw e; }
}
async function readPinned(path: string, digest: string) {
  const bytes = await readFile(path);
  if (sha256(bytes) !== digest) throw new ProviderError('fixture_digest_mismatch');
  return bytes;
}
const args = process.argv.slice(2);
let evidence: string | undefined, inferenceAttempts = 0;
try {
  const [kind, option, prior] = args;
  const mode = outfitModes.find(value => value === kind);
  if (!(kind === undefined || kind === 'fixture' || kind === 'vision' || mode) || (option !== undefined && option !== '--live') || args.length > (mode === 'body-reference' && option === '--live' ? 3 : 2) || (mode === 'body-reference' && option === '--live' && prior !== '--fixture-body-consent') || (!kind && option)) throw new ProviderError('configuration');
  const [face, body] = await Promise.all([readPinned(faceFixture, faceDigest), readPinned(bodyFixture, bodyDigest)]);
  const dimensions = portraitDimensions(body);
  await verify04();
  if (option !== '--live') {
    console.log(JSON.stringify({ status: 'PREPARED_NO_INFERENCE', inferenceAttempts, models: { vision: visionModel, image: imageModel }, cases, modes: outfitModes, fixtures: { face: { path: faceFixture, sha256: faceDigest }, compositeStubOnly: { path: bodyFixture, sha256: bodyDigest, ...dimensions }, photorealistic: { path: `${photoFixtureRoot}/output.png`, reviewed: await requirePhotoFixture().then(() => true, () => false) } } }));
  } else {
    const liveBody = kind === 'fixture' ? undefined : await requirePhotoFixture();
    const config = aiConfig();
    const version = await fetch(new URL('/api/version', gateway), { redirect: 'error', signal: AbortSignal.timeout(5_000) });
    if (!version.ok || (await version.json()).currentVersion !== '0.6.3') throw new ProviderError('gateway_version');
    const startedAt = new Date().toISOString();
    if (kind === 'fixture') {
      await reserve(photoFixtureRoot); evidence = `${photoFixtureRoot}/results.json`;
      const output = `${photoFixtureRoot}/output.png`;
      const meta = { inputSha256: faceDigest, requestedModel: imageModel, prompt: fixturePrompt, output, startedAt };
      await json(evidence, { ...meta, status: 'RESERVED', inferenceAttempts }, 'wx');
      const edit = createImageFixtureAdapter({ base: config.base, model: imageModel, key: config.key, transport: '9router-codex-v063' });
      const t = performance.now(); inferenceAttempts = 1;
      const result = await edit('edit', undefined, { reference: face, prompt: fixturePrompt });
      const size = portraitDimensions(result.png);
      if (result.png.length > 4_000_000 || sha256(result.png) === bodyDigest) throw new ProviderError('invalid_response');
      await writeFile(output, result.png, { flag: 'wx' });
      const status = 'PENDING_FIXTURE_REVIEW';
      await json(evidence, { ...meta, ...size, status, inferenceAttempts, reportedModel: result.reportedModel, outputSha256: sha256(result.png), elapsedMs: Math.round(performance.now() - t), finishedAt: new Date().toISOString() });
      console.log(JSON.stringify({ status, evidence, inferenceAttempts }));
    } else if (kind === 'vision' && liveBody) {
      await reserve(`${outfitRoot}/vision`); evidence = visionPath;
      const runs: unknown[] = [];
      await json(evidence, { status: 'RESERVED', model: visionModel, startedAt, inputSha256: faceDigest, cases, attempts: 0 }, 'wx');
      for (const { id, preferences } of cases) {
        inferenceAttempts++;
        runs.push({ id, ...await requestStyleAdvice(config, { preferences, tfjs, image: () => dataUrl(face) }) });
        await json(evidence, { status: 'IN_PROGRESS', model: visionModel, startedAt, inputSha256: faceDigest, cases, attempts: inferenceAttempts, runs });
      }
      const status = 'PENDING_QUALITATIVE_REVIEW';
      await json(evidence, { status, model: visionModel, startedAt, finishedAt: new Date().toISOString(), inputSha256: faceDigest, cases, attempts: inferenceAttempts, runs });
      console.log(JSON.stringify({ status, evidence, inferenceAttempts }));
    } else if (mode && liveBody) {
      const bytes = await readFile(visionPath);
      const visionSha256 = sha256(bytes);
      let outfit;
      try {
        const runs = qualifiedVision(JSON.parse(bytes.toString()));
        const selected = JSON.parse(await readFile(`${outfitRoot}/${mode}/vision-selection.json`, 'utf8'));
        const run = runs.find(x => x.id === selected.id);
        if (!run || selected.approvedBy !== 'Project Owner' || selected.visionSha256 !== visionSha256) throw Error('missing Vision approval');
        outfit = { caseId: run.id, data: run.data.outfit };
      } catch { throw new ProviderError('vision_review_required'); }
      const prompt = outfitPrompt(outfit.data, mode);
      const dir = `${outfitRoot}/${mode}/live`;
      await reserve(dir); evidence = `${dir}/results.json`;
      const output = `${dir}/output.png`;
      const meta = { mode, visionSha256, visionCase: outfit.caseId, inputSha256: faceDigest, bodySha256: mode === 'body-reference' ? liveBody.digest : null, requestedModel: imageModel, output, prompt, outfit: outfit.data, startedAt };
      await json(evidence, { ...meta, status: 'RESERVED', inferenceAttempts }, 'wx');
      const edit = createImageFixtureAdapter({ base: config.base, model: imageModel, key: config.key, transport: '9router-codex-v063' });
      const t = performance.now(); inferenceAttempts = 1;
      const result = await edit('edit', undefined, { reference: face, prompt, bodyReference: mode === 'body-reference' ? liveBody.bytes : undefined });
      const size = portraitDimensions(result.png);
      await writeFile(output, result.png, { flag: 'wx' });
      const status = 'PENDING_VISUAL_REVIEW';
      await json(evidence, { ...meta, ...size, status, inferenceAttempts, reportedModel: result.reportedModel, outputSha256: sha256(result.png), elapsedMs: Math.round(performance.now() - t), finishedAt: new Date().toISOString() });
      console.log(JSON.stringify({ status, evidence, inferenceAttempts }));
    }
  }
} catch (error) {
  const fail = { status: evidence ? 'FAILED' : 'BLOCKED', error: error instanceof ProviderError ? error.code : 'benchmark_failed', httpStatus: error instanceof ProviderError ? error.status : undefined, inferenceAttempts };
  if (evidence) await json(evidence.replace(/results\.json$/, 'failure.json'), fail, 'wx');
  console.log(JSON.stringify(fail)); process.exitCode = 1;
}
