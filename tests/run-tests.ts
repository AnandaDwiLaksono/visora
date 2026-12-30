import { spawnSync } from 'node:child_process';
import { globSync, readFileSync, realpathSync } from 'node:fs';

const historical = process.argv[2] === 'historical';
const files = globSync('tests/**/*.test.ts').sort().filter(path =>
  readFileSync(path, 'utf8').startsWith('// @historical:') === historical);
const ep = files.find(path => path.replaceAll('\\', '/') === 'tests/ep-provenance.test.ts');
const ordinary = files.filter(path => path !== ep);
const batches = ordinary.length ? [['--test', ...ordinary]] : [];
if (ep) batches.push(['--permission', '--allow-fs-read=.', `--allow-fs-read=${realpathSync('node_modules')}`, '--allow-fs-write=artifacts/visora-g2-provenance', '--test-isolation=none', '--test', ep]);
if (!batches.length) throw Error('No test files matched');
for (const args of batches) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}
