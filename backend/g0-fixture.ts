import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
import { outfitRoot, portraitDimensions, qualifiedVision, sha256 } from './outfit-review.ts';

// The owner-approved 04B face-only/occasion pair. Read only; no provider call or benchmark execution.
const visionDigest = 'd6bfb01db01a022f8e6aa12d911073c29a7d8832e10a1549511a18915ca4219e';
const imageDigest = 'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487';
const visionPath = '/uat/g0/vision.json';
const imagePath = '/uat/g0/outfit.png';

export function g0Fixture(): Plugin {
  return {
    name: 'visora-g0-fixture', apply: 'serve',
    configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw new Error('G0 requires a loopback development server.');
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0];
        if (path !== visionPath && path !== imagePath) return next();
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        const vision = path === visionPath;
        const knownUrl = req.url === path || (!vision && /^\?run=[1-9]\d{0,9}$/.test(req.url?.slice(path.length) ?? ''));
        if (req.method !== 'GET' || !knownUrl || req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0) {
          res.writeHead(404).end(); return;
        }
        if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== `127.0.0.1:${req.socket.localPort}` || req.headers['sec-fetch-site'] === 'cross-site') {
          res.writeHead(403).end(); return;
        }
        try {
          const bytes = await readFile(`${outfitRoot}/${vision ? 'vision/results.json' : 'face-only/live/output.png'}`);
          if (sha256(bytes) !== (vision ? visionDigest : imageDigest)) throw new Error('fixture mismatch');
          if (vision) {
            const advice = qualifiedVision(JSON.parse(bytes.toString('utf8'))).find(run => run.id === 'occasion');
            if (!advice) throw new Error('missing fixture case');
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(advice.data));
          } else {
            portraitDimensions(bytes);
            res.writeHead(200, { 'Content-Type': 'image/png' }).end(bytes);
          }
        } catch { res.writeHead(503).end(); }
      });
    },
  };
}
