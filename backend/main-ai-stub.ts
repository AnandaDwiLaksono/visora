import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
import { faceDigest, outfitRoot, portraitDimensions, qualifiedVision, sha256 } from './outfit-review.ts';
import { mainAiBase, mainAiNotice, mainLiveBase, mainLiveNotice, mainPortraits, runIdSchema } from '../src/main-ai-contract.ts';
import type { MainPortrait } from '../src/main-ai-contract.ts';
import { mainPortraitFixture } from './main-ai-portraits.ts';
import { personalInput } from './main-ai-personal.ts';
import type { PersonalTestAdapter } from './main-ai-personal.ts';
import { mainPersonalBase, mainPersonalNotice } from '../src/main-ai-contract.ts';
import { canonicalJson } from '../src/canonical-json.ts';
import { outfitPrompt } from '../src/outfit.ts';
import { reportAdviceSchema } from '../src/style-advice.ts';
import type { ReportAdvice, StyleAdvice } from '../src/style-advice.ts';

const visionDigest = 'd6bfb01db01a022f8e6aa12d911073c29a7d8832e10a1549511a18915ca4219e';
const imageRecordDigest = '215bbb9033cace2a2b76518aba9b84aa9de966f3d7558458bf477a8c979545c2';
const imageDigest = 'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487';
const ttl = 5 * 60_000;
type Recommendation = { canonical: string; brief: string; outfitSha256: string; briefSha256: string };
type PortraitAction = { receipt?: string; output?: string; revoked?: true };
type Run = { expires: number; timer: ReturnType<typeof setTimeout>; session?: string; cancelled?: true; visionReceipt?: string; imageReceipt?: string; imageGranted?: true; imageRevoked?: true;
  busy?: AbortController; portraits?: Partial<Record<MainPortrait, PortraitAction>>; recommendation?: Recommendation & { advice: StyleAdvice; adviceSha256: string }; face?: Buffer };
export type MainLiveAdapter = {
  runId: string; expiresAt: number;
  vision: (signal: AbortSignal, sessionSha256: string) => Promise<ReportAdvice>;
  image: (slot: 'outfit' | MainPortrait, advice: StyleAdvice, signal: AbortSignal, parentSha?: string) => Promise<{ png: Buffer; width: number; height: number; outputSha256: string; prompt: string }>;
};

type OfflineFixtures = {
  vision: typeof offlineVision;
  portrait: (slot: MainPortrait) => ReturnType<MainLiveAdapter['image']>;
  outfit: typeof offlineOutfit;
};
const archivedFixtures: OfflineFixtures = { vision: offlineVision, portrait: mainPortraitFixture, outfit: offlineOutfit };

export function mainAiStub(live?: MainLiveAdapter, personal?: PersonalTestAdapter, fixtures: OfflineFixtures = archivedFixtures): Plugin {
  const base = live ? mainLiveBase : personal ? mainPersonalBase : mainAiBase;
  const notice = live ? mainLiveNotice : personal ? mainPersonalNotice : mainAiNotice;
  return {
    name: 'visora-main-offline-stub', apply: 'serve',
    configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw Error('Main AI stub requires a loopback development server.');
      const runs = new Map<string, Run>();
      const revoke = (run: Run) => {
        run.cancelled = true; run.busy?.abort();
        delete run.visionReceipt; delete run.imageReceipt; delete run.recommendation; delete run.portraits;
        run.face?.fill(0); delete run.face;
      };
      let claimed = false;
      server.httpServer?.once('close', () => { for (const run of runs.values()) { clearTimeout(run.timer); revoke(run); } runs.clear(); });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith(base + '/')) return next();
        const action = req.url.slice(base.length);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        const deny = (status: number) => { if (!res.destroyed && !res.writableEnded) res.writeHead(status).end(); };
        const send = (data: object) => res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
        const host = `127.0.0.1:${req.socket.localPort}`;
        const runId = runIdSchema.safeParse(req.headers['x-visora-run']);
        const session = live || personal ? runIdSchema.safeParse(req.headers['x-visora-session']).data : undefined;
        if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host || req.headers.origin !== `http://${host}` ||
            (req.headers['sec-fetch-site'] !== undefined && req.headers['sec-fetch-site'] !== 'same-origin') || req.headers['x-visora-notice'] !== notice || !runId.success ||
            ((live || personal) && !session) || (live && (runId.data !== live.runId || process.env.VISORA_MAIN_AI_LIVE !== 'true'))) return deny(403);
        const body = personal && action === '/vision' && req.method === 'POST';
        const length = Number(req.headers['content-length'] ?? 0);
        if (req.headers['transfer-encoding'] || (body ? req.headers['content-type'] !== 'application/json' || !Number.isSafeInteger(length) || length < 1 || length > 2_001_000 : length !== 0)) return deny(400);
        const now = Date.now(), id = runId.data;
        const run = runs.get(id);
        if (run && run.session !== session) return deny(403);
        const create = (data: Partial<Run>) => {
          const expires = live?.expiresAt ?? now + ttl;
          const entry: Run = { expires, session, timer: setTimeout(() => { revoke(entry); runs.delete(id); }, Math.max(0, expires - now)).unref(), ...data };
          runs.set(id, entry);
        };
        if (action === '/run' && req.method === 'DELETE') {
          if (run) revoke(run);
          else if (runs.size < 256) create({ cancelled: true });
          if (live) claimed = true;
          return deny(204);
        }
        const slotMatch = /^\/image\/([^/]+)(\/consent)?$/.exec(action);
        const slot = slotMatch && Object.hasOwn(mainPortraits, slotMatch[1]) ? slotMatch[1] as MainPortrait : undefined;
        if (req.method !== 'POST' && !(req.method === 'DELETE' && (action === '/image' || slot && !slotMatch?.[2]))) return deny(404);
        if (action === '/vision/consent') {
          if (run || (live && (claimed || now >= live.expiresAt))) return deny(403);
          if (runs.size >= 256) return deny(503);
          const receipt = randomUUID();
          if (live) claimed = true;
          create({ visionReceipt: receipt });
          return send({ receipt });
        }
        if (!slot && !['/vision', '/image/consent', '/image'].includes(action)) return deny(404);
        if (!run || run.cancelled || run.expires <= now) return deny(403);
        const stale = () => run.cancelled || run.expires <= Date.now() || res.destroyed;
        const start = () => {
          const job = run.busy = new AbortController();
          res.once('close', () => { if (!res.writableFinished) { if (personal) revoke(run); else job.abort(); } });
          return job.signal;
        };
        const fail = () => { if (live || personal) revoke(run); deny(503); };
        if (action === '/vision') {
          if (!run.visionReceipt || req.headers['x-visora-receipt'] !== run.visionReceipt) return deny(403);
          delete run.visionReceipt; // Consume before the first await; concurrent replay cannot dispatch.
          const signal = start();
          let input: ReturnType<typeof personalInput> | undefined;
          try {
            if (personal) {
              try {
                const bytes = await readBody(req, length, signal);
                try { input = personalInput(JSON.parse(bytes.toString('utf8'))); }
                finally { bytes.fill(0); }
              } catch { revoke(run); return deny(400); }
              signal.throwIfAborted();
              if (stale()) return deny(403);
            }
            const advice = live ? await live.vision(signal, sha256(Buffer.from(session!))) : personal ? await personal.vision(input!, signal) : await fixtures.vision();
            if (!advice) throw Error('fixture');
            if (stale()) return deny(403);
            const canonical = canonicalJson(advice.outfit), brief = outfitPrompt(advice.outfit, 'face-only');
            const outfitSha256 = sha256(Buffer.from(canonical)), briefSha256 = sha256(Buffer.from(brief));
            const adviceSha256 = sha256(Buffer.from(canonicalJson(advice)));
            run.recommendation = Object.freeze({ canonical, brief, outfitSha256, briefSha256, adviceSha256, advice });
            if (input) { run.face = input.face; input = undefined; }
            return send({ runId: id, stageId: 'vision-result', parentStageId: 'vision-attempt', outfitSha256, briefSha256, adviceSha256, advice });
          } catch { fail(); }
          finally { input?.face.fill(0); delete run.busy; }
          return;
        }
        const recommendation = run.recommendation;
        if (slot) {
          if (!recommendation || req.headers['x-visora-advice-sha256'] !== recommendation.adviceSha256 ||
              req.headers['x-visora-choice'] !== mainPortraits[slot].choice) return deny(403);
          const slots = run.portraits ??= {};
          if (req.method === 'DELETE') {
            slots[slot] = { revoked: true };
            if (slot === 'future10') slots.future20 = { revoked: true };
            if (live || personal) revoke(run);
            return deny(204);
          }
          const parentSha = req.headers['x-visora-parent-sha256'];
          const hasParent = () => slot !== 'future20' ? parentSha === undefined : Boolean(parentSha && slots.future10?.output === parentSha);
          if (run.busy || !hasParent() || (!live && !personal && slot === 'hair' && !recommendation.advice.hair.some(h => h.id === mainPortraits.hair.choice))) return deny(403);
          const previous = slots[slot];
          if (slotMatch?.[2]) {
            if (previous) return deny(403);
            const receipt = randomUUID();
            slots[slot] = { receipt };
            return send({ receipt });
          }
          if (!previous?.receipt || req.headers['x-visora-receipt'] !== previous.receipt) return deny(403);
          delete previous.receipt;
          const signal = start();
          try {
            const { png, width, height, outputSha256, prompt } = live ? await live.image(slot, recommendation.advice, signal, typeof parentSha === 'string' ? parentSha : undefined) : personal ? await personal.image(slot, recommendation.advice, run.face!, signal) : await fixtures.portrait(slot);
            if (stale() || slots[slot] !== previous || !hasParent()) return deny(403);
            previous.output = outputSha256;
            return res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length,
              'X-Visora-Run': id, 'X-Visora-Slot': slot, 'X-Visora-Choice': mainPortraits[slot].choice,
              'X-Visora-Parent': slot === 'future20' ? 'image-future10-result' : 'vision-result',
              'X-Visora-Attempt': `image-${slot}-attempt`, 'X-Visora-Stage': `image-${slot}-result`,
              'X-Visora-Advice-Sha256': recommendation.adviceSha256, 'X-Visora-Brief-Sha256': sha256(Buffer.from(prompt)),
              ...(typeof parentSha === 'string' && { 'X-Visora-Parent-Sha256': parentSha }),
              'X-Visora-Output-Sha256': outputSha256, 'X-Visora-Width': width, 'X-Visora-Height': height,
            }).end(png);
          } catch { fail(); }
          finally { delete run.busy; }
          return;
        }
        if (!recommendation || req.headers['x-visora-outfit-sha256'] !== recommendation.outfitSha256 ||
            req.headers['x-visora-brief-sha256'] !== recommendation.briefSha256) return deny(403);
        if (req.method === 'DELETE') { run.imageRevoked = run.imageGranted = true; delete run.imageReceipt; if (live || personal) revoke(run); return deny(204); }
        if (run.busy) return deny(403);
        if (action === '/image/consent') {
          if (run.imageGranted) return deny(403);
          run.imageGranted = true;
          return send({ receipt: run.imageReceipt = randomUUID() });
        }
        if (!run.imageReceipt || req.headers['x-visora-receipt'] !== run.imageReceipt) return deny(403);
        delete run.imageReceipt;
        const signal = start();
        try {
          const { png, width, height, outputSha256 } = live ? await live.image('outfit', recommendation.advice, signal) : personal ? await personal.image('outfit', recommendation.advice, run.face!, signal) : await fixtures.outfit(recommendation);
          if (stale() || run.imageRevoked) return deny(403);
          return res.writeHead(200, {
            'Content-Type': 'image/png', 'Content-Length': png.length,
            'X-Visora-Run': id, 'X-Visora-Parent': 'vision-result', 'X-Visora-Attempt': 'image-attempt', 'X-Visora-Stage': 'image-result',
            'X-Visora-Outfit-Sha256': recommendation.outfitSha256, 'X-Visora-Brief-Sha256': recommendation.briefSha256,
            'X-Visora-Output-Sha256': outputSha256, 'X-Visora-Width': width, 'X-Visora-Height': height,
          }).end(png);
        } catch { fail(); }
        finally { delete run.busy; }
      });
    },
  };
}

export async function readBody(req: import('node:http').IncomingMessage, size: number, signal: AbortSignal) {
  const bytes = Buffer.alloc(size);
  let offset = 0;
  try {
    for await (const chunk of req) {
      signal.throwIfAborted();
      if (offset + chunk.length > size) throw Error('body');
      offset += chunk.copy(bytes, offset);
    }
    if (offset !== size) throw Error('body');
    return bytes;
  } catch (error) { bytes.fill(0); throw error; }
}

async function offlineVision() {
  const bytes = await readFile(`${outfitRoot}/vision/results.json`);
  if (sha256(bytes) !== visionDigest) throw Error('fixture');
  const advice = qualifiedVision(JSON.parse(bytes.toString('utf8'))).find(item => item.id === 'occasion')?.data;
  return reportAdviceSchema.parse({ ...advice, guidance: {
    grooming: 'Coba rutinitas singkat sebelum acara: rapikan rambut, lalu periksa hasilnya di cahaya alami.',
    color: 'Bandingkan navy dan abu batu di cahaya yang sama. Ini eksplorasi preferensi, bukan penentuan undertone.',
    plan: ['Bawa satu foto referensi ke penata rambut.', 'Bandingkan navy dan abu batu.', 'Coba outfit smart-casual dari pakaian yang sudah ada.'],
  } });
}

async function offlineOutfit(recommendation: Recommendation) {
  const dir = `${outfitRoot}/face-only/live`, bytes = await readFile(`${dir}/results.json`);
  if (sha256(bytes) !== imageRecordDigest) throw Error('fixture');
  const record = JSON.parse(bytes.toString('utf8'));
  if (record.inputSha256 !== faceDigest || record.mode !== 'face-only' || record.bodySha256 !== null ||
      record.prompt !== recommendation.brief || canonicalJson(record.outfit) !== recommendation.canonical || record.outputSha256 !== imageDigest) throw Error('lineage');
  const png = await readFile(`${dir}/output.png`), { width, height } = portraitDimensions(png);
  if (png.length > 4_000_000 || sha256(png) !== imageDigest || width !== record.width || height !== record.height) throw Error('fixture');
  return { png, width, height, outputSha256: imageDigest };
}
