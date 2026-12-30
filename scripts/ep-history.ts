import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const root = 'artifacts/visora-g1';
const legacy = '0db86c20-6d14-4335-87b4-8ea562117963';
const marker = `${root}/live-reservation`;
const decision = 'knowledge/10 - Decisions/ADR-029 - G1 Administrative Closure with Evidence Exception.md';
const notes = ['G1 Live Verification', 'G1 Evidence Recovery and Exception Proposal', 'G1 Offline Verification', 'G0 Local Integration Verification'].map(name => `knowledge/08 - Testing/${name}.md`);
const verdict = 'AC-G1-03 NOT VERIFIED';
const ignored = /^\.env(?:\.|$)|\.(?:key|pem|pfx)$/i;
async function files(path: string): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const filename = `${path}/${entry.name}`;
    if (ignored.test(entry.name) || entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) result.push(...await files(filename));
    else if (entry.isFile()) result.push(filename);
  }
  return result;
}

assert((await lstat(marker)).isDirectory());
assert.deepEqual(await readdir(marker), []);
assert.deepEqual((await readdir(`${root}/${legacy}`)).sort(), ['image-attempt.json', 'image-result.json', 'output.png', 'reservation.json', 'vision-attempt.json', 'vision-result.json']);
for (const path of [decision, ...notes.slice(0, 2)]) {
  const note = await readFile(path, 'utf8');
  assert(/AC-G1-03[^\r\n]*NOT VERIFIED|NOT VERIFIED[^\r\n]*AC-G1-03/.test(note), 'Historical AC-G1-03 verdict missing');
}
const paths = [...await files(root), decision, ...notes].sort();
const tree = createHash('sha256');
for (const path of paths) {
  tree.update(path + '\0');
  tree.update(createHash('sha256').update(await readFile(path)).digest());
}
const treeSha256 = tree.digest('hex');
const expected = process.argv[2];
if (expected !== undefined) assert.equal(treeSha256, expected, 'Historical G1 files changed');
console.log(JSON.stringify({ status: expected ? 'UNCHANGED' : 'BASELINE_READ_ONLY', files: paths.length, treeSha256, marker: 'PRESENT_EMPTY', verdict }));
