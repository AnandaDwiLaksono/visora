import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { test } from 'node:test';
import { visoraConfig } from '../vite.config.ts';

test('readiness CLI reports missing Node network permission before any request', () => {
  const result = spawnSync(process.execPath, ['--permission', '--allow-fs-read=.', `--allow-fs-read=${realpathSync('node_modules')}`, 'backend/main-ai-live.ts', 'readiness'],
    { encoding: 'utf8', env: { SystemRoot: process.env.SystemRoot }, timeout: 10_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.deepEqual(JSON.parse(result.stderr), { status: 'BLOCKED_NO_INFERENCE', error: 'node_network_permission_required' });
});

test('Vite cannot expose dotenv or process variables in the default client', () => {
  for (const config of [{ command: 'serve', mode: 'development' }, { command: 'build', mode: 'production' }] as const) {
    const client = visoraConfig()(config);
    assert.equal(client.envDir, false);
    assert.deepEqual(client.envPrefix, []);
    assert.ok(client.server.fs.deny.includes('.env'));
  }
});
