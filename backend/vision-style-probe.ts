import { mkdir, writeFile } from 'node:fs/promises';
import { aiConfig, gateway, ProviderError, visionConfigProblems, visionModel } from './provider.ts';
import { runStyleFixture, styleBatchChecks, styleFixtures } from './vision-style.ts';
import type { StyleOutput } from './vision-style.ts';

// Deliberately no file/photo argument, no retries, no user data, no fallback.
const live = process.argv.length === 3 && process.argv[2] === '--live';
if (process.argv.length > 2 && !live) throw new Error('Only --live is supported.');
const directory = `artifacts/visora-mvp31/vision-${Date.now()}`;
await mkdir(directory, { recursive: true });
const cases = styleFixtures.map(({ id, expected, preferences, tfjsFixture }) => ({ id, expected, preferences, tfjsFixture }));
for (const fixture of styleFixtures) await writeFile(`${directory}/${fixture.id}.png`, Buffer.from(fixture.image().split(',')[1], 'base64'));
const problems = visionConfigProblems();
const evidence = {
  source: 'synthetic avatars; simulated TF.js context',
  gateway,
  model: visionModel,
  date: new Date().toISOString(),
  live,
  problems,
  cases,
  results: [] as unknown[],
  batchChecks: undefined as ReturnType<typeof styleBatchChecks> | undefined,
  status: 'BLOCKED',
  qualityReview: 'PENDING: human rubric, not inferred from JSON validation',
  inferenceAttempts: 0,
};
try {
  if (live && problems.length === 0) {
    const config = aiConfig();
    const outputs: { output: StyleOutput }[] = [];
    for (const fixture of styleFixtures) {
      evidence.inferenceAttempts++;
      try {
        const result = await runStyleFixture(config, fixture);
        outputs.push(result);
        evidence.results.push({ ...result, structured: 'PASS', automaticChecks: Object.values(result.checks).every(Boolean) ? 'PASS' : 'FAIL' });
      } catch (error) {
        evidence.results.push({ id: fixture.id, status: 'FAIL', error: error instanceof ProviderError ? error.code : 'probe_failed', httpStatus: error instanceof ProviderError ? error.status : undefined });
        break; // Stop the batch on auth/quota/transport/schema failure; no retries.
      }
    }
    if (outputs.length === cases.length) evidence.batchChecks = styleBatchChecks(outputs);
    evidence.status = outputs.length === cases.length &&
      evidence.results.every(value => (value as { automaticChecks?: string }).automaticChecks === 'PASS') &&
      Object.values(evidence.batchChecks ?? {}).every(Boolean)
      ? 'PASS_AUTOMATIC_ONLY'
      : 'FAIL';
  } else if (live) process.exitCode = 1;
  else evidence.status = 'PREPARED_NO_INFERENCE';
  if (evidence.status === 'FAIL') process.exitCode = 1;
} finally {
  await writeFile(`${directory}/results.json`, JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify({
    status: evidence.status,
    missingOrInvalid: problems,
    inferenceAttempts: evidence.inferenceAttempts,
    ...(evidence.batchChecks ? { batchChecks: evidence.batchChecks } : {}),
    evidence: `${directory}/results.json`,
  }));
}
