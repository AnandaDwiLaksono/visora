import { createHash } from 'node:crypto';
import { access, lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createImageFixtureAdapter, imageModel as model } from './image-provider.ts';
import { gateway, ProviderError } from './provider.ts';
import { benchmarkRoot as root, faceFixture as input, faceDigest as digest, requireOutfitReview, sha256 } from './outfit-review.ts';

const directory = `${root}/benchmark-01`;
const base = new URL(gateway);
const preserveHairEdit = 'Preserve all non-hairstyle facial and photographic characteristics: eyes, brows, nose, lips, jaw, apparent age, expression, skin tone, pores and stubble, head angle, pose, camera framing, lighting, shirt and gray background. No retouching, beautification, face reshaping, accessories or added border. Return one photorealistic PNG.';
const firstPrompt = [
  'Edit only the hairstyle of the fictional adult in the source portrait. Give them a short, neat 60:40 side part haircut with a clear off-center part and a compact sweep.',
  'Visibly reduce hair length and volume on both sides, including above and behind both ears. Add a clearly visible low taper around the temples and sideburns: gradually shorten just the lowest portion, blending into the longer hair above. Keep both ears exposed without hair covering their upper rims, with a clean side profile while retaining the original head angle.',
  'Leave approximately 5–7 cm of textured hair on top. Preserve the natural dark wavy hair texture and believable individual strands. No curtain bangs, medium-length side sweep, high fade or undercut.',
  preserveHairEdit,
].join(' ');
const preserveCapture = 'Keep the original head angle, pose, expression, framing, lighting and gray background. No retouching, beautification or added border. Return one photorealistic PNG.';
const preservePerson = 'Keep facial features, skin texture, apparent age and all hair unchanged.';
const futureLook = 'Preserve recognizable facial anatomy, gaze, expression, shirt and hair silhouette. Change only visible age cues in skin and hair color. No caricature, face reshaping, cosmetic retouch or added text. This is a fictional illustration, not a prediction.';
const stages = {
  '02': ['Short Comma Hair', `Edit only the hairstyle of the fictional adult in the source portrait. Give them short comma hair: one short, inward-curving comma fringe above the eyebrow, with a compact top and naturally shortened sides. Keep upper ear rims clear and retain dark wavy texture with individual strands. No center-parted curtains, long fringe over the eyes, high fade or undercut. ${preserveHairEdit}`],
  '03': ['Virtual Glasses', `Add only one pair of thin charcoal soft-square eyeglasses with clear lenses to the fictional adult. Fit the bridge to the nose and align temples with the ears; use believable perspective and subtle reflections. Keep eyes fully visible without magnification, tint or distortion. ${preservePerson} Keep the shirt unchanged. ${preserveCapture}`],
  '04': ['Smart Casual', `Replace only the visible shirt on the fictional adult with an open navy overshirt over a plain cream crew-neck tee. Show natural fabric folds and layered collar edges; no logos or accessories. ${preservePerson} Keep neck anatomy unchanged. ${preserveCapture}`],
  '05': ['Future Look +10', `Illustrate the fictional adult approximately 10 years older with subtle expression lines, natural skin texture and a few gray strands. ${futureLook} ${preserveCapture}`],
  '06': ['Future Look +20', `Illustrate the fictional adult approximately 20 years older, with more apparent but natural expression lines and visibly more gray hair than a subtle +10 interpretation. Avoid extreme aging. ${futureLook} ${preserveCapture}`],
} as const;
const initial = `${directory}/live`;
const retry = `${directory}/retry-01`;
const [mode, id, intent, ...extra] = process.argv.slice(2);
const stage = mode === '--stage' && id && Object.hasOwn(stages, id) ? id as keyof typeof stages : undefined;
const destination = stage ? `${root}/benchmark-${stage}/live` : retry;
const summary = { stage: stage ?? '01', category: stage ? stages[stage][0] : '60:40 Side Part + Low Taper', input, source: 'Design Baseline v1.0, sample-atlas.webp top-left tile, 418×418', inputSha256: digest, prompt: stage ? stages[stage][1] : firstPrompt, gateway, endpoint: '/v1/images/generations', requestedModel: model, reportedModel: null as string | null, startedAt: null as string | null, finishedAt: null as string | null, elapsedMs: null as number | null, output: null as string | null, inferenceAttempts: 0, quality: 'NOT_REVIEWED', route: 'NOT_CORRELATED' };
const live = mode === '--retry' || intent === '--live';
const readiness = stage === '06' && intent === '--live-readiness';
const key = process.env.AI_API_KEY?.trim();
const apiKeyPresent = Boolean(key && !/[\r\n]/.test(key));
// Wire contract identifier, not the running gateway's version (ADR-027).
const transportContract = '9router-codex-v063';

async function verifyGatewayVersion() {
  const signal = AbortSignal.timeout(5000);
  const version = await fetch(new URL('/api/version', base), { redirect: 'error', signal }).catch(error => {
    if (stage !== '06') throw error;
    throw new ProviderError(signal.aborted ? 'gateway_version_timeout' : 'gateway_unavailable');
  });
  if (!version.ok) throw stage === '06' ? new ProviderError('gateway_version_http', version.status) : new ProviderError('configuration');
  const metadata = await version.json().catch(error => {
    if (stage !== '06') throw error;
    throw new ProviderError(signal.aborted ? 'gateway_version_timeout' : 'gateway_version_invalid');
  });
  if (stage === '06' && (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || !Object.hasOwn(metadata, 'currentVersion'))) throw new ProviderError('gateway_version_invalid');
  const actual = metadata.currentVersion;
  if (actual === '0.6.3' || (stage === '06' && actual === '0.6.5')) return actual;
  throw new ProviderError(stage === '06' ? 'gateway_version_invalid' : 'configuration');
}

async function requirePreviousReview(stage: keyof typeof stages) {
  if (stage === '05') return requireOutfitReview();
  const predecessor = { '03': '02', '04': '03', '06': '05' } as const;
  const previous = stage === '02' ? retry : `${root}/benchmark-${predecessor[stage]}/live`;
  try {
    const raw = await readFile(`${previous}/results.json`);
    const result = JSON.parse(raw.toString('utf8'));
    const review = JSON.parse(await readFile(`${previous}/review.json`, 'utf8'));
    const accepted = stage === '02' ? review.verdict === 'PASS_WITH_LIMITATIONS' && review.approvedUse === 'Fictional MVP hairstyle inspiration only'
      : review.verdict === 'PASS' || (stage === '06' && review.verdict === 'PASS_WITH_LIMITATIONS');
    if (!accepted || result.status !== 'PENDING_VISUAL_REVIEW' || result.inferenceAttempts !== 1 || result.requestedModel !== model || result.inputSha256 !== digest || result.output !== `${previous}/output.png`) throw new Error('not accepted');
    if (stage === '06') {
      if (review.approvedBy !== 'Project Owner' || review.inputSha256 !== digest || review.resultSha256 !== sha256(raw) || result.stage !== '05' || result.input !== input) throw new Error('invalid approval or result evidence');
      const png = await readFile(`${previous}/output.png`);
      if (review.outputSha256 !== sha256(png) || png.length < 33 || png.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' || !png.readUInt32BE(16) || !png.readUInt32BE(20)) throw new Error('invalid output evidence');
    } else await access(`${previous}/output.png`);
  } catch { throw new ProviderError('previous_review_required'); }
}

let run: string | undefined;
let gatewayEvidence: { gatewayVersion: string; transportContract: string } | undefined;
try {
  if (extra.length || (stage ? intent !== undefined && !live && !readiness : mode !== undefined && (mode !== '--retry' || id !== undefined))) throw new ProviderError('configuration');
  const reference = await readFile(input);
  if (createHash('sha256').update(reference).digest('hex') !== digest) throw new ProviderError('fixture_digest_mismatch');
  if (!live && !readiness) {
    if (stage === '06') await requirePreviousReview(stage);
    console.log(JSON.stringify({ status: 'PREPARED_NO_INFERENCE', ...(stage ? { liveDirectory: destination } : { retryDirectory: retry }), ...summary }));
  } else if (live && !apiKeyPresent) {
    console.log(JSON.stringify({ status: 'BLOCKED', missing: ['AI_API_KEY'], inferenceAttempts: 0 })); process.exitCode = 1;
  } else {
    if (stage) await requirePreviousReview(stage);
    else {
      const original = JSON.parse(await readFile(`${initial}/results.json`, 'utf8'));
      if (original.status !== 'PENDING_VISUAL_AND_ROUTE_REVIEW' || original.inferenceAttempts !== 1 || original.requestedModel !== model || original.inputSha256 !== digest || original.output !== `${initial}/output.png`) throw new ProviderError('configuration');
      await access(`${initial}/output.png`);
    }
    if (readiness) {
      const reservation = await lstat(destination).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (reservation) throw new ProviderError('already_reserved');
    }
    const gatewayVersion = await verifyGatewayVersion();
    if (readiness) {
      console.log(JSON.stringify({ status: apiKeyPresent ? 'READY_NO_INFERENCE' : 'BLOCKED', stage, gateway, gatewayVersion, transportContract, apiKeyPresent, dependencyGate: 'PASS', reservation: 'UNRESERVED', inferenceAttempts: 0, ...(!apiKeyPresent && { missing: ['AI_API_KEY'] }) }));
      if (!apiKeyPresent) process.exitCode = 1;
    } else {
      if (stage === '06') gatewayEvidence = { gatewayVersion, transportContract };
      if (stage) await mkdir(`${root}/benchmark-${stage}`, { recursive: true });
      try { await mkdir(destination); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ProviderError('already_reserved');
        throw error;
      }
      run = destination; // Atomic reservation: even an ambiguous timeout requires manual review; never auto-repeat.
      const edit = createImageFixtureAdapter({ base, model, key: key!, transport: transportContract });
      summary.startedAt = new Date().toISOString();
      await writeFile(`${run}/results.json`, JSON.stringify({ status: 'RESERVED', ...summary, ...gatewayEvidence }, null, 2));
      const start = performance.now();
      summary.inferenceAttempts = 1;
      try {
        const response = await edit('edit', undefined, { reference, prompt: summary.prompt });
        summary.reportedModel = response.reportedModel;
        await writeFile(`${run}/output.png`, response.png, { flag: 'wx' });
        summary.output = `${run}/output.png`;
      } finally {
        summary.elapsedMs = Math.round(performance.now() - start);
        summary.finishedAt = new Date().toISOString();
      }
      await writeFile(`${run}/results.json`, JSON.stringify({ status: 'PENDING_VISUAL_REVIEW', ...summary, ...gatewayEvidence }, null, 2));
      console.log(JSON.stringify({ status: 'PENDING_VISUAL_REVIEW', evidence: `${run}/results.json`, inferenceAttempts: 1 }));
    }
  }
} catch (error) {
  const code = error instanceof ProviderError ? error.code : 'benchmark_failed';
  const failure = { status: !run && (readiness || (stage === '06' && live)) ? 'BLOCKED' : 'FAILED', error: code, httpStatus: error instanceof ProviderError ? error.status : undefined };
  if (run) await writeFile(`${run}/results.json`, JSON.stringify({ ...failure, ...summary, ...gatewayEvidence }, null, 2));
  console.log(JSON.stringify({ ...failure, inferenceAttempts: summary.inferenceAttempts }));
  process.exitCode = 1;
}
