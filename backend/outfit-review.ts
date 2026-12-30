import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { imageModel } from './image-provider.ts';
import { ProviderError, visionModel } from './provider.ts';
import { styleAdviceSchema } from '../src/style-advice.ts';
import { outfitPrompt } from '../src/outfit.ts';

export const benchmarkRoot = 'artifacts/visora-mvp33';
export const outfitRoot = `${benchmarkRoot}/benchmark-04B`;
export const faceFixture = `${benchmarkRoot}/benchmark-01/input.png`;
export const faceDigest = '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4';
export const bodyFixture = `${outfitRoot}/input-body.png`;
export const bodyDigest = '3411447ba77623d5b5a38e79249e381f0e8162b4a76cf7b4bdae53beca66e4a1';
export const photoFixtureRoot = `${outfitRoot}/fixture`;
export const sha256 = (value: Buffer) => createHash('sha256').update(value).digest('hex');
export const outfitModes = ['face-only', 'body-reference'] as const;
export const outfitCaseIds = ['control', 'fit', 'occasion', 'clothing-size', 'style'] as const;
export const checks04B = ['AC-04B-01', 'AC-04B-02', 'AC-04B-03', 'AC-04B-04', 'AC-04B-05', 'AC-04B-06', 'AC-04B-07', 'AC-04B-08'] as const;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const visualChecks = ['framing', 'faceConsistency', 'outfitItems', 'paletteFit', 'artifacts'] as const;
const pass = z.literal('PASS');
const allPass = <K extends string>(keys: readonly K[]) => z.record(z.enum(keys), pass);
const modeReview = z.strictObject({ verdict: pass, reviewer: z.literal('Project Owner'), resultSha256: hash, outputSha256: hash, checks: allPass(visualChecks) });
const aggregate = z.strictObject({ verdict: pass, approvedBy: z.literal('Project Owner'), modes: z.record(z.enum(outfitModes), hash), acceptance: allPass(checks04B), visionSha256: hash, visionChecks: allPass(outfitCaseIds), regressionSha256: hash });

export function portraitDimensions(png: Buffer) {
  if (png.length < 57 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR') throw new ProviderError('invalid_response');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  if (!width || !height || width * height > 16_000_000 || (width * 3 !== height * 2 && width * 4 !== height * 3)) throw new ProviderError('invalid_portrait_dimensions');
  let hasData = false;
  for (let offset = 33; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset), type = png.toString('ascii', offset + 4, offset + 8);
    offset += length + 12;
    if (offset > png.length || type === 'acTL') break;
    if (type === 'IDAT' && length) hasData = true;
    if (type === 'IEND' && length === 0 && hasData && offset === png.length) return { width, height };
  }
  throw new ProviderError('invalid_response');
}

export async function requirePhotoFixture() {
  try {
    const [bytes, raw, approval] = await Promise.all(['output.png', 'results.json', 'review.json'].map(name => readFile(`${photoFixtureRoot}/${name}`)));
    const result = JSON.parse(raw.toString());
    const review = z.object({ verdict: pass, resultSha256: hash, checks: allPass(['sameFictionalCharacter', 'headAndBothShoes', 'naturalPose', 'consistentLight', 'simpleClothing', 'photorealism'] as const) }).parse(JSON.parse(approval.toString()));
    const digest = sha256(bytes), dimensions = portraitDimensions(bytes);
    if (review.resultSha256 !== sha256(raw) || result.status !== 'PENDING_FIXTURE_REVIEW' || result.inputSha256 !== faceDigest || result.requestedModel !== imageModel || result.inferenceAttempts !== 1 || result.outputSha256 !== digest || digest === bodyDigest || bytes.length > 4_000_000 || result.width !== dimensions.width || result.height !== dimensions.height) throw Error('invalid fixture');
    return { bytes, digest };
  } catch { throw new ProviderError('fixture_review_required'); }
}

export function qualifiedVision(raw: unknown) {
  const runs = z.object({ status: z.literal('PENDING_QUALITATIVE_REVIEW'), model: z.literal(visionModel), inputSha256: z.literal(faceDigest), attempts: z.literal(5), runs: z.array(z.object({ id: z.enum(outfitCaseIds), model: z.literal(visionModel), data: styleAdviceSchema })).length(5) }).parse(raw).runs;
  if (new Set(runs.map(run => run.id)).size !== outfitCaseIds.length) throw new ProviderError('vision_review_required');
  return runs;
}

export async function requireOutfitReview() {
  const json = (bytes: Buffer) => JSON.parse(bytes.toString('utf8'));
  const evidence = async (path: string, digest: string) => {
    const bytes = await readFile(`${outfitRoot}/${path}`);
    if (sha256(bytes) !== digest) throw new Error('digest mismatch');
    return bytes;
  };
  try {
    const review = aggregate.parse(json(await readFile(`${outfitRoot}/review.json`)));
    const body = await requirePhotoFixture();
    const vision = qualifiedVision(json(await evidence('vision/results.json', review.visionSha256)));
    const regression = json(await evidence('regression.json', review.regressionSha256));
    allPass(checks04B).parse(regression.acceptance);
    if (regression.verdict !== 'PASS') throw new Error('missing qualification');
    for (const mode of outfitModes) {
      const prefix = `${mode}/live`;
      const entry = modeReview.parse(json(await evidence(`${prefix}/review.json`, review.modes[mode])));
      const result = json(await evidence(`${prefix}/results.json`, entry.resultSha256));
      const dimensions = portraitDimensions(await evidence(`${prefix}/output.png`, entry.outputSha256));
      if (result.status !== 'PENDING_VISUAL_REVIEW' || result.mode !== mode || result.inferenceAttempts !== 1 || result.requestedModel !== imageModel || result.inputSha256 !== faceDigest || result.visionSha256 !== review.visionSha256 || result.outputSha256 !== entry.outputSha256 || result.width !== dimensions.width || result.height !== dimensions.height) throw new Error('invalid mode evidence');
      const selected = vision.find(run => run.id === result.visionCase);
      if (!selected || outfitPrompt(selected.data.outfit, mode) !== result.prompt) throw new Error('inconsistent Vision result');
      if (mode === 'face-only' ? result.bodySha256 !== null : result.bodySha256 !== body.digest) throw new Error('invalid body evidence');
    }
  } catch { throw new ProviderError('previous_review_required'); }
}
