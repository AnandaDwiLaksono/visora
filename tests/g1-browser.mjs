import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import { visoraConfig } from '../vite.config.ts';
import { readinessG1, recordG1Approval } from '../backend/g1-live.ts';
import { localOutfit } from '../src/outfit.ts';

const dir = 'artifacts/visora-g1/offline';
const canary = 'g1-browser-server-only-negative-canary';
const png = await readFile('artifacts/visora-mvp33/benchmark-04B/face-only/live/output.png'); // Stub response only, never an inference input or live fallback.
const outfit = { ...localOutfit({ context: 'formal', fit: 'slim', palette: 'cool' }), title: 'Blazer formal · Fixture offline' };
const advice = { photo: { contour: 'unclear', visibleHair: 'Rambut tampak pendek.' }, interpretation: 'Pilih lapisan yang cocok untuk suasana formal.', hair: ['side-part', 'crop', 'comma-hair'].map(id => ({ id, title: id, reason: 'Mudah dirawat.', barber: 'Rapikan sisi.', maintenance: 'low', styling: 'Sisir ringan.' })), glasses: { title: 'Frame tipis', details: 'Coba sebelum memilih.' }, outfit };
const vision = '/v1/chat/completions', image = '/v1/images/generations';
const runPath = '/uat/g1';
const pageTitle = 'G1 · Integrasi AI sintetis';
const baseOptions = { server: { host: '127.0.0.1', port: 0, strictPort: true } };
const net = globalThis.fetch;
const report = [];
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', args: ['--disable-background-networking'] });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const deadline = async (check, label) => { for (let i = 0; i < 200; i++) { if (await check()) return; await delay(25); } throw Error(label); };
const originOf = server => `http://127.0.0.1:${server.httpServer.address().port}`;
const start = async (g1Options = null) => {
  const cfg = g1Options ? visoraConfig(g1Options)({ command: 'serve', mode: 'development', isPreview: false }) : {};
  const server = await createServer({ ...cfg, ...(g1Options && { configFile: false }), server: { ...cfg.server, ...baseOptions.server, hmr: false } });
  await server.listen();
  return server;
};
async function guarded(origin, { mobile = false, allowedActions = false } = {}) {
  const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const traffic = [], leaks = [], errors = [], inspections = [];
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    const action = /^\/uat\/g1\/(vision|image|run)$/.test(url.pathname);
    if (url.origin !== origin || req.postData() || (req.method() !== 'GET' && !(action && allowedActions)) || url.pathname.startsWith('/api/')) {
      leaks.push(`${req.method()} ${url.origin}${url.pathname}`); return route.abort();
    }
    if (action) traffic.push(`${req.method()} ${url.pathname}`);
    assert(!JSON.stringify(req.headers()).includes(canary));
    return route.continue();
  });
  await context.addInitScript(() => {
    window.printCalls = 0; window.print = () => window.printCalls++;
    window.revoked = [];
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = url => { window.revoked.push(url); revoke(url); };
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource.*(403|409|502|504)/.test(message.text())) errors.push(message.text()); });
  page.on('response', response => {
    if (!response.ok() || !['document', 'script', 'xhr', 'fetch'].includes(response.request().resourceType())) return;
    inspections.push(response.body().then(body => {
      assert.equal(body.includes(canary), false);
      assert.equal(body.includes('data:image/png;base64,' + (awaitedFace || 'none')), false);
    }).catch(error => { if (error.name === 'AssertionError') errors.push(error.message); }));
  });
  return { context, page, traffic, leaks, errors, inspections };
}
const awaitedFace = (await readFile('artifacts/visora-mvp33/benchmark-01/input.png')).toString('base64');
const getTitle = page => page.getByRole('heading', { name: pageTitle });
const checkNoG1 = async server => {
  const origin = originOf(server);
  const { context, page, leaks } = await guarded(origin);
  try {
    await page.goto(origin + runPath);
    await page.locator('main').waitFor();
    assert.equal(await getTitle(page).count(), 0);
    for (const route of ['vision', 'image', 'run']) {
      const response = await net(`${origin}${runPath}/${route}`, { method: route === 'run' ? 'DELETE' : 'POST', headers: { Origin: origin, 'X-Visora-G1-Intent': 'synthetic-outfit' } });
      assert.equal(response.ok, false);
    }
    assert.deepEqual(leaks, []);
  } finally { await context.close(); }
};

const env = { VISORA_G1_LAB: 'true', VISORA_G1_SESSION_ID: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', AI_API_KEY: canary, AI_APPROVED_MODELS: 'cx/gpt-6.2-sol' };
// Offline harness only: replace gateway fetch before any app action, do not read real credentials or env files.
for (const name of ['VISORA_G0_LAB', 'VISORA_SYNTHETIC_LAB', 'VISORA_HYBRID_EXPERIMENT', 'VISORA_G1_LAB', 'VISORA_G1_APPROVED_RUN_ID', 'AI_API_KEY', 'NODE_ENV']) delete process.env[name];
let stub;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.origin === 'http://localhost:20128') { assert.ok(stub, 'Gateway called without offline stub'); return stub(url, init); }
  if (url.hostname === '127.0.0.1') return net(input, init);
  assert.fail(`Unexpected network: ${url.origin}`);
};
try {
  const off = await start();
  try { await checkNoG1(off); report.push('dev default off'); } finally { await off.close(); }
  process.env.VISORA_G1_LAB = 'true';
  process.env.VISORA_G0_LAB = 'true';
  await assert.rejects(createServer(baseOptions), /Run G1 without other lab flags/);
  delete process.env.VISORA_G0_LAB;
  await assert.rejects(createServer({ server: { host: '0.0.0.0', hmr: false } }), /isolated loopback/);
  report.push('conflicting lab flags and non-loopback blocked');
  const unarmed = await start();
  try {
    const origin = originOf(unarmed);
    const reply = await net(`${origin}${runPath}/vision`, { method: 'POST', headers: { Origin: origin, 'X-Visora-G1-Intent': 'synthetic-outfit' } });
    assert.equal(reply.status, 403);
    assert.deepEqual(await reply.json(), { error: 'blocked' });
    report.push('default Vite config serves G1 on loopback, unarmed dispatch blocked');
  } finally { await unarmed.close(); }
  const released = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  try { await checkNoG1(released); report.push('preview off with flag'); } finally { await new Promise(resolve => released.httpServer.close(resolve)); }
  for (const file of await readdir('dist/assets')) {
    assert.doesNotMatch(file, /G1Lab|g1-live/i);
    if (/\.(js|css)$/.test(file)) assert.doesNotMatch(await readFile(`dist/assets/${file}`, 'utf8'), /Integrasi AI sintetis|\/uat\/g1\/vision|g1-browser-server-only-negative-canary|offline-release-secret-canary/);
  }
  report.push('production chunks and canaries absent');
  for (const mode of ['desktop', 'mobile', 'vision-error', 'vision-timeout', 'image-error', 'image-timeout', 'decode-error', 'reset-vision', 'reset-image', 'pagehide'] ) {
    const root = await mkdtemp(`${dir}/browser-case-`);
    const posts = [];
    let unblockVision, unblockImage;
    const visionHold = new Promise(resolve => { unblockVision = resolve; });
    const imageHold = new Promise(resolve => { unblockImage = resolve; });
    let server, view;
    stub = async (url, init) => {
      const path = url.pathname;
      if (init?.method === 'POST') {
        const { headers, body, signal } = init;
        assert.equal(new Headers(headers).get('authorization'), `Bearer ${canary}`);
        assert([vision, image].includes(path));
        const payload = JSON.parse(body);
        assert.equal(path === vision ? payload.messages[1].content[1].image_url.url : payload.image, `data:image/png;base64,${awaitedFace}`);
        posts.push(path);
        if (mode === (path === vision ? 'vision-timeout' : 'image-timeout')) return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
        if (path === vision) {
          if (['desktop', 'mobile', 'reset-vision', 'pagehide'].includes(mode)) await visionHold;
          if (mode === 'vision-error') return new Response('upstream private', { status: 401 });
          return Response.json({ model: 'cx/gpt-6.2-sol', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(advice) } }] });
        }
        if (['desktop', 'mobile', 'reset-image'].includes(mode)) await imageHold;
        if (mode === 'image-error') return new Response('upstream private', { status: 503 });
        return Response.json({ created: 100, data: [{ b64_json: png.toString('base64') }] });
      }
      assert.equal(new Headers(init?.headers).has('authorization'), false);
      if (path === '/api/version') return Response.json({ currentVersion: '0.6.5' });
      if (path === '/v1/models') return Response.json({ data: [{ id: 'cx/gpt-6.2-sol' }] });
      if (path === '/v1/models/image') return Response.json({ data: [{ id: 'cx/gpt-image-2' }] });
      if (path === '/v1/models/info') return url.searchParams.get('id') === 'cx/gpt-6.2-sol' ? Response.json({ id: 'cx/gpt-6.2-sol', kind: 'llm', endpoint: vision }) : Response.json({ id: 'cx/gpt-image-2', kind: 'image', endpoint: image, capabilities: ['text2img', 'edit', 'multiImage'] });
      assert(init?.method === 'OPTIONS' && [vision, image].includes(path));
      return new Response(null, { status: 204, headers: { Allow: 'POST' } });
    };
    try {
      const receipt = await readinessG1({ env, root });
      await recordG1Approval(receipt.runId, receipt.receiptSha256, { env, root });
      const options = { env: { ...env, VISORA_G1_APPROVED_RUN_ID: receipt.runId }, root, stageTimeouts: { vision: 500, image: 500 } };
      if (mode === 'desktop' || mode === 'mobile' || mode.startsWith('reset') || mode === 'pagehide') options.stageTimeouts = { vision: 30_000, image: 30_000 };
      process.env.AI_API_KEY = canary;
      process.env.VITE_G1_NEGATIVE_CANARY = canary; // G1 dev disables the entire Vite-exposed env prefix.
      server = await start(options);
      const origin = originOf(server);
      view = await guarded(origin, { mobile: mode === 'mobile', allowedActions: true });
      const { page, context, traffic, leaks, errors, inspections } = view;
      if (mode === 'decode-error') await context.addInitScript(() => { window.createImageBitmap = async () => { throw new DOMException('Browser decoder rejected PNG'); }; });
      await page.goto(origin + runPath);
      await getTitle(page).waitFor();
      const trigger = page.getByRole('button', { name: 'Jalankan fixture sintetis' });
      const reset = page.getByRole('button', { name: 'Reset sesi' });
      const card = page.locator('.full-outfit');
      const visual = page.getByRole('img', { name: 'Visual outfit dari kepala hingga kedua sepatu' });
      const result = page.getByRole('heading', { name: 'Laporan gaya sintetis' });
      assert.equal(await page.locator('input[type=file]').count(), 0);
      if (mode === 'desktop') { await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); assert.equal(await trigger.evaluate(el => document.activeElement === el), true); await page.keyboard.press('Enter'); }
      else if (mode === 'mobile') await trigger.tap();
      else await trigger.click();
      if (['desktop', 'mobile', 'reset-vision', 'pagehide'].includes(mode)) {
        await page.getByText('Menyiapkan rekomendasi Vision…', { exact: true }).waitFor();
        await deadline(() => posts.length === 1, 'Vision stub was not reached');
        if (mode === 'mobile') await page.screenshot({ path: `${dir}/g1-vision-loading-390.png` });
        if (mode === 'reset-vision') await reset.click();
        if (mode === 'pagehide') await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
        unblockVision();
      }
      if (!['vision-error', 'vision-timeout', 'reset-vision', 'pagehide'].includes(mode)) {
        await result.waitFor();
        assert.equal(await result.evaluate(el => document.activeElement === el), true);
        if (['desktop', 'mobile', 'reset-image'].includes(mode)) {
          await card.getByText('Menyiapkan visual outfit…', { exact: true }).waitFor();
          await deadline(() => posts.length === 2, 'Image stub was not reached');
          if (mode === 'mobile') await page.screenshot({ path: `${dir}/g1-image-loading-390.png` });
          if (mode === 'reset-image') await reset.click();
          unblockImage();
        }
      }
      if (mode === 'desktop' || mode === 'mobile') {
        await visual.waitFor();
        assert.equal(await card.count(), 1);
        assert.equal(await page.locator('main img').count(), 1);
        assert.equal(await visual.evaluate(el => el.complete && el.naturalWidth === 1024 && el.naturalHeight === 1536), true);
        assert.equal(await card.getByText('Foto wajah saja', { exact: true }).count(), 1);
        const widths = mode === 'desktop' ? [1440, 1024, 768, 320] : [390];
        for (const width of widths) {
          await page.setViewportSize({ width, height: mode === 'mobile' ? 844 : 900 });
          assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), [width, width]);
          const bounds = await card.boundingBox(); assert(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
          await page.screenshot({ path: `${dir}/g1-report-${width}.png`, fullPage: true });
        }
        if (mode === 'desktop') {
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.getByRole('button', { name: 'Simpan PDF' }).click();
          assert.equal(await page.evaluate(() => window.printCalls), 1);
          const file = `${dir}/g1-report-text-only.pdf`;
          const pdf = await page.pdf({ path: file, format: 'A4', printBackground: true });
          assert.equal(/\/Subtype\s*\/Image\b/.test(pdf.toString('latin1')), false, 'G1 PDF must not embed an image');
          const text = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
          assert.match(text, /Laporan gaya sintetis/); assert.match(text, /Blazer formal/); assert.doesNotMatch(text, new RegExp(canary));
        }
        if (mode === 'mobile') await reset.tap(); else await reset.click();
        assert.equal(await trigger.evaluate(el => document.activeElement === el), true);
        assert.equal(await visual.count(), 0);
        assert.equal(await page.evaluate(() => window.revoked.length), 1);
      } else if (mode === 'vision-error' || mode === 'vision-timeout') {
        await card.getByText(/Fallback lokal/).waitFor();
        await card.getByRole('heading', { name: 'Slate blue + Chalk' }).waitFor();
        assert.equal(await visual.count(), 0);
      } else if (['image-error', 'image-timeout', 'decode-error'].includes(mode)) {
        await card.getByText(/Visual AI gagal ditampilkan/).waitFor();
        await card.getByRole('heading', { name: outfit.title }).waitFor();
        assert.equal(await visual.count(), 0);
      } else {
        await page.getByText(/Reset tidak membuka/).waitFor();
        if (mode !== 'pagehide') assert.equal(await trigger.evaluate(el => document.activeElement === el), true);
        await deadline(async () => (await readdir(`${root}/${receipt.runId}`)).includes(mode === 'reset-image' ? 'image-result.json' : 'vision-result.json'), 'Cancelled request evidence missing');
        assert.equal(await result.count(), 0);
        assert.equal(await visual.count(), 0);
      }
      if (mode.endsWith('timeout')) await page.getByRole('alert').getByText(/masih memproses/).waitFor();
      assert.equal(await trigger.getAttribute('aria-disabled'), 'true');
      await trigger.dispatchEvent('click');
      assert.deepEqual(posts, ['desktop', 'mobile', 'image-error', 'image-timeout', 'reset-image', 'decode-error'].includes(mode) ? [vision, image] : [vision]);
      assert.equal(traffic.filter(x => x === 'POST /uat/g1/vision').length, 1);
      assert.equal(traffic.filter(x => x === 'POST /uat/g1/image').length, posts.includes(image) ? 1 : 0);
      assert.deepEqual(await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length]), [0, 0, '', 0, 0]);
      for (const path of ['/backend/g1-live.ts', '/artifacts/visora-mvp33/benchmark-01/input.png', '/tests/g1-browser.mjs', '/.env.example', '/.env']) {
        const blocked = await net(origin + path);
        // Missing .env may resolve to SPA HTML; it must never return an env/source/fixture file.
        if (path === '/.env' && blocked.ok) assert.match(blocked.headers.get('content-type') ?? '', /^text\/html/);
        else assert.equal(blocked.ok, false, path);
      }
      const foreign = await net(`${origin}${runPath}/vision`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5555', 'Access-Control-Request-Method': 'POST' } });
      assert.equal(foreign.headers.get('access-control-allow-origin'), null);
      await Promise.all(inspections);
      assert.deepEqual(leaks, []); assert.deepEqual(errors, []);
      report.push({ browser: mode, stubPosts: posts.length, escapedBrowserRequests: leaks.length });
    } finally {
      unblockVision(); unblockImage(); await view?.context.close(); await server?.close(); await rm(root, { recursive: true, force: true });
      delete process.env.AI_API_KEY; delete process.env.VITE_G1_NEGATIVE_CANARY; stub = undefined;
    }
  }
  delete process.env.VISORA_G1_LAB;
  process.env.VISORA_G0_LAB = 'true';
  const g0 = await start();
  try {
    const origin = originOf(g0);
    const { page, context, leaks, errors } = await guarded(origin);
    try {
      await page.goto(origin + '/uat/g0');
      await page.getByRole('heading', { name: 'G0 · Simulasi gaya sintetis' }).waitFor();
      await page.getByRole('button', { name: 'Jalankan fixture sintetis' }).click();
      await page.getByRole('img', { name: 'Visual outfit dari kepala hingga kedua sepatu' }).waitFor();
      await page.getByRole('button', { name: 'Reset sesi' }).click();
      assert.equal(await page.locator('main img').count(), 0);
      assert.deepEqual(leaks, []); assert.deepEqual(errors, []);
    } finally { await context.close(); }
    await checkNoG1(g0); report.push('G0 stub open/start/image/reset; G1 absent');
  } finally { await g0.close(); }
  delete process.env.VISORA_G0_LAB;
  const studio = await start();
  try {
    const origin = originOf(studio);
    const { context, page, leaks, errors } = await guarded(origin, { mobile: true });
    try {
      await page.goto(origin + '/upload');
      await page.locator('#photo-permission').check();
      const fixture = await page.evaluate(async b64 => {
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 640;
        canvas.getContext('2d').drawImage(img, 130, 25, 220, 220, 0, 0, 640, 640); img.close();
        return canvas.toDataURL('image/png').split(',')[1];
      }, (await readFile('experiments/ai-feasibility/fixtures/astronaut.png')).toString('base64'));
      await page.locator('#photo').setInputFiles({ name: 'offline-public-domain.png', mimeType: 'image/png', buffer: Buffer.from(fixture, 'base64') });
      await page.getByRole('img', { name: 'Pratinjau foto terpilih' }).waitFor();
      await page.getByRole('button', { name: 'Analisis tanpa kuis' }).click();
      await page.getByRole('link', { name: 'Buka laporan' }).click({ timeout: 40_000 });
      await page.getByRole('heading', { name: 'Laporan gaya Anda' }).waitFor();
      await page.locator('#outfit').getByRole('heading', { name: 'Navy + Stone' }).waitFor();
      await page.locator('#outfit').getByText(/Fallback lokal/).waitFor();
      assert.equal(await page.locator('#outfit img').count(), 0);
      const file = `${dir}/studio-regression-report.pdf`;
      const pdf = await page.pdf({ path: file, format: 'A4', printBackground: true });
      assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype\s*\/Image\b/);
      assert.match(execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' }), /Navy \+ Stone/);
      assert.deepEqual(leaks, []); assert.deepEqual(errors, []);
      report.push('personal studio with public-domain fixture: local on-device report, Outfit and text-only PDF, zero browser egress');
    } finally { await context.close(); }
  } finally { await studio.close(); }
  await writeFile(`${dir}/browser-result.json`, JSON.stringify({ status: 'PASS_OFFLINE_STUB', realGatewayCalls: 0, report }, null, 2) + '\n');
  await new Promise(resolve => process.stdout.write(JSON.stringify({ status: 'PASS_OFFLINE_STUB', realGatewayCalls: 0, report }) + '\n', resolve));
} finally { globalThis.fetch = net; await browser.close(); }
// Vite detached watchers in this multi-server Windows harness can survive close().
process.exit(0);
