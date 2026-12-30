import { readFile } from 'node:fs/promises';
import { benchmarkRoot, faceDigest, faceFixture, sha256 } from './outfit-review.ts';
import type { MainPortrait } from '../src/main-ai-contract.ts';

// Reviewed files are read-only. +20 shares the original input, not the +10 PNG.
const pins = {
  hair: ['benchmark-01/retry-01', null, 'b5263f25597661f8418f133cfc82cf30a69c42c6512e792bd5bb6d2e2eddcbad', 'c9f4c43522d0511e5a3031b386db08d8e0253dd6d55ffd276abc504ae5e4297e', 'df4d9e5bd3d8d7991421f93c89a6c3548037f40fdd45a4bd947c22fb6fa2564b'],
  glasses: ['benchmark-03/live', '03', '546d2c1d71a293d5d62436b8abb01304aa1c3f88b48a683002cd099ba5fd716f', 'c79a2788b0d7b0ac39882b32842bdcf0cbe1c299e0b3f90a87e8b83cd994d6f2', '8c6319a5992217250e703fb7595ece49f9203b748d2c161377d69d4df8dec2ac'],
  future10: ['benchmark-05/live', '05', 'eabb9b318fd40ae776a04dc55934442b083d1efc694bd8dcef93eef372fe146d', '942490daf76ffa34f0916f6826fada6e03bc5cadce3e64c7c2535ccb13b11c9b', '5c3dd90916f070c27e5af6325ef6f34682361391eb6c0082873cbfb345c916f1'],
  future20: ['benchmark-06/live', '06', '7faa7dcb6df87ec023a0a5c219ac6e1f04742be13cb26ef526432d03732de806', 'b70b12b0d8c9d2ad61ba98de26c119921ca24c8eab29c52944a0483fe515739e', 'eeefc643ad38644dca4b119a398b273f21c0f1620a57b8de142e96397c369f8c'],
} as const;

export async function mainPortraitFixture(slot: MainPortrait) {
  const [path, stage, resultSha, reviewSha, outputSha256] = pins[slot];
  const directory = `${benchmarkRoot}/${path}`;
  const [input, result, review, png] = await Promise.all([faceFixture, `${directory}/results.json`, `${directory}/review.json`, `${directory}/output.png`].map(path => readFile(path)));
  if (sha256(input) !== faceDigest || sha256(result) !== resultSha || sha256(review) !== reviewSha || sha256(png) !== outputSha256) throw Error('fixture');
  const record = JSON.parse(result.toString('utf8')), owner = JSON.parse(review.toString('utf8'));
  if (record.input !== faceFixture || record.inputSha256 !== faceDigest || owner.inputSha256 !== faceDigest ||
      record.output !== `${directory}/output.png` || record.inferenceAttempts !== 1 || record.requestedModel !== 'cx/gpt-image-2' ||
      (record.stage ?? null) !== stage || (owner.retryOutputSha256 ?? owner.outputSha256) !== outputSha256 ||
      (owner.resultSha256 && owner.resultSha256 !== resultSha) ||
      owner.verdict !== (slot === 'glasses' ? 'PASS' : 'PASS_WITH_LIMITATIONS')) throw Error('lineage');
  if (png.length < 33 || png.length > 4_000_000 || png.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
      png.readUInt32BE(16) !== 1254 || png.readUInt32BE(20) !== 1254) throw Error('fixture dimensions');
  return { png, outputSha256, prompt: record.prompt as string, width: 1254, height: 1254 };
}
