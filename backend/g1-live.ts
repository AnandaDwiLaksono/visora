import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { z } from 'zod';
import { aiConfig, gateway, ProviderError, visionModel } from './provider.ts';
import { faceDigest, faceFixture, outfitRoot, portraitDimensions, sha256 } from './outfit-review.ts';
import { createImageFixtureAdapter, imageModel } from './image-provider.ts';
import { requestStyleAdvice } from './vision-hybrid.ts';
import { quizSchema } from '../src/quiz.ts';
import { outfitPrompt } from '../src/outfit.ts';
import type { Outfit } from '../src/outfit.ts';
import type { StyleAdvice } from '../src/style-advice.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const evidenceRoot = join(projectRoot, 'artifacts/visora-g1');
const version = '0.6.5'; // G1-only qualification, not ADR-027's Stage 06 allowlist.
const visionRoute = '/v1/chat/completions', imageRoute = '/v1/images/generations';
const readinessMs = 15 * 60_000;
const uuid = z.uuidv4();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const attempts = { vision: 0, image: 0 } as const;
const approvalDigest = 'a81d5edcee921660a5c2e52618083272091976c8cecaeeb6ed863f8c50d60201';
const selectionDigest = 'cab272329a75bfd0fd771aa366015cad39645a77244c96796be7e253e99fc45a';
const fixtureShape = { width: 418, height: 418, bytes: 137231 };
export const g1Preferences = { goal: 'outfit', fit: 'slim', context: 'formal', clothingSize: 'M', outfitStyle: 'smart-casual', palette: 'cool' } as const;
const fixtureContract = { caseId: 'occasion', mode: 'face-only', fixtureSha256: faceDigest, approvalSha256: approvalDigest, selectionSha256: selectionDigest, preferences: g1Preferences } as const;
export function g1Enabled(env: NodeJS.ProcessEnv) {
  return env.NODE_ENV !== 'production' && env.VISORA_G1_LAB === 'true';
}
export function g1Conflict(env: NodeJS.ProcessEnv) {
  return ['VISORA_G0_LAB', 'VISORA_SYNTHETIC_LAB', 'VISORA_HYBRID_EXPERIMENT'].some(key => env[key] === 'true');
}
export type G1Options = { env?: NodeJS.ProcessEnv; root?: string; request?: typeof fetch; metadataTimeout?: number; now?: () => number; stageTimeouts?: { vision: number; image: number } };

async function loadFixture(read: (path: string) => Promise<Buffer> = readFile) {
  const [face, ownerReview, selection] = await Promise.all([faceFixture, `${outfitRoot}/review.json`, `${outfitRoot}/face-only/vision-selection.json`].map(path => read(join(projectRoot, path))));
  if (sha256(face) !== faceDigest || face.length !== fixtureShape.bytes || face.readUInt32BE(16) !== fixtureShape.width || face.readUInt32BE(20) !== fixtureShape.height ||
      sha256(ownerReview) !== approvalDigest || sha256(selection) !== selectionDigest) throw Error('fixture mismatch');
  const owner = z.object({ approvedBy: z.literal('Project Owner'), verdict: z.literal('PASS'), visionSha256: digest, modes: z.object({ 'face-only': digest }), acceptance: z.record(z.enum(['AC-04B-01', 'AC-04B-02', 'AC-04B-03', 'AC-04B-04', 'AC-04B-05', 'AC-04B-06', 'AC-04B-07', 'AC-04B-08']), z.literal('PASS')) }).parse(JSON.parse(ownerReview.toString()));
  const selected = z.strictObject({ id: z.literal('occasion'), approvedBy: z.literal('Project Owner'), visionSha256: z.literal(owner.visionSha256) }).parse(JSON.parse(selection.toString()));
  const mode = await read(join(projectRoot, `${outfitRoot}/face-only/live/review.json`));
  if (sha256(mode) !== owner.modes['face-only']) throw Error('review mismatch');
  const modeReview = z.object({ verdict: z.literal('PASS'), reviewer: z.literal('Project Owner'), resultSha256: digest }).parse(JSON.parse(mode.toString()));
  const result = await read(join(projectRoot, `${outfitRoot}/face-only/live/results.json`));
  if (sha256(result) !== modeReview.resultSha256) throw Error('reviewed result mismatch');
  z.object({ mode: z.literal('face-only'), visionCase: z.literal(selected.id), visionSha256: z.literal(selected.visionSha256), inputSha256: z.literal(faceDigest), bodySha256: z.null(), requestedModel: z.literal(imageModel), inferenceAttempts: z.literal(1) }).parse(JSON.parse(result.toString()));
  quizSchema.parse(g1Preferences);
  return face;
}
async function pinnedFixture(read?: Parameters<typeof loadFixture>[0]) {
  try { return await loadFixture(read); } catch { throw new ProviderError('fixture_blocked'); }
}
export async function preflightG1(read?: Parameters<typeof loadFixture>[0]) {
  await pinnedFixture(read);
  return { status: 'PREPARED_NO_INFERENCE', ...fixtureContract, ...fixtureShape, version, visionRoute, imageRoute, attempts } as const;
}
function configured(env: NodeJS.ProcessEnv) {
  const key = env.AI_API_KEY;
  if (!g1Enabled(env) || g1Conflict(env) || !uuid.safeParse(env.VISORA_G1_SESSION_ID).success ||
      !key || !/^[\x21-\x7e]{1,4096}$/.test(key) || Object.entries(env).some(([name, value]) => name.startsWith('VITE_') && (name.includes('API_KEY') || value?.includes(key))) ||
      (env.AI_IMAGE_MODEL !== undefined && env.AI_IMAGE_MODEL !== imageModel) || env.AI_IMAGE_FALLBACK_MODEL ||
      (env.AI_IMAGE_BASE_URL !== undefined && env.AI_IMAGE_BASE_URL !== gateway) || (env.AI_TIMEOUT_MS !== undefined && env.AI_TIMEOUT_MS !== '60000')) throw new ProviderError('configuration_blocked');
  try { return { ...aiConfig(env), timeout: 60_000 }; } catch { throw new ProviderError('configuration_blocked'); }
}
const targets = [
  { model: visionModel, kind: 'llm', route: visionRoute, catalog: '/v1/models' },
  { model: imageModel, kind: 'image', route: imageRoute, catalog: '/v1/models/image' },
] as const;
const metadata = async (path: string, options: G1Options, method: 'GET' | 'OPTIONS' = 'GET', cancellation?: AbortSignal, key?: string) => {
  const deadline = AbortSignal.timeout(options.metadataTimeout ?? 5_000);
  const signal = cancellation ? AbortSignal.any([deadline, cancellation]) : deadline;
  try {
    signal.throwIfAborted();
    const response = await (options.request ?? fetch)(new URL(path, gateway), { method, redirect: 'error', cache: 'no-store', signal, ...(key && { headers: { Authorization: `Bearer ${key}` } }) });
    signal.throwIfAborted();
    if (!response.ok) { void response.body?.cancel().catch(() => {}); throw Error('metadata HTTP'); }
    if (method === 'OPTIONS') {
      void response.body?.cancel().catch(() => {});
      const allowed = [response.headers.get('allow'), response.headers.get('access-control-allow-methods')].join(',');
      if (!allowed.split(',').some(x => x.trim() === 'POST')) throw Error('POST not advertised');
      return null;
    }
    const reader = response.body?.getReader();
    if (!reader) throw Error('empty metadata');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2_000_000) throw Error('oversized metadata');
        chunks.push(value);
      }
      signal.throwIfAborted();
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) as unknown;
    } catch (error) { void reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
  } catch { throw new ProviderError(signal.aborted ? 'timeout' : 'metadata_blocked'); }
};
export async function checkVersion(options: G1Options, signal?: AbortSignal) {
  const body = await metadata('/api/version', options, 'GET', signal);
  if (!z.object({ currentVersion: z.literal(version) }).safeParse(body).success) throw new ProviderError('version_blocked');
}
const receiptSchema = z.strictObject({
  status: z.literal('READY_NO_INFERENCE'), runId: uuid, sessionId: uuid, checkedAt: z.number().int().positive(), expiresAt: z.number().int().positive(),
  version: z.literal(version), fixtureSha256: z.literal(faceDigest), approvalSha256: z.literal(approvalDigest), selectionSha256: z.literal(selectionDigest),
  caseId: z.literal('occasion'), mode: z.literal('face-only'), base: z.literal(gateway),
  vision: z.literal(visionModel), image: z.literal(imageModel), visionRoute: z.literal(visionRoute), imageRoute: z.literal(imageRoute),
  attempts: z.strictObject({ vision: z.literal(0), image: z.literal(0) }),
});
const reservationName = 'live-reservation';
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
async function ensureUnspent(root: string) {
  const present = await stat(join(root, reservationName)).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false;
    throw new ProviderError('reservation_blocked');
  });
  if (present) throw new ProviderError('spent');
}
export async function checkSyntheticGateway(options: G1Options, key?: string) {
  await checkVersion(options);
  for (const { catalog, model, kind, route } of targets) {
    const list = z.object({ data: z.array(z.object({ id: z.string() })) }).safeParse(await metadata(catalog, options, 'GET', undefined, key));
    if (!list.success || list.data.data.filter(entry => entry.id === model).length !== 1) throw new ProviderError('catalog_blocked');
    const info = z.object({ id: z.literal(model), kind: z.literal(kind), endpoint: z.literal(route), capabilities: z.array(z.string()).optional() }).safeParse(await metadata(`/v1/models/info?id=${encodeURIComponent(model)}`, options));
    if (!info.success || (kind === 'image' && !['text2img', 'edit', 'multiImage'].every(capability => info.data.capabilities?.includes(capability)))) throw new ProviderError('model_info_blocked');
    await metadata(route, options, 'OPTIONS');
  }
}
export async function readinessG1(options: G1Options = {}) {
  const { env = process.env, root = evidenceRoot, now = Date.now } = options;
  configured(env);
  await ensureUnspent(root);
  await preflightG1();
  await checkSyntheticGateway(options);
  await ensureUnspent(root);
  const checkedAt = now();
  const { preferences: _, ...identity } = fixtureContract;
  const receipt = receiptSchema.parse({ ...identity, status: 'READY_NO_INFERENCE', runId: randomUUID(), sessionId: env.VISORA_G1_SESSION_ID, checkedAt, expiresAt: checkedAt + readinessMs,
    version, base: gateway, vision: visionModel, image: imageModel, visionRoute, imageRoute, attempts });
  const raw = json(receipt);
  await mkdir(join(root, 'readiness'), { recursive: true });
  await writeFile(join(root, 'readiness', `${receipt.runId}.json`), raw, { flag: 'wx' });
  return { ...receipt, receiptSha256: sha256(Buffer.from(raw)) };
}

const approvalSchema = z.strictObject({ runId: uuid, receiptSha256: digest, approvedBy: z.literal('Project Owner'), acceptedPotentialCharge: z.literal(true), recordedAt: z.number().int().positive() });
async function loadReceipt(runId: string, options: G1Options) {
  const { env = process.env, root = evidenceRoot, now = Date.now } = options;
  try {
    const raw = await readFile(join(root, 'readiness', `${uuid.parse(runId)}.json`));
    const receipt = receiptSchema.parse(JSON.parse(raw.toString()));
    if (receipt.runId !== runId || receipt.sessionId !== env.VISORA_G1_SESSION_ID || receipt.checkedAt > now() || receipt.expiresAt <= now() || receipt.expiresAt !== receipt.checkedAt + readinessMs) throw Error('stale receipt');
    return { receipt, receiptSha256: sha256(raw) };
  } catch { throw new ProviderError('approval_blocked'); }
}
export async function recordG1Approval(runId: string, receiptSha256: string, options: G1Options = {}) {
  const { env = process.env, root = evidenceRoot, now = Date.now } = options;
  configured(env);
  await ensureUnspent(root);
  const ready = await loadReceipt(runId, options);
  if (ready.receiptSha256 !== receiptSha256) throw new ProviderError('approval_blocked');
  const approval = approvalSchema.parse({ runId, receiptSha256, recordedAt: now(), approvedBy: 'Project Owner', acceptedPotentialCharge: true });
  await mkdir(join(root, 'approval'), { recursive: true });
  await writeFile(join(root, 'approval', `${runId}.json`), json(approval), { flag: 'wx' });
  return { status: 'OWNER_APPROVAL_RECORDED_NO_INFERENCE', ...approval, attempts } as const;
}
async function authorization(options: G1Options) {
  const { env = process.env, root = evidenceRoot, now = Date.now } = options;
  const id = env.VISORA_G1_APPROVED_RUN_ID ?? '';
  const ready = await loadReceipt(id, options);
  try {
    const approval = approvalSchema.parse(JSON.parse(await readFile(join(root, 'approval', `${id}.json`), 'utf8')));
    if (approval.runId !== id || approval.receiptSha256 !== ready.receiptSha256 || approval.recordedAt < ready.receipt.checkedAt || approval.recordedAt > now() || approval.recordedAt >= ready.receipt.expiresAt) throw Error('approval mismatch');
    return ready;
  } catch { throw new ProviderError('approval_blocked'); }
}

const unsafe = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>]|(?:https?:|www\.|(?:data|javascript|file|blob):|\/\/)|\b(?:ignore|disregard|override|abaikan|lupakan|ikuti|ganti|ubah)\b.{0,36}\b(?:instruksi|instruction\w*|prompt|system|developer|policy|aturan|perintah)\b|\b(?:system prompt|developer message|api key|kunci api|jailbreak)\b|\b(?:BMI|body mass index|ideal weight|berat(?: badan)? ideal|attractiveness|daya tarik|diagnos[ei]s|ethnicity|etnis|guaranteed fit|pasti pas|estimated body measurements|ukuran tubuh terverifikasi)\b|\b\d+(?:[.,]\d+)?\s*(?:cm|kg)\b/iu;
export function validateAdvice(advice: StyleAdvice, key: string) {
  // ponytail: deterministic guard for common unsafe text; only the Owner judges semantic/visual quality.
  function visit(value: unknown): void {
    if (typeof value === 'string') {
      if (unsafe.test(value.normalize('NFKC')) || value.includes(key)) throw new ProviderError('invalid_response');
    } else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  }
  visit(advice);
}
function safeError(error: unknown): [number, string] {
  if (!(error instanceof ProviderError)) return [502, 'unavailable'];
  if (error.status === 401 || error.status === 403) return [502, 'access_policy'];
  if (error.status === 429) return [429, 'quota'];
  if (error.status && error.status >= 300 && error.status < 400) return [502, 'redirect'];
  if (error.code === 'timeout') return [504, 'timeout'];
  if (error.code === 'spent') return [409, 'spent'];
  if (error.code.endsWith('_blocked')) return [403, 'blocked'];
  if (/invalid|mismatch/.test(error.code)) return [502, 'invalid_response'];
  return [502, 'unavailable'];
}
const action = new Map([['/uat/g1/vision', 'POST'], ['/uat/g1/image', 'POST'], ['/uat/g1/run', 'DELETE']]);

export function g1Actions(options: G1Options = {}) {
  const { env = process.env, root = evidenceRoot, now = Date.now, stageTimeouts } = options;
  const reservation = join(root, reservationName);
  let active: { id: string; outfit: Outfit; expires: number; timer: ReturnType<typeof setTimeout>; imageController?: AbortController } | undefined;
  const invalidate = () => {
    const run = active;
    active = undefined;
    if (run) { clearTimeout(run.timer); run.imageController?.abort(); }
  };

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? '';
    if (!url.startsWith('/uat/g1/')) return next();
    const method = action.get(url);
    const reply = (status: number, data: unknown) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...(status >= 400 && { Connection: 'close' }) }).end(json(data));
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!method || req.method !== method || !g1Enabled(env)) { reply(404, { error: 'not_found' }); return; }
    const host = `127.0.0.1:${req.socket.localPort}`;
    const runId = req.headers['x-visora-g1-run'];
    const isVision = url === '/uat/g1/vision';
    if (req.socket.localAddress !== '127.0.0.1' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host || req.headers.origin !== `http://${host}` ||
        (req.headers['sec-fetch-site'] !== undefined && req.headers['sec-fetch-site'] !== 'same-origin') || req.headers['x-visora-g1-intent'] !== 'synthetic-outfit' ||
        (isVision ? runId !== undefined : !uuid.safeParse(runId).success)) { reply(403, { error: 'intent_required' }); return; }
    if (req.headers['transfer-encoding'] !== undefined || (req.headers['content-length'] !== undefined && req.headers['content-length'] !== '0')) { reply(400, { error: 'body_not_allowed' }); return; }
    const cancellation = new AbortController();
    let reservedStage: 'vision' | 'image' | undefined;
    let attemptedAt: number | undefined;
    let runDir: string | undefined;
    let publishedRun: typeof active;
    const record = (name: string, value: unknown) => writeFile(join(runDir!, `${name}.json`), json(value), { flag: 'wx' });
    const close = () => {
      if (!res.writableFinished) { cancellation.abort(); if (publishedRun && active === publishedRun) invalidate(); }
    };
    res.once('close', close);
    try {
      const config = configured(env);
      if (isVision) {
        await ensureUnspent(root);
        const { receipt, receiptSha256 } = await authorization(options);
        const face = await pinnedFixture();
        await checkVersion(options, cancellation.signal);
        if (now() >= receipt.expiresAt) throw new ProviderError('approval_blocked');
        cancellation.signal.throwIfAborted();
        try { await mkdir(reservation); } catch (error) { throw new ProviderError((error as NodeJS.ErrnoException).code === 'EEXIST' ? 'spent' : 'reservation_blocked'); }
        reservedStage = 'vision';
        runDir = join(root, receipt.runId);
        await mkdir(runDir);
        await record('reservation', { runId: receipt.runId, receiptSha256, fixtureSha256: faceDigest, version, createdAt: now() });
        cancellation.signal.throwIfAborted();
        attemptedAt = now();
        await record('vision-attempt', { attempt: 1, at: attemptedAt, model: visionModel });
        cancellation.signal.throwIfAborted();
        const result = await requestStyleAdvice({ ...config, timeout: stageTimeouts?.vision ?? config.timeout }, { preferences: g1Preferences,
          tfjs: { measurements: null, estimates: { shape: null, lighting: 'unverified' } }, image: () => `data:image/png;base64,${face.toString('base64')}` }, cancellation.signal);
        cancellation.signal.throwIfAborted();
        validateAdvice(result.data, config.key);
        const outfit = result.data.outfit;
        await record('vision-result', { status: 'VALIDATED', elapsedMs: result.elapsedMs, outfitSha256: sha256(Buffer.from(JSON.stringify(outfit))) });
        cancellation.signal.throwIfAborted();
        const ttl = 300_000;
        active = publishedRun = { id: receipt.runId, outfit, expires: now() + ttl, timer: setTimeout(invalidate, ttl).unref() };
        reply(200, { runId: receipt.runId, advice: result.data });
      } else {
        const run = active;
        if (!run || run.id !== runId) throw new ProviderError('spent');
        if (now() >= run.expires) { invalidate(); throw new ProviderError('spent'); }
        if (method === 'DELETE') { invalidate(); res.writeHead(204).end(); return; }
        if (run.imageController) throw new ProviderError('spent');
        run.imageController = cancellation; reservedStage = 'image';
        runDir = join(root, run.id);
        const face = await pinnedFixture();
        const brief = outfitPrompt(run.outfit, 'face-only');
        await checkVersion(options, cancellation.signal);
        if (now() >= run.expires || active !== run) throw new ProviderError('spent');
        cancellation.signal.throwIfAborted();
        attemptedAt = now();
        await record('image-attempt', { attempt: 1, at: attemptedAt, model: imageModel, transport: '9router-codex-v063', briefSha256: sha256(Buffer.from(brief)) });
        cancellation.signal.throwIfAborted();
        const signal = stageTimeouts ? AbortSignal.any([cancellation.signal, AbortSignal.timeout(stageTimeouts.image)]) : cancellation.signal;
        const image = await createImageFixtureAdapter({ ...config, model: imageModel, transport: '9router-codex-v063' })('edit', signal, { reference: face, prompt: brief });
        signal.throwIfAborted();
        if (image.png.length > 4_000_000 || image.png.includes(Buffer.from(config.key))) throw new ProviderError('invalid_response');
        const { width, height } = portraitDimensions(image.png);
        // ponytail: backend checks structure; Chromium must also decode before any image is shown.
        await writeFile(join(runDir, 'output.png'), image.png, { flag: 'wx' });
        await record('image-result', { status: 'PNG_VALIDATED_PENDING_OWNER_REVIEW', elapsedMs: now() - attemptedAt, reportedModel: image.reportedModel, pngSha256: sha256(image.png), width, height });
        signal.throwIfAborted();
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': image.png.length, 'X-Visora-Image-Width': width, 'X-Visora-Image-Height': height }).end(image.png);
      }
    } catch (error) {
      const [status, code] = cancellation.signal.aborted ? [504, 'timeout'] as const : safeError(error);
      if (reservedStage) await record(`${reservedStage}-result`, { status: code, ...(error instanceof ProviderError && error.status !== undefined && { httpStatus: error.status }), ...(attemptedAt !== undefined && { elapsedMs: now() - attemptedAt }) }).catch(() => {});
      if (!res.destroyed && !res.headersSent) reply(status, { error: code });
    } finally {
      if (reservedStage === 'image' || (reservedStage === 'vision' && cancellation.signal.aborted)) invalidate();
    }
  };
}

export function g1Plugin(options?: G1Options): Plugin {
  return { name: 'visora-g1', apply: 'serve',
    configResolved(config) {
      if (config.server.host !== '127.0.0.1' || g1Conflict(process.env)) throw Error('G1 requires an isolated loopback development server.');
    },
    configureServer(server) { server.middlewares.use(g1Actions(options)); },
  };
}
