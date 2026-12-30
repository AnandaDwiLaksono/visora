import { mkdir, writeFile } from 'node:fs/promises';
import { createImageFixtureAdapter, imageModel as model } from './image-provider.ts';
import { gateway, ProviderError } from './provider.ts';

// Fixed synthetic grid only. No user data, no automatic fallback or retry in Visora.
const base = new URL(gateway);
const key = process.env.AI_API_KEY?.trim();
const problems = [
  ...(!key || /[\r\n]/.test(key) ? ['AI_API_KEY'] : []),
  ...(process.env.AI_IMAGE_MODEL !== model ? ['AI_IMAGE_MODEL'] : []),
];
if (process.argv.length !== 3 || process.argv[2] !== '--live') problems.push('explicit --live');
if (problems.length || !key) {
  console.log(JSON.stringify({ status: 'BLOCKED', missingOrInvalid: problems, inferenceAttempts: 0 }));
  process.exitCode = 1;
} else {
  let inferenceAttempts = 0;
  const results: object[] = [];
  const directory = `artifacts/visora-mvp32/image-${Date.now()}`;
  let status = 'FAIL';
  try {
    const version = await fetch(new URL('/api/version', base), { redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!version.ok || (await version.json()).currentVersion !== '0.6.3') throw new ProviderError('configuration');
    await mkdir(directory, { recursive: true });
    const adapter = createImageFixtureAdapter({ base, model, key, transport: '9router-codex-v063' });
    for (const operation of ['generate', 'edit'] as const) {
      inferenceAttempts++;
      const started = Date.now();
      const result = await adapter(operation);
      await writeFile(`${directory}/${operation}.png`, result.png);
      results.push({ operation, requestedModel: model, reportedModel: result.reportedModel, elapsedMs: Date.now() - started, bytes: result.png.length, status: 'TRANSPORT_PASS_ONLY' });
    }
    status = 'PENDING_VISUAL_REVIEW';
  } catch (error) {
    results.push({ error: error instanceof ProviderError ? error.code : 'probe_failed', httpStatus: error instanceof ProviderError ? error.status : undefined });
    process.exitCode = 1;
  }
  const summary = { status, source: 'synthetic quadrant grid only', inferenceAttempts, results };
  if (inferenceAttempts > 0) await writeFile(`${directory}/results.json`, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ...summary, ...(inferenceAttempts > 0 && { evidence: directory }) }));
}
