import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { liveFixtureConfig, runFixture } from './fixture.ts';
import { ProviderError } from './provider.ts';
import type { AIConfig } from './provider.ts';

export function createStatusServer(config?: AIConfig) {
  const localFixtures = process.env.NODE_ENV !== 'production';
  let running = false;
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.url === '/api/status' && req.method === 'GET') return res.end(JSON.stringify({ visionAnalysis: 'blocked', photoTransfer: false }));
    if (req.url === '/api/analysis') { res.setHeader('Connection','close'); return res.writeHead(503).end(JSON.stringify({ error: 'vision_unverified' })); }
    if (localFixtures && req.url === '/api/analysis/fixture' && req.method === 'POST') {
      const reject = (status: number, error: string) => res.writeHead(status, { Connection: 'close' }).end(JSON.stringify({ error }));
      if (req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0 || req.headers.origin) return reject(400, 'fixture_body_or_origin');
      if (!config) return reject(503, 'fixture_disabled');
      if (req.headers['x-visora-fixture'] !== 'synthetic') return reject(403, 'fixture_intent_required');
      if (running) return reject(429, 'fixture_busy');
      running = true;
      const cancel = new AbortController();
      res.once('close', () => cancel.abort());
      try { const report = await runFixture(config, cancel.signal); if (!cancel.signal.aborted) res.end(JSON.stringify(report)); }
      catch (error) {
        if (!cancel.signal.aborted) reject(error instanceof ProviderError && error.code === 'timeout' ? 504 : 502, error instanceof ProviderError ? error.code : 'invalid_response');
      } finally { running = false; }
      return;
    }
    return res.writeHead(404).end(JSON.stringify({ error: 'not_found' }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const config = liveFixtureConfig();
    const port = Number(process.env.VISORA_BACKEND_PORT || '3001');
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new ProviderError('configuration');
    createStatusServer(config).listen(port, '127.0.0.1', () => console.log(`Visora status: http://127.0.0.1:${port}/api/status; synthetic fixture ${config ? 'enabled' : 'disabled'}`));
  } catch { console.error('Visora backend configuration rejected.'); process.exitCode = 1; }
}
