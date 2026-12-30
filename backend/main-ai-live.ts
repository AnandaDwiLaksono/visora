import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { aiConfig, gateway, ProviderError, visionModel } from './provider.ts';
import { checkSyntheticGateway, checkVersion, g1Preferences, preflightG1, validateAdvice } from './g1-live.ts';
import { createImageFixtureAdapter, imageModel } from './image-provider.ts';
import { faceDigest, faceFixture, portraitDimensions, sha256 } from './outfit-review.ts';
import { requestStyleAdvice } from './vision-hybrid.ts';
import { mainPortraitFixture } from './main-ai-portraits.ts';
import type { MainLiveAdapter } from './main-ai-stub.ts';
import { canonicalJson } from '../src/canonical-json.ts';
import { outfitPrompt } from '../src/outfit.ts';
import type { StyleAdvice } from '../src/style-advice.ts';

const project = fileURLToPath(new URL('../', import.meta.url));
const folder = join(project, 'artifacts/visora-main-live');
const budget = { vision: 1, outfit: 1, hair: 1, glasses: 1, future10: 1, future20: 1 } as const;
export const mainLiveIdentity = { gateway, version: '0.6.5', visionModel, visionEndpoint: '/v1/chat/completions', imageModel,
  imageEndpoint: '/v1/images/generations', transport: '9router-codex-v063', fixture: faceFixture, fixtureSha256: faceDigest, preferences: g1Preferences,
  mode: 'face-only', budget, notice: 'main-synthetic-live-v1' } as const;
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const digest = (value: string) => sha256(Buffer.from(value));
const write = (path: string, value: unknown) => writeFile(path, json(value), { flag: 'wx' });
const id = z.uuidv4();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const receiptSchema = z.strictObject({ runId: id, status: z.literal('METADATA_READY_NO_INFERENCE'), scopeSha256: z.literal(digest(canonicalJson(mainLiveIdentity))),
  checkedAt: z.number().int().positive(), expiresAt: z.number().int().positive() });
const approvalSchema = z.strictObject({ runId: id, receiptSha256: hash, approvedBy: z.literal('Project Owner'), recordedAt: z.number().int().positive(),
  acknowledgedSyntheticEgressAndCharge: z.literal(true), credentialedMetadataRequestVerified: z.literal(true) });
export type MainLiveOptions = { root?: string; request?: typeof fetch; env?: NodeJS.ProcessEnv; envFile?: string; now?: () => number };
function settings(options: MainLiveOptions) {
  return { root: options.root ?? folder, env: options.env ?? process.env, now: options.now ?? Date.now };
}
const lifetime = 15 * 60_000;
const path = (root: string, kind: 'readiness' | 'approval', runId: string) => join(root, kind, `${id.parse(runId)}.json`);
const sourcePaths = ['backend/main-ai-live.ts', 'backend/main-ai-stub.ts', 'backend/main-ai-portraits.ts', 'backend/g1-live.ts', 'backend/provider.ts', 'backend/image-provider.ts', 'backend/vision-hybrid.ts', 'backend/outfit-review.ts', 'src/App.tsx', 'src/Report.tsx', 'src/OutfitCard.tsx', 'src/MainAiStub.tsx', 'src/main-ai-contract.ts', 'src/style-advice.ts', 'src/outfit.ts', 'src/canonical-json.ts', 'vite.config.ts'];
const sourceSha256 = async () => digest(canonicalJson(await Promise.all(sourcePaths.map(async name => [name, sha256(await readFile(join(project, name)))]))));
const blocked = () => new ProviderError('main_live_blocked');

async function providerEnv(options: MainLiveOptions) {
  const env = settings(options).env;
  if (options.env && !options.envFile) return env;
  try {
    const file = parseEnv(await readFile(options.envFile ?? join(project, '.env'), 'utf8'));
    // Dotenv cannot enable live mode, set a receipt, or change Node/Vite settings.
    return { ...Object.fromEntries(Object.entries(file).filter(([name]) => /^(AI|VITE)_/.test(name))), ...env };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return env;
    throw blocked();
  }
}

function configured(env: NodeJS.ProcessEnv) {
  const raw = env.AI_API_KEY;
  if (env.NODE_ENV === 'production' || !raw || !/^[\x21-\x7e]{1,4096}$/.test(raw) ||
      (env.AI_IMAGE_BASE_URL !== undefined && env.AI_IMAGE_BASE_URL !== gateway) ||
      (env.AI_IMAGE_MODEL !== undefined && env.AI_IMAGE_MODEL !== imageModel) || env.AI_IMAGE_FALLBACK_MODEL ||
      (env.AI_TIMEOUT_MS !== undefined && env.AI_TIMEOUT_MS !== '60000') ||
      Object.entries(env).some(([name, value]) => name.startsWith('VITE_') && (name.includes('KEY') || value?.includes(raw)))) throw blocked();
  return { ...aiConfig(env), timeout: 60_000 };
}

async function pinnedFace() {
  const bytes = await readFile(join(project, faceFixture));
  if (sha256(bytes) !== faceDigest) throw blocked();
  return bytes;
}

export async function preflightMainLive() {
  await preflightG1(); // Fixture provenance only — no G1 readiness, reservation, or dispatch.
  await Promise.all(['hair', 'glasses', 'future10', 'future20'].map(slot => mainPortraitFixture(slot as 'hair' | 'glasses' | 'future10' | 'future20')));
  return { status: 'PREPARED_NO_INFERENCE', ...mainLiveIdentity, sourceSha256: await sourceSha256(), attempts: 0 };
}

export async function readinessMainLive(options: MainLiveOptions = {}) {
  const { root, now } = settings(options);
  const { sourceSha256: source } = await preflightMainLive();
  await checkSyntheticGateway(options);
  const checkedAt = now();
  const receipt = { ...receiptSchema.parse({ status: 'METADATA_READY_NO_INFERENCE', runId: randomUUID(), checkedAt, expiresAt: checkedAt + lifetime,
    scopeSha256: digest(canonicalJson(mainLiveIdentity)) }), sourceSha256: source };
  await mkdir(join(root, 'readiness'), { recursive: true });
  await write(path(root, 'readiness', receipt.runId), receipt);
  return { ...receipt, receiptSha256: digest(json(receipt)), attempts: 0 };
}

async function checkedReceipt(runId: string, receiptHash: string, options: MainLiveOptions) {
  const { root, now } = settings(options);
  const raw = await readFile(path(root, 'readiness', runId));
  const receipt = receiptSchema.extend({ sourceSha256: hash }).parse(JSON.parse(raw.toString('utf8')));
  if (receipt.runId !== runId || sha256(raw) !== receiptHash || receipt.checkedAt > now() || receipt.expiresAt <= now() ||
      receipt.expiresAt !== receipt.checkedAt + lifetime || receipt.sourceSha256 !== await sourceSha256()) throw blocked();
  return receipt;
}

export async function credentialedReadinessMainLive(options: MainLiveOptions = {}) {
  const { key } = configured(await providerEnv(options));
  await checkSyntheticGateway(options, key);
  return { status: 'CREDENTIALED_METADATA_READY_NO_INFERENCE', attempts: 0 } as const;
}

export async function approveMainLive(runId: string, receiptSha256: string, options: MainLiveOptions = {}) {
  const { root, now } = settings(options);
  await checkedReceipt(runId, receiptSha256, options);
  await credentialedReadinessMainLive(options);
  await checkedReceipt(runId, receiptSha256, options);
  const approval = approvalSchema.parse({ runId, receiptSha256, approvedBy: 'Project Owner', recordedAt: now(),
    acknowledgedSyntheticEgressAndCharge: true, credentialedMetadataRequestVerified: true });
  await mkdir(join(root, 'approval'), { recursive: true });
  await write(path(root, 'approval', runId), approval);
  return { status: 'OWNER_APPROVAL_RECORDED_NO_INFERENCE', ...approval, attempts: 0 };
}

export async function createMainLiveAdapter(options: MainLiveOptions = {}): Promise<MainLiveAdapter> {
  const { root, env, now } = settings(options), config = configured(await providerEnv(options));
  const runId = id.parse(env.VISORA_MAIN_LIVE_RUN_ID), receiptHash = hash.parse(env.VISORA_MAIN_LIVE_RECEIPT_SHA256);
  const runDir = join(root, 'runs', runId);
  const guard = async () => {
    if (env.VISORA_MAIN_AI_LIVE !== 'true' || ['VISORA_MAIN_AI_STUB', 'VISORA_G0_LAB', 'VISORA_G1_LAB', 'VISORA_HYBRID_EXPERIMENT', 'VISORA_SYNTHETIC_LAB'].some(k => env[k] === 'true') || configured(await providerEnv(options)).key !== config.key) throw blocked();
    const receipt = await checkedReceipt(runId, receiptHash, options);
    const approval = approvalSchema.parse(JSON.parse(await readFile(path(root, 'approval', runId), 'utf8')));
    if (approval.runId !== runId || approval.receiptSha256 !== receiptHash || approval.recordedAt < receipt.checkedAt || approval.recordedAt > now() || approval.recordedAt >= receipt.expiresAt) throw blocked();
    return receipt;
  };
  const { expiresAt } = await guard();
  if (await stat(runDir).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return false; throw e; })) throw blocked();
  let sessionSha256: string | undefined;
  const record = (name: string, data: object) => write(join(runDir, `${name}.json`), { runId, sessionSha256, receiptSha256: receiptHash, at: new Date(now()).toISOString(), ...data });
  let currentAdviceSha: string | undefined, future10: string | undefined;
  let stopped = false;
  const check = async (signal: AbortSignal) => {
    if (stopped) throw blocked();
    await guard();
    signal.throwIfAborted();
  };
  const request: typeof fetch = async (input, init) => {
    const target = new URL(String(input));
    if (init?.method !== 'POST' || ![`${gateway}/chat/completions`, `${gateway}/images/generations`].includes(target.href)) throw blocked();
    const signal = init.signal;
    if (!signal) throw blocked();
    await checkVersion(options, signal);
    await check(signal); // Last guard directly before dispatch. No fallback or retry.
    return (options.request ?? fetch)(target, init);
  };
  const run = async <T>(stage: string, signal: AbortSignal, metadata: object, work: () => Promise<T>): Promise<T> => {
    let attempt = false;
    try {
      await check(signal);
      // Exclusive directory and write-once attempt files survive abort, restart, and parallel processes.
      if (stage === 'vision') { await mkdir(join(root, 'runs'), { recursive: true }); await mkdir(runDir); }
      await record(`${stage}-attempt`, metadata); attempt = true;
      signal.throwIfAborted();
      return await work();
    } catch (error) {
      stopped = true; currentAdviceSha = future10 = undefined;
      if (attempt) await record(`${stage}-failure`, { status: signal.aborted ? 'CANCELLED_OR_TIMEOUT' : 'STOPPED',
        ...(error instanceof ProviderError && typeof error.status === 'number' && { httpStatus: error.status }) }).catch(() => {});
      throw blocked();
    }
  };
  return {
    runId, expiresAt,
    async vision(signal, browserSessionSha256) {
      if (sessionSha256 || !hash.safeParse(browserSessionSha256).success) throw blocked();
      sessionSha256 = browserSessionSha256;
      const face = await pinnedFace();
      return run('vision', signal, { attempt: 1, model: visionModel, fixtureSha256: faceDigest, parent: 'owner-approval' }, async () => {
        const result = await requestStyleAdvice(config, { preferences: g1Preferences, tfjs: { measurements: null, estimates: { shape: null, lighting: 'unverified' } },
          image: () => `data:image/png;base64,${face.toString('base64')}` }, signal, request, true);
        signal.throwIfAborted(); validateAdvice(result.data, config.key);
        const canonical = canonicalJson(result.data), adviceSha256 = digest(canonical);
        await writeFile(join(runDir, 'recommendation.json'), canonical, { flag: 'wx' });
        await record('vision-result', { parent: 'vision-attempt', adviceSha256, outfitSha256: digest(canonicalJson(result.data.outfit)),
          briefSha256: digest(outfitPrompt(result.data.outfit, 'face-only')), elapsedMs: result.elapsedMs, status: 'VALIDATED' });
        signal.throwIfAborted(); currentAdviceSha = adviceSha256;
        return result.data;
      });
    },
    async image(slot, advice, signal, parentSha) {
      const adviceSha256 = digest(canonicalJson(advice)), stage = `image-${slot}`;
      if (!Object.hasOwn(budget, slot) || !currentAdviceSha || currentAdviceSha !== adviceSha256 ||
          (slot === 'future20' ? !future10 || parentSha !== future10 : parentSha !== undefined)) { stopped = true; throw blocked(); }
      const face = await pinnedFace();
      const prompt = slot === 'outfit' ? outfitPrompt(advice.outfit, 'face-only') : slot === 'hair' || slot === 'glasses'
        ? portraitPrompt(slot, advice) : (await mainPortraitFixture(slot)).prompt;
      const briefSha256 = digest(prompt), parent = parentSha ? 'image-future10-result' : 'vision-result';
      return run(stage, signal, { attempt: 1, model: imageModel, parent, parentSha, adviceSha256, briefSha256, fixtureSha256: faceDigest }, async () => {
        await writeFile(join(runDir, `${stage}-brief.txt`), prompt, { flag: 'wx' });
        signal.throwIfAborted();
        const started = performance.now();
        const image = await createImageFixtureAdapter({ ...config, model: imageModel, transport: '9router-codex-v063' }, request)('edit', signal, { reference: face, prompt });
        signal.throwIfAborted();
        const { png } = image;
        if (png.length > 4_000_000 || png.length < 57 || png.includes(Buffer.from(config.key))) throw blocked();
        const { width, height } = slot === 'outfit' ? portraitDimensions(png) : { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
        if (slot !== 'outfit' && (!width || width !== height || width > 2048)) throw blocked();
        const outputSha256 = sha256(png);
        await writeFile(join(runDir, `${stage}.png`), png, { flag: 'wx' });
        await record(`${stage}-result`, { status: 'PNG_PENDING_OWNER_REVIEW', parent: `${stage}-attempt`, parentSha, adviceSha256,
          briefSha256, outputSha256, width, height, elapsedMs: Math.round(performance.now() - started), reportedModel: image.reportedModel, upstreamIdentity: 'NOT_ATTESTED' });
        signal.throwIfAborted(); if (slot === 'future10') future10 = outputSha256;
        return { png, width, height, outputSha256, prompt };
      });
    },
  };
}

function portraitPrompt(slot: 'hair' | 'glasses', advice: StyleAdvice) {
  const edit = slot === 'hair' ? `Change only hair to the recommended style: ${advice.hair[0].title}. Styling brief: ${advice.hair[0].barber}.` :
    `Add only the recommended eyeglasses: ${advice.glasses.title}. Frame brief: ${advice.glasses.details}. Do not imply optical performance or measured fit.`;
  return `Edit the single fictional adult reference. ${edit} Preserve facial anatomy, identity cues, expression, angle, lighting, shirt, framing and neutral background. No retouch, reshaping, text or medical claim. Return one square photorealistic PNG.`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [action, runId, receipt, acknowledgement] = process.argv.slice(2);
    if (['readiness', 'credentialed-readiness', 'approve'].includes(action) && process.permission?.has('net') === false)
      throw new ProviderError('node_network_permission_required');
    const result = action === 'preflight' && process.argv.length === 3 ? await preflightMainLive() :
      action === 'readiness' && process.argv.length === 3 ? await readinessMainLive() :
      action === 'credentialed-readiness' && process.argv.length === 3 ? await credentialedReadinessMainLive() :
      action === 'approve' && process.argv.length === 6 && acknowledgement === '--owner-authorized-synthetic-1v5i' && runId && receipt
        ? await approveMainLive(runId, receipt) : (() => { throw blocked(); })();
    console.log(JSON.stringify(result));
  } catch (error) { console.error(JSON.stringify({ status: 'BLOCKED_NO_INFERENCE', error: error instanceof ProviderError ? error.code : 'invalid_or_missing_evidence' })); process.exitCode = 1; }
}
