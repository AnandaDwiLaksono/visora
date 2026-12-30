import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTransfer, reportStatus } from '../src/session-status.ts';
import { personalVisionInput } from '../src/main-ai-contract.ts';

test('report distinguishes modes and never clears or overstates transfer history', () => {
  assert.equal(reportStatus('local', 'none').label, 'Analisis lokal');
  assert.equal(reportStatus('stub', 'none').label, 'AI stub · fixture lokal');
  assert.match(reportStatus('stub', 'confirmed').transfer, /Tidak ada transfer eksternal/);
  assert.match(reportStatus('synthetic-live', 'none').transfer, /belum dikirim/);
  assert.match(reportStatus('synthetic-live', 'attempted').transfer, /belum terkonfirmasi/);
  assert.match(reportStatus('synthetic-live', 'confirmed').transfer, /Fixture sintetis dikirim.*Foto.*tidak dikirim/);
  assert.match(reportStatus('personal-test', 'confirmed').transfer, /Tidak ada transfer eksternal/);
  assert.match(reportStatus('personal', 'attempted').transfer, /data personal.*belum terkonfirmasi/i);
  assert.match(reportStatus('personal', 'confirmed').transfer, /Foto wajah dan preferensi.*dikirim/);
  assert.equal(nextTransfer('confirmed', 'attempted'), 'confirmed');
  assert.equal(nextTransfer('attempted', 'none'), 'attempted');
});

test('personal wire contract rejects unknown data and requires adult self-photo attestation', () => {
  const input = { adultSelfPhoto: true, preferences: { goal: 'hair' }, png: 'aW1hZ2U=' };
  assert.ok(personalVisionInput.safeParse(input).success);
  assert.equal(personalVisionInput.safeParse({ ...input, adultSelfPhoto: false }).success, false);
  for (const extra of [{ age: '25-34' }, { weightKg: 60 }, { clothingSize: 'M' }, { landmarks: [] }, { name: 'Example' }]) {
    assert.equal(personalVisionInput.safeParse({ ...input, preferences: { ...input.preferences, ...extra } }).success, false);
  }
  assert.equal(personalVisionInput.safeParse({ ...input, bodyPhoto: input.png }).success, false);
});
