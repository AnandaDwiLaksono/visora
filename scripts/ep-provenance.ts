import { randomUUID } from 'node:crypto';
import { link, lstat, mkdir, readFile, readdir, realpath, rm, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { faceDigest, outfitRoot, portraitDimensions, sha256 } from '../backend/outfit-review.ts';
import { imageModel } from '../backend/image-provider.ts';
import { visionModel } from '../backend/provider.ts';
import { localOutfit, outfitPrompt, outfitSchema } from '../src/outfit.ts';
import type { Outfit } from '../src/outfit.ts';
import { canonicalJson } from '../src/canonical-json.ts';

const root = resolve(import.meta.dirname, '../artifacts/visora-g2-provenance');
const schemaVersion = 1, generator = 'outfit-face-only/v1', runner = 'ep-offline/v1';
const mode = 'face-only';
export const ttlMs = 7 * 24 * 60 * 60_000;
const legacyRunId = '0db86c20-6d14-4335-87b4-8ea562117963';
export async function approvedStubOutfit(): Promise<Outfit> {
  const bytes = await readFile(resolve(import.meta.dirname, '..', outfitRoot, 'vision/results.json'));
  if (sha256(bytes) !== 'd6bfb01db01a022f8e6aa12d911073c29a7d8832e10a1549511a18915ca4219e') fail('EP05_NOT_SYNTHETIC');
  const result = z.object({ runs: z.array(z.object({ id: z.string(), data: z.object({ outfit: outfitSchema }) })) }).safeParse(JSON.parse(bytes.toString()));
  return (result.success && result.data.runs.find(item => item.id === 'occasion')?.data.outfit) || fail('EP05_NOT_SYNTHETIC');
}
const fixtureOutfits = [
  localOutfit({ context: 'formal', palette: 'cool' }),
  { ...localOutfit({ context: 'formal', fit: 'slim', palette: 'cool' }), title: 'Fixture · Blazer biru', reason: 'Lapisan ringan.\nPilih ulang sesuai suasana.' },
];
const routes = { vision: '/v1/chat/completions', image: '/v1/images/generations' };
const stages = ['readiness', 'approval', 'reservation', 'vision-attempt', 'vision-result', 'image-attempt', 'image-result', 'report', 'screenshot', 'pdf'] as const;
type Stage = (typeof stages)[number];
const stageFile = (stage: Stage) => `${String(stages.indexOf(stage)).padStart(2, '0')}-${stage}.json`;
const pngFile = 'output.png', outfitFile = 'recommendation.json', briefFile = 'brief.txt', manifestFile = 'manifest.json';
const parent = (stage: Stage) => stage === 'pdf' ? 'report' : stages[stages.indexOf(stage) - 1] ?? null;
const uuid = z.uuidv4().refine(id => id === id.toLowerCase() && id !== legacyRunId);
const hex = z.string().regex(/^[0-9a-f]{64}$/);
const utcSchema = z.iso.datetime({ precision: 3 });
const viewportSchema = z.strictObject({ width: z.number().int().min(1).max(4096), height: z.number().int().min(1).max(4096) });
const bindingSchema = z.strictObject({ runId: uuid, reportStageId: z.literal('report'), outputSha256: hex, viewport: viewportSchema, tool: z.string().regex(/^Chromium \d+\.\d+\.\d+\.\d+$/) });
type Binding = z.infer<typeof bindingSchema>;
type Kind = 'screenshot' | 'pdf';
type Report = { runId: string; stageId: 'report'; outputSha256: string; utc: string; outfit: Outfit };
const captureFiles = { screenshot: 'report.png', pdf: 'report.pdf' } as const;
const fail = (code: string): never => { throw Error(code); };
function requireOffline() {
  if (!process.permission?.has || process.permission.has('net')) fail('EP06_NETWORK_PERMISSION');
}

export const canonical = (value: unknown) => Buffer.from(canonicalJson(value), 'utf8');
export function parseCanonical(bytes: Buffer): unknown {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const parsed: unknown = JSON.parse(text);
    // Round-trip equality also rejects duplicate keys, including escaped aliases.
    if (canonical(parsed).equals(bytes)) return parsed;
  } catch { /* Never emit source bytes or parser errors. */ }
  return fail('EP02_CANONICAL');
}
async function recommendation(input: unknown) {
  const parsed = outfitSchema.safeParse(input);
  if (!parsed.success) return fail('EP03_RECOMMENDATION');
  const bytes = canonical(parsed.data);
  if (![...fixtureOutfits, await approvedStubOutfit()].some(fixture => bytes.equals(canonical(fixture)))) fail('EP05_NOT_SYNTHETIC');
  return { outfit: parsed.data, bytes, outfitSha256: sha256(bytes) };
}
const generatorSha = async () => sha256(await readFile(new URL('../src/outfit.ts', import.meta.url)));

async function plainDir(path: string) {
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isDirectory() || stat.isSymbolicLink() || await realpath(path) !== path) fail('EP05_PATH');
}
async function locate(runId: string) {
  if (!uuid.safeParse(runId).success) fail('EP05_PATH');
  await plainDir(root);
  return join(root, runId);
}
async function bytesAt(dir: string, name: string, code: string, max = 8_000_000) {
  try {
    const path = join(dir, name);
    const stat = await lstat(path);
    if (stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size <= max) return await readFile(path);
  } catch { /* Sanitized failure below. */ }
  return fail(code);
}
async function commit(dir: string, name: string, bytes: Buffer) {
  const pending = join(dir, `.${randomUUID()}.pending`);
  try {
    await plainDir(dir);
    await writeFile(pending, bytes, { flag: 'wx', mode: 0o600, flush: true });
    // Same-filesystem NTFS hard link publishes the completed file without overwrite.
    await link(pending, join(dir, name));
    await unlink(pending);
  } catch {
    await unlink(pending).catch(() => {});
    fail('EP03_STORAGE');
  }
}

const common = { schemaVersion, runner, generator, mode, fixtureSha256: faceDigest, execution: 'offline-stub' } as const;
const envelope = z.strictObject({ schemaVersion: z.literal(schemaVersion), runner: z.literal(runner), generator: z.literal(generator), mode: z.literal(mode), fixtureSha256: z.literal(faceDigest), execution: z.literal('offline-stub'),
  runId: uuid, stageId: z.enum(stages), parentStageId: z.enum(stages).nullable(), seq: z.number().int(), utc: utcSchema, data: z.record(z.string(), z.unknown()) });
async function chain(dir: string, runId: string, names: readonly Stage[]) {
  let previous = '';
  const records = {} as Partial<Record<Stage, z.infer<typeof envelope>>>;
  for (const stage of names) {
    const code = stages.indexOf(stage) >= 8 ? 'EP04_CAPTURE' : 'EP01_STAGE';
    const bytes = await bytesAt(dir, stageFile(stage), code, 8192);
    const r = envelope.safeParse(parseCanonical(bytes));
    if (!r.success || r.data.runId !== runId || r.data.stageId !== stage || r.data.parentStageId !== parent(stage) || r.data.seq !== stages.indexOf(stage) || r.data.utc < previous) return fail(code);
    previous = r.data.utc;
    records[stage] = r.data;
  }
  return records;
}
const same = (a: unknown, b: unknown, code: string) => { if (!canonical(a).equals(canonical(b))) fail(code); };
const visionAttempt = { requestedModel: visionModel, route: routes.vision, attempt: 1 };
const approval = { scope: 'fixture-provenance-only', authorization: 'ADR-030', allowsLive: false } as const;
const reservation = { limit: 1, allowsRetry: false };
const imageAttempt = (outfitSha256: string, briefSha256: string) => ({ requestedModel: imageModel, route: routes.image, attempt: 1, outfitSha256, briefSha256 });
async function beforeImage(dir: string, runId: string) {
  const r = await chain(dir, runId, stages.slice(0, 6));
  const saved = await bytesAt(dir, outfitFile, 'EP03_RECOMMENDATION', 8_192);
  const { outfit, bytes, outfitSha256 } = await recommendation(parseCanonical(saved));
  const brief = outfitPrompt(outfit, mode), briefBytes = await bytesAt(dir, briefFile, 'EP03_BRIEF', 8192);
  if (!briefBytes.equals(Buffer.from(brief))) fail('EP03_BRIEF');
  if (!bytes.equals(saved)) fail('EP03_RECOMMENDATION');
  same(r.readiness!.data, { generatorSha256: await generatorSha() }, 'EP01_STAGE');
  same(r.approval!.data, approval, 'EP01_STAGE');
  same(r.reservation!.data, reservation, 'EP01_STAGE');
  same(r['vision-attempt']!.data, visionAttempt, 'EP01_STAGE');
  same(r['vision-result']!.data, { outfitSha256 }, 'EP03_RECOMMENDATION');
  same(r['image-attempt']!.data, imageAttempt(outfitSha256, sha256(briefBytes)), 'EP03_BRIEF');
  return { outfit, brief };
}
const imageResult = (png: Buffer) => {
  try {
    const dimensions = portraitDimensions(png);
    // Restrict persisted output to the approved synthetic 04B Face-only stub, not arbitrary binary.
    const outputSha256 = sha256(png);
    if (outputSha256 === 'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487') return { attempt: 1, status: 'STUB_PNG_VALIDATED', bytes: png.length, ...dimensions, outputSha256 };
  } catch { /* No output bytes or exception text. */ }
  return fail('EP03_OUTPUT');
};
function captureBytes(kind: Kind, bytes: Buffer, viewport: Binding['viewport']) {
  if (kind === 'screenshot') {
    if (bytes.length < 33 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.toString('ascii', 12, 16) !== 'IHDR' || bytes.readUInt32BE(16) !== viewport.width || bytes.readUInt32BE(20) !== viewport.height) fail('EP04_CAPTURE');
  } else if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || /\/Subtype\s*\/Image\b|\/EmbeddedFiles\b/.test(bytes.toString('latin1'))) fail('EP04_CAPTURE');
}

export async function runSynthetic(options: {
  fixture: Buffer; runId?: string;
  vision: () => Promise<unknown>; image: (brief: string) => Promise<Buffer>;
  capture?: (report: Report, output: Buffer, audit: (kind: Kind, bytes: Buffer, binding: Binding) => Promise<void>) => Promise<void>;
}) {
  requireOffline();
  if (sha256(options.fixture) !== faceDigest) fail('EP05_NOT_SYNTHETIC');
  const runId = options.runId ?? randomUUID();
  const dir = await locate(runId);
  try { await mkdir(dir, { mode: 0o700 }); } catch { return fail('EP01_RESERVED'); }
  let seq = 0;
  const record = async (stageId: Stage, data: object) => {
    if (stages[seq] !== stageId) fail('EP01_STAGE');
    const event = { ...common, runId, stageId, parentStageId: parent(stageId), seq, utc: new Date().toISOString(), data };
    await commit(dir, stageFile(stageId), canonical(event));
    seq++;
    return event.utc;
  };
  const expiresAt = new Date(Date.parse(await record('readiness', { generatorSha256: await generatorSha() })) + ttlMs).toISOString();
  await record('approval', approval);
  await record('reservation', reservation);
  await record('vision-attempt', visionAttempt);
  const input = await options.vision().catch(() => fail('EP03_VISION_STUB'));
  const { outfit, bytes, outfitSha256 } = await recommendation(Buffer.isBuffer(input) ? parseCanonical(input) : input);
  const brief = outfitPrompt(outfit, mode), briefBytes = Buffer.from(brief);
  await commit(dir, outfitFile, bytes);
  await record('vision-result', { outfitSha256 });
  await commit(dir, briefFile, briefBytes);
  await record('image-attempt', imageAttempt(outfitSha256, sha256(briefBytes)));
  const bound = await beforeImage(dir, runId);
  if (bound.brief !== brief) fail('EP03_BRIEF');
  const png = await options.image(bound.brief).catch(() => fail('EP03_IMAGE_STUB'));
  const output = imageResult(png);
  await commit(dir, pngFile, png);
  await record('image-result', output);
  const report = { runId, stageId: 'report' as const, outputSha256: output.outputSha256, utc: await record('report', { outfitSha256, outputSha256: output.outputSha256 }), outfit };
  if (!options.capture) return { runId, report, expiresAt, manifestSha256: null };
  await options.capture(structuredClone(report), Buffer.from(png), async (kind, capture, binding) => {
    const parsed = bindingSchema.safeParse(binding);
    if (stages[seq] !== kind || !parsed.success || parsed.data.runId !== runId || parsed.data.outputSha256 !== report.outputSha256 || capture.length > 8_000_000) return fail('EP04_CAPTURE');
    captureBytes(kind, capture, parsed.data.viewport);
    await commit(dir, captureFiles[kind], capture);
    await record(kind, { ...parsed.data, status: 'original', sha256: sha256(capture) });
  }).catch(() => fail('EP04_CAPTURE'));
  const pins = await packagePins(dir, runId);
  const manifest = canonical({ ...common, runId, pins });
  await commit(dir, manifestFile, manifest);
  return { runId, report, expiresAt, manifestSha256: sha256(manifest) };
}

export async function verifyTechnical(runId: string) {
  requireOffline();
  const dir = await locate(runId);
  await plainDir(dir);
  const { outfit } = await beforeImage(dir, runId);
  if (!(await lstat(join(dir, stageFile('image-result'))).catch(() => null))) fail('EP03_INCOMPLETE');
  const r = await chain(dir, runId, stages.slice(0, 8));
  const output = imageResult(await bytesAt(dir, pngFile, 'EP03_OUTPUT'));
  same(r['image-result']!.data, output, 'EP03_OUTPUT');
  same(r.report!.data, { outfitSha256: sha256(canonical(outfit)), outputSha256: output.outputSha256 }, 'EP03_OUTPUT');
  return { outputSha256: output.outputSha256 };
}
async function packagePins(dir: string, runId: string) {
  const tech = await verifyTechnical(runId);
  const r = await chain(dir, runId, stages);
  for (const kind of ['screenshot', 'pdf'] as const) {
    const parsed = bindingSchema.extend({ status: z.literal('original'), sha256: hex }).safeParse(r[kind]!.data);
    if (!parsed.success || parsed.data.runId !== runId || parsed.data.outputSha256 !== tech.outputSha256) return fail('EP04_CAPTURE');
    const capture = await bytesAt(dir, captureFiles[kind], 'EP04_CAPTURE');
    if (sha256(capture) !== parsed.data.sha256) fail('EP04_CAPTURE');
    captureBytes(kind, capture, parsed.data.viewport);
  }
  const allowed = [...stages.map(stageFile), outfitFile, briefFile, pngFile, ...Object.values(captureFiles)].sort();
  const present = (await readdir(dir)).filter(name => name !== manifestFile).sort();
  same(present, allowed, 'EP05_PACKAGE_CONTENTS');
  const pins: Record<string, string> = {};
  for (const name of allowed) pins[name] = sha256(await bytesAt(dir, name, 'EP05_PACKAGE_CONTENTS'));
  return pins;
}
export async function verifyPackage(runId: string, expectedManifestSha256: string) {
  requireOffline();
  const dir = await locate(runId);
  await plainDir(dir);
  const { readiness } = await chain(dir, runId, ['readiness']);
  if (Date.now() >= Date.parse(readiness!.utc) + ttlMs) fail('EP05_EXPIRED');
  const pins = await packagePins(dir, runId);
  const manifest = await bytesAt(dir, manifestFile, 'EP04_REFERENCE', 8192);
  const expected = canonical({ ...common, runId, pins });
  if (!manifest.equals(expected) || sha256(manifest) !== expectedManifestSha256) fail('EP04_REFERENCE');
  return { technical: 'PASS_OFFLINE_STUB', visual: 'NOT_REVIEWED', owner: 'NOT_REVIEWED' } as const;
}
export async function describeCaptureDerivative(runId: string, pin: string, kind: Kind, status: 'byte-identical-copy' | 'redacted' | 'converted', bytes: Buffer) {
  await verifyPackage(runId, pin);
  const sourceSha256 = sha256(await bytesAt(await locate(runId), captureFiles[kind], 'EP04_DERIVATIVE'));
  const digest = sha256(bytes);
  if ((status === 'byte-identical-copy') !== (digest === sourceSha256)) fail('EP04_DERIVATIVE');
  return { runId, kind, status, sourceSha256, sha256: digest, validAsOriginal: false } as const;
}
export async function purgeRun(runId: string, now = Date.now()) {
  requireOffline();
  const dir = await locate(runId);
  await plainDir(dir);
  const { readiness } = await chain(dir, runId, ['readiness']);
  if (!Number.isFinite(now) || now < Date.parse(readiness!.utc) + ttlMs) return false;
  await rm(dir, { recursive: true });
  if (await lstat(dir).catch((e: NodeJS.ErrnoException) => e.code === 'ENOENT' ? null : Promise.reject(e))) fail('EP05_PURGE');
  return true;
}

if (import.meta.main) {
  const [command, runId, pin] = process.argv.slice(2);
  try {
    requireOffline();
    if (command === '--verify' && runId && pin && process.argv.length === 5) console.log(JSON.stringify(await verifyPackage(runId, pin)));
    else if (command === '--purge-expired' && process.argv.length === 3) {
      await plainDir(root);
      for (const entry of await readdir(root, { withFileTypes: true })) if (entry.isDirectory() && uuid.safeParse(entry.name).success) {
        if (await purgeRun(entry.name)) console.log(JSON.stringify({ runId: entry.name, status: 'DELETED', utc: new Date().toISOString() }));
      }
    } else fail('EP05_USAGE');
  } catch (error) {
    console.error(error instanceof Error && /^EP\d\d_[A-Z_]+$/.test(error.message) ? error.message : 'EP05_OPERATION_FAILED');
    process.exitCode = 1;
  }
}
