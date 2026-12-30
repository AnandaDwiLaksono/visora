import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { aiConfig, ProviderError, visionConfigProblems, visionModel } from '../backend/provider.ts';
import { controlledCases, requestStyleAdvice } from '../backend/vision-hybrid.ts';

const root = 'artifacts/visora-mvp33/vision-photorealistic';
const fixtures = {
  wider: '0c94ac52e235abc26938cde306ef91ac1be95e16afdc3f22eaed84d031c9ac19',
  control: 'b07c455c92cb31875228c11b368469f4b350958a2673b383692b2c6ab4f32986',
  narrower: 'dfaabbcd17834b35fb5a94fa79f903fcca7e581a87131339e8c42cee06b41114',
} as const;
const base = controlledCases[0];
const cases = (['wider', 'narrower', 'control'] as const).flatMap(fixture => {
  const styles = fixture === 'control' ? ['side-part'] as const : ['side-part', 'short-comma'] as const;
  return styles.map(hairStyle => ({ id: `${fixture}-${hairStyle}`, fixture, preferences: { ...base.preferences, hairStyle } }));
});
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--live')) throw new ProviderError('configuration');
const images = new Map(await Promise.all(Object.entries(fixtures).map(async ([id, digest]) => {
  const png = await readFile(`${root}/${id}.png`);
  if (createHash('sha256').update(png).digest('hex') !== digest) throw new ProviderError('fixture_digest_mismatch');
  return [id, `data:image/png;base64,${png.toString('base64')}`] as const;
})));
const meta = { model: visionModel, fixtures, cases, tfjs: base.tfjs };
const problems = args.length ? visionConfigProblems() : [];
if (!args.length || problems.length) {
  console.log(JSON.stringify({ status: problems.length ? 'BLOCKED' : 'PREPARED_NO_INFERENCE', problems, attempts: 0, ...meta }));
  if (problems.length) process.exitCode = 1;
} else {
  const config = aiConfig();
  const dir = await mkdtemp(`${root}/run-`);
  const evidence = `${dir}/results.json`;
  const runs: ({ id: string } & Awaited<ReturnType<typeof requestStyleAdvice>>)[] = [];
  let failed: { id: string; error: string; httpStatus?: number } | undefined;
  let attempts = 0;
  const save = async (status: string) => writeFile(evidence, JSON.stringify({ status, ...meta, attempts, runs, failed }, null, 2));
  await save('RESERVED');
  // ponytail: fixed five-case study. Add a broader fixture set only for a separately approved generalization benchmark.
  for (const item of cases) {
    attempts++;
    try {
      runs.push({ id: item.id, ...await requestStyleAdvice(config, { image: () => images.get(item.fixture)!, tfjs: base.tfjs, preferences: item.preferences }) });
    } catch (error) {
      failed = { id: item.id, error: error instanceof ProviderError ? error.code : 'unavailable', httpStatus: error instanceof ProviderError ? error.status : undefined };
      break;
    }
    await save('RUNNING');
  }
  const status = failed ? 'FAILED' : 'PENDING_QUALITATIVE_REVIEW';
  await save(status);
  console.log(JSON.stringify({ status, evidence, attempts, failed }));
  if (failed) process.exitCode = 1;
}
