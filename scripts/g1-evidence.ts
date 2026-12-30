import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { assert } from 'node:console';

const dir = 'artifacts/visora-g1/offline';
const manifest = `${dir}/historical-sha256.json`;
const roots = ['artifacts/visora-g0', 'artifacts/visora-mvp33'];
const pinnedNotes = [
  'knowledge/10 - Decisions/ADR-022 - Frontend Design Freeze v1.0.md',
  'knowledge/10 - Decisions/ADR-024 - AI Integration Policy Revision.md',
  'knowledge/10 - Decisions/ADR-025 - Full Body Personal Outfit.md',
  'knowledge/10 - Decisions/ADR-026 - Benchmark 06 Dependency Gate.md',
  'knowledge/10 - Decisions/ADR-027 - 9Router Image Version Allowlist.md',
  'knowledge/10 - Decisions/ADR-028 - G0 Closure and G1 Planning Boundary.md',
];
async function files(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true });
  return (await Promise.all(entries.map(x => x.isDirectory() ? files(`${path}/${x.name}`) : [`${path}/${x.name}`]))).flat();
}
const mode = process.argv[2];
if (!['--baseline', '--verify'].includes(mode) || process.argv.length !== 3) throw Error('Expected --baseline or --verify');
const paths = [...(await Promise.all(roots.map(files))).flat(), ...pinnedNotes].sort();
const entries = await Promise.all(paths.map(async path => [path, createHash('sha256').update(await readFile(path)).digest('hex')]));
const actual = JSON.stringify(Object.fromEntries(entries), null, 2) + '\n';
if (mode === '--baseline') {
  await mkdir(dir, { recursive: true });
  await writeFile(manifest, actual, { flag: 'wx' });
} else {
  const expected = await readFile(manifest, 'utf8');
  if (expected !== actual) throw Error('Historical evidence changed');
}
assert(paths.length > 0);
console.log(JSON.stringify({ status: mode === '--baseline' ? 'BASELINE_SAVED' : 'UNCHANGED', files: paths.length, roots, manifest }));
