import { defineConfig } from 'vite';
import type { ConfigEnv, Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { readFile } from 'node:fs/promises';
import { bodyDigest, bodyFixture, sha256 } from './backend/outfit-review.ts';
import { g0Fixture } from './backend/g0-fixture.ts';
import { g1Conflict, g1Enabled, g1Plugin } from './backend/g1-live.ts';
import type { G1Options } from './backend/g1-live.ts';
import { mainAiStub } from './backend/main-ai-stub.ts';
import { styleSession } from './backend/style-session.ts';
import { studioV3, studioV3Live } from './backend/studio-v3.ts';
import { createMainLiveAdapter } from './backend/main-ai-live.ts';
import type { MainLiveOptions } from './backend/main-ai-live.ts';
import { createPersonalTestAdapter } from './backend/main-ai-personal.ts';

const securityHeaders = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' ws://127.0.0.1:5173; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
};

function syntheticLab(): Plugin {
  return {
    name: 'visora-synthetic-lab', apply: 'serve',
    configureServer(server) {
      const port = Number(process.env.VISORA_UAT_BACKEND_PORT ?? '3002');
      if (server.config.server.host !== '127.0.0.1' || !Number.isInteger(port) || port < 1024 || port > 65535) {
        throw new Error('Synthetic lab requires a loopback development server and a valid backend port.');
      }
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/api/analysis/fixture') return next();
        for (const [key, value] of Object.entries(securityHeaders)) res.setHeader(key, value);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const deny = (status: number, error: string) => res.writeHead(status, { Connection: 'close' }).end(JSON.stringify({ error }));
        if (req.method !== 'POST' || req.url !== '/api/analysis/fixture') return deny(404, 'not_found');
        const host = `127.0.0.1:${req.socket.localPort}`;
        if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host || req.headers.origin !== `http://${host}` ||
            req.headers['x-visora-fixture'] !== 'synthetic') return deny(403, 'fixture_intent_required');
        if (req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0) return deny(400, 'fixture_body');
        const cancel = new AbortController();
        res.once('close', () => cancel.abort());
        try {
          const response = await fetch(`http://127.0.0.1:${port}/api/analysis/fixture`, {
            method: 'POST', headers: { 'x-visora-fixture': 'synthetic' }, redirect: 'error',
            signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(62_000)]),
          });
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            if (!cancel.signal.aborted) deny([429, 503, 504].includes(response.status) ? response.status : 502, 'fixture_unavailable');
            return;
          }
          const report = await response.text();
          if (!cancel.signal.aborted) res.end(report);
        } catch { if (!cancel.signal.aborted) deny(502, 'fixture_unavailable'); }
      });
    },
  };
}
export const visoraConfig = (options?: G1Options, liveOptions?: MainLiveOptions, personalTestTransport?: typeof fetch, styleTest?: typeof fetch, studioTest?: typeof fetch, studioEnv: Record<string, string | undefined> = process.env, studioRequest: typeof fetch = fetch) => ({ command, mode, isPreview }: ConfigEnv) => {
  const lab = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && process.env.VISORA_SYNTHETIC_LAB === 'true';
  const hybrid = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && process.env.VISORA_HYBRID_EXPERIMENT === 'true';
  const g0 = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && process.env.VISORA_G0_LAB === 'true';
  const g1 = command === 'serve' && !isPreview && g1Enabled(process.env);
  const mainAi = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && process.env.VISORA_MAIN_AI_STUB === 'true';
  const live = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && process.env.VISORA_MAIN_AI_LIVE === 'true';
  const personal = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && personalTestTransport;
  if (personal && (live || mainAi || lab || hybrid || g0 || g1)) throw Error('Run Personal AI offline tests without other flags.');
  const styleMode = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && !!styleTest;
  if (styleMode && (personal || live || mainAi || lab || hybrid || g0 || g1 || styleTest === fetch)) throw Error('Isolate style testing with a mock transport.');
  const studio = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && !!studioTest;
  if (studio && (styleMode || personal || live || mainAi || lab || hybrid || g0 || g1 || studioTest === fetch)) throw Error('Use an isolated Studio test transport.');
  const studioAiMode = command === 'serve' && !isPreview && process.env.NODE_ENV !== 'production' && mode === 'ai';
  if (studioAiMode && (studio || styleMode || personal || live || mainAi || lab || hybrid || g0 || g1)) throw Error('Run Studio AI without test or lab flags.');
  // PP-02/05 remain blocked and PP-03/04 are not verified. No config flag alone grants provider readiness.
  const studioAi = studioAiMode && studioRequest !== globalThis.fetch;
  const restricted = Boolean(g1 || mainAi || live || personal || styleMode || studio || studioAi);
  if (live && (mainAi || lab || hybrid || g0 || g1)) throw new Error('Run main synthetic live without other flags.');
  const liveId = live && process.env.VISORA_MAIN_LIVE_RUN_ID;
  if (mainAi && (lab || hybrid || g0 || g1)) throw new Error('Run the main AI stub without lab flags.');
  if (g1 && g1Conflict(process.env)) throw new Error('Run G1 without other lab flags.');
  if (g0 && (lab || hybrid)) throw new Error('Run G0 without other lab flags.');
  return {
    envDir: false as const, envPrefix: [],
    // Keep bundled fonts on the same origin, as required by the preview CSP.
    build: { assetsInlineLimit: 0 },
    define: { 'import.meta.env.VISORA_STUDIO_TEST': JSON.stringify(studio), 'import.meta.env.VISORA_STUDIO_LIVE': JSON.stringify(studioAi), 'import.meta.env.VISORA_STYLE_MODE': JSON.stringify(styleMode ? 'offline' : false), 'import.meta.env.VISORA_MAIN_AI_STUB': JSON.stringify(mainAi || live || Boolean(personal)), 'import.meta.env.VISORA_MAIN_PERSONAL_TEST': JSON.stringify(Boolean(personal)), 'import.meta.env.VISORA_MAIN_LIVE_ID': JSON.stringify(liveId || ''), 'import.meta.env.VISORA_SYNTHETIC_LAB': JSON.stringify(lab), 'import.meta.env.VISORA_HYBRID_EXPERIMENT': JSON.stringify(hybrid), 'import.meta.env.VISORA_G0_LAB': JSON.stringify(g0), 'import.meta.env.VISORA_G1_LAB': JSON.stringify(g1) },
    plugins: [tailwindcss(), ...(studio ? [studioV3(studioTest!)] : []), ...(studioAi ? [studioV3Live(studioEnv, studioRequest)] : []), ...(mainAi ? [mainAiStub()] : []), ...(personal ? [mainAiStub(undefined, createPersonalTestAdapter(personal))] : []), ...(live ? [{ name: 'visora-main-synthetic-live', apply: 'serve', async configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw Error('Live synthetic UAT requires loopback.');
      try { const plugin = mainAiStub(await createMainLiveAdapter(liveOptions)); if (typeof plugin.configureServer === 'function') await plugin.configureServer.call(this, server); }
      catch { throw Error('Main synthetic live blocked: verify approval, readiness, and environment.'); }
    } } satisfies Plugin] : []), ...(styleMode ? [styleSession(styleTest!)] : []), ...(g1 ? [g1Plugin(options)] : []), ...(g0 ? [g0Fixture()] : []), ...(lab ? [syntheticLab()] : []), ...(hybrid ? [{ name: 'visora-hybrid-loopback', configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw new Error('Hybrid lab requires a loopback development server.');
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== '/uat/outfit-fixture.png' || req.method !== 'GET') return next();
        try {
          const png = await readFile(bodyFixture);
          if (sha256(png) !== bodyDigest) throw new Error('fixture mismatch');
          res.writeHead(200, { ...securityHeaders, 'Content-Type': 'image/png' }).end(png);
        } catch { res.writeHead(404).end(); }
      });
    } } satisfies Plugin] : [])],
    server: { ...(restricted && { cors: false as const }), watch: { ignored: ['**/artifacts/**', '**/knowledge/**'] }, headers: { ...securityHeaders, 'Content-Security-Policy': securityHeaders['Content-Security-Policy'].replace("style-src 'self'", "style-src 'self' 'unsafe-inline'").replace("img-src 'self'", restricted ? "img-src 'self' blob:" : "img-src 'self'") }, fs: { deny: ['.env','.env.*','*.{crt,pem}','**/.git/**','**/experiments/**','**/knowledge/**','**/backend/**','**/Visora-Brand-Kit/**', '**/artifacts/**', ...(restricted ? ['**/tests/**','**/scripts/**','**/vite.config.ts'] : [])] } },
    preview: { headers: securityHeaders },
  };
};
export default defineConfig(visoraConfig());
