import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { release } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { visoraConfig } from '../vite.config.ts';
import { mainVisionSchema } from '../src/main-ai-contract.ts';
import { canonicalJson } from '../src/canonical-json.ts';
import { outfitPrompt } from '../src/outfit.ts';

const base = '/_visora/offline';
const evidence = await mkdir('artifacts/visora-local-mvp', { recursive: true }).then(() => `artifacts/visora-local-mvp/${randomUUID()}`);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const inputBytes = await readFile('artifacts/visora-mvp33/benchmark-01/input.png');
const sourcePaths = ['backend/main-ai-stub.ts', 'backend/main-ai-portraits.ts', 'src/App.tsx', 'src/MainAiStub.tsx', 'src/main-ai-contract.ts', 'src/session-status.ts', 'src/canonical-json.ts', 'src/Report.tsx', 'src/report.ts', 'src/report-ui.tsx', 'src/OutfitCard.tsx', 'src/baseline.css', 'vite.config.ts', 'tests/main-ai-browser.mjs'];
const sourcePins = Object.fromEntries(await Promise.all(sourcePaths.map(async path => [path, sha(await readFile(path))])));
assert.equal(createHash('sha256').update(inputBytes).digest('hex'), '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4');
process.env.VISORA_MAIN_AI_STUB = 'true';
process.env.VITE_MAIN_NEGATIVE_CANARY = `private-canary-${randomUUID()}`;
const dev = { command: 'serve', mode: 'development', isPreview: false };
const cfg = visoraConfig()(dev);
delete process.env.VISORA_MAIN_AI_STUB;
const realFetch = globalThis.fetch;
globalThis.fetch = () => { throw Error('Server attempted outbound fetch'); };
const server = await createServer({ ...cfg, configFile: false, optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'zod'] }, server: { ...cfg.server, host: '127.0.0.1', port: 0, hmr: false } });
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', ignoreDefaultArgs: ['--disable-back-forward-cache'], args: ['--disable-background-networking', '--disable-component-update'] });
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const calls = [], traffic = [], unexpected = [], errors = [], models = new Set();
  let blockedDevSockets = 0;
  const slots = [['hair', 'hair', 'Rambut'], ['glasses', 'glasses', 'Kacamata'], ['future10', 'future', 'Future Look +10'], ['future20', 'future', 'Future Look +20']];
  const imageRoutes = ['/image', ...slots.map(([slot]) => `/image/${slot}`)];
  const allowed = { POST: ['/vision/consent', '/vision', ...imageRoutes.flatMap(path => [path, `${path}/consent`])], DELETE: ['/run', ...imageRoutes] };
  let inject;
  await context.routeWebSocket('**/*', ws => {
    if (/^ws:\/\/127\.0\.0\.1:\d+\//.test(ws.url())) blockedDevSockets++;
    else unexpected.push('Non-loopback WebSocket');
    ws.close();
  });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    const stub = url.pathname.startsWith(base), action = url.pathname.slice(base.length);
    if (url.origin !== origin || req.postDataBuffer() || JSON.stringify(req.headers()).includes(process.env.VITE_MAIN_NEGATIVE_CANARY) ||
        (stub ? url.search || !allowed[req.method()]?.includes(action) : req.method() !== 'GET' || /^\/(api|v1)\//.test(url.pathname))) {
      unexpected.push(`${req.method()} ${url.origin}${url.pathname}`); return route.abort();
    }
    if (url.pathname.startsWith('/generated/models/')) models.add(url.pathname);
    if (stub) {
      calls.push(`${req.method()} ${action}`);
      traffic.push({ action, method: req.method(), runId: req.headers()['x-visora-run'], utc: new Date().toISOString() });
      if (inject?.action === action) return inject.respond(route);
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    window.printCalls = 0; window.print = () => window.printCalls++;
    const revoke = URL.revokeObjectURL.bind(URL);
    window.revoked = [];
    URL.revokeObjectURL = url => { window.revoked.push(url); revoke(url); };
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const vision = async () => { await click('Simulasikan Vision'); await click('Izinkan Vision stub'); };
  const image = async () => { await click('Simulasikan visual Outfit'); await click('Izinkan Image stub'); };
  const localOutfit = page.locator('#outfit').getByRole('heading', { name: 'Navy + Stone' });
  const readyVision = page.getByText('Rekomendasi Vision stub tervalidasi.');
  const imageLabel = page.getByText('Ilustrasi sintetis. Bukan hasil personal.');
  const open = async () => {
    await page.getByRole('link', { name: 'Buka laporan' }).click({ timeout: 40_000 }).catch(async error => {
      throw Error((await page.locator('main [role=status]').allTextContents()).join(' ') + ': ' + errors.join(' '), { cause: error });
    });
    await page.getByRole('heading', { name: 'Laporan gaya Anda' }).waitFor();
    assert.equal(await page.locator('.report-top .tag').textContent(), 'AI stub · fixture lokal');
    assert.match(await page.locator('.side-bottom').textContent(), /Tidak ada transfer eksternal/);
  };
  await page.goto(`${origin}/upload`);
  const crop = Buffer.from(await page.evaluate(async png => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 640;
    canvas.getContext('2d').drawImage(image, 65, 32, 310, 310, 0, 0, 640, 640); image.close();
    return canvas.toDataURL('image/png').split(',')[1];
  }, inputBytes.toString('base64')), 'base64');
  const select = async tab => {
    await tab.locator('#photo-permission').check();
    await tab.locator('#photo').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: crop });
  };
  const analyze = async () => {
    await select(page);
    await click('Analisis tanpa kuis'); await open(); await localOutfit.waitFor();
  };
  await analyze();
  const trigger = page.getByRole('button', { name: 'Simulasikan Vision' });
  await trigger.waitFor({ timeout: 3000 });
  assert.deepEqual(calls, []);
  await trigger.focus(); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Izin simulasi Vision' });
  await dialog.waitFor(); await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' });
  assert.equal(await trigger.evaluate(el => el === document.activeElement), true); assert.deepEqual(calls, []);
  const visionResponse = page.waitForResponse(res => res.url().endsWith(`${base}/vision`) && res.ok());
  await vision(); await readyVision.waitFor();
  const validated = mainVisionSchema.parse(await (await visionResponse).json());
  assert.deepEqual(calls, ['POST /vision/consent', 'POST /vision']);
  const imageTrigger = button('Simulasikan visual Outfit');
  const imageDialog = page.getByRole('dialog', { name: 'Izin simulasi Image' });
  await imageTrigger.focus(); await page.keyboard.press('Enter'); await imageDialog.waitFor();
  assert.equal(await button('Tetap tanpa visual').evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await button('Izinkan Image stub').evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Escape');
  await imageDialog.waitFor({ state: 'hidden' });
  assert.equal(await imageTrigger.evaluate(el => el === document.activeElement), true);
  assert.deepEqual(calls, ['POST /vision/consent', 'POST /vision']);
  await mkdir(evidence);
  const captures = {};
  const record = async (name, bytes) => { await writeFile(join(evidence, name), bytes, { flag: 'wx' }); captures[name] = sha(bytes); };
  const canonical = canonicalJson(validated.advice.outfit), brief = outfitPrompt(validated.advice.outfit, 'face-only');
  assert.equal(sha(canonical), validated.outfitSha256); assert.equal(sha(brief), validated.briefSha256);
  await record('recommendation.json', canonical); await record('brief.txt', brief);
  assert.equal(sha(crop), '03a5f853bcc9d1493daedf13342cf0d41222d5cf7006d2534d29492dafdc9052');
  await record('review-input.png', crop);
  const imageAttempt = { runId: validated.runId, stageId: 'image-attempt', parentStageId: 'vision-result', attempt: 1, mode: 'face-only', outfitSha256: validated.outfitSha256, briefSha256: validated.briefSha256 };
  inject = { action: '/image', respond: async route => {
    const h = route.request().headers();
    assert.deepEqual([h['x-visora-run'], h['x-visora-outfit-sha256'], h['x-visora-brief-sha256']], [imageAttempt.runId, imageAttempt.outfitSha256, imageAttempt.briefSha256]);
    await record('image-attempt.json', canonicalJson({ ...imageAttempt, utc: new Date().toISOString() }));
    await route.continue();
  } };
  await image(); await imageLabel.waitFor();
  inject = undefined;
  assert.deepEqual(calls, ['POST /vision/consent', 'POST /vision', 'POST /image/consent', 'POST /image']);
  const panel = page.locator('[data-main-ai="outfit"]');
  const binding = await panel.evaluate(el => ({ ...el.dataset }));
  assert.equal(binding.outputSha256, 'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487');
  assert.deepEqual([...new Set(traffic.map(item => item.runId))], [binding.runId]);
  assert.equal(await button('Simulasikan visual Future Look +20').getAttribute('aria-disabled', { timeout: 3000 }), 'true');
  for (const [section, title] of [['grooming', 'Panduan grooming'], ['profile', 'Panduan eksplorasi warna'], ['plan', 'Contoh rencana gaya']]) {
    assert.equal(await page.locator(`#${section}`).getByRole('heading', { name: title }).isVisible(), true);
  }
  const portraitPins = {
    hair: 'df4d9e5bd3d8d7991421f93c89a6c3548037f40fdd45a4bd947c22fb6fa2564b',
    glasses: '8c6319a5992217250e703fb7595ece49f9203b748d2c161377d69d4df8dec2ac',
    future10: '5c3dd90916f070c27e5af6325ef6f34682361391eb6c0082873cbfb345c916f1',
    future20: 'eeefc643ad38644dca4b119a398b273f21c0f1620a57b8de142e96397c369f8c',
  };
  for (const [slot, section, label] of slots) {
    const trigger = page.locator(`#${section}`).getByRole('button', { name: `Simulasikan visual ${label}`, exact: true });
    const before = calls.length;
    await trigger.tap({ timeout: 3000 });
    await page.keyboard.press('Escape');
    assert.deepEqual(calls.slice(before), []);
    await trigger.tap();
    const output = page.waitForResponse(r => r.url() === `${origin}${base}/image/${slot}` && r.ok());
    await click('Izinkan Image stub');
    const visual = page.locator(`#${section} [data-visual="${slot}"] img`);
    await visual.waitFor();
    await visual.evaluate(el => el.decode());
    assert.equal(await visual.evaluate(el => el.complete && el.naturalWidth === 1254), true);
    assert.deepEqual(calls.slice(before), [`POST /image/${slot}/consent`, `POST /image/${slot}`]);
    const outputSha256 = await page.locator(`[data-visual="${slot}"]`).getAttribute('data-output-sha256');
    assert.equal(outputSha256, portraitPins[slot]);
    assert.equal(sha(await (await output).body()), outputSha256);
  }
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), [width, width]);
    assert.ok(await panel.getByRole('button').evaluateAll(nodes => nodes.every(el => el.getBoundingClientRect().height >= 44)));
    await page.evaluate(() => scrollTo(0, 0));
    const png = await page.screenshot({ path: join(evidence, `report-${width}.png`), fullPage: true });
    captures[`report-${width}.png`] = sha(png);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await click('Simpan PDF'); assert.equal(await page.evaluate(() => window.printCalls), 1);
  const pdfPath = join(evidence, 'report.pdf');
  const pdf = await page.pdf({ path: pdfPath, format: 'A4', preferCSSPageSize: true });
  const text = execFileSync('pdftotext', ['-enc', 'UTF-8', pdfPath, '-'], { encoding: 'utf8' });
  assert.match(text, /Sumber: Vision stub/); assert.match(text, /Smart-casual formal/); assert.match(text, /Navy \+ Stone/); assert.ok(!text.includes(binding.runId));
  assert.doesNotMatch(text, /Simpan PDF|Izinkan (Vision|Image)|Bersihkan simulasi|Simulasikan|landmark|private-canary/i);
  assert.equal((pdf.toString('latin1').match(/\/Subtype\s*\/Image\b/g) ?? []).length, 0);
  captures['report.pdf'] = sha(pdf);
  const successfulTraffic = [...traffic];
  const futures = page.locator('#future [data-visual] img');
  const futureUrls = await futures.evaluateAll(els => els.map(el => el.src));
  assert.equal(futureUrls.length, 2);
  await click('Hapus visual Future Look +10');
  assert.equal(await futures.count(), 0);
  assert.equal(await page.evaluate(urls => urls.every(src => window.revoked.includes(src)), futureUrls), true);
  assert.equal(await button('Simulasikan visual Future Look +20').getAttribute('aria-disabled'), 'true');
  const sidebar = page.locator('.side-links');
  await sidebar.getByRole('link', { name: 'Outfit' }).click();
  await sidebar.locator('[href="#outfit"][aria-current="location"]').waitFor();
  await page.locator('#future').evaluate(el => el.scrollIntoView({behavior:'instant'}));
  await sidebar.locator('[href="#future"][aria-current="location"]').waitFor();
  await page.locator('#outfit').evaluate(el => el.scrollIntoView({behavior:'instant'}));
  await sidebar.locator('[href="#outfit"][aria-current="location"]').waitFor();
  await sidebar.getByRole('link', { name: 'Kacamata' }).click();
  await sidebar.locator('[href="#glasses"][aria-current="location"]').waitFor();
  await page.goBack(); await sidebar.locator('[href="#outfit"][aria-current="location"]').waitFor();
  const blob = await panel.getByRole('img', { name: 'Visual outfit dari kepala hingga kedua sepatu' }).getAttribute('src');
  await click('Bersihkan simulasi'); await localOutfit.waitFor(); assert.equal(await panel.getAttribute('data-output-sha256'), null);
  assert.equal(await page.evaluate(src => window.revoked.includes(src), blob), true);
  assert.equal(await imageLabel.count(), 0);

  const rejected = [];
  for (const code of [401, 403, 429, 503]) {
    inject = { action: '/vision', respond: route => route.fulfill({ status: code, body: '' }) };
    const before = calls.length;
    await vision(); await page.getByText('Vision stub gagal. Rekomendasi lokal tetap tersedia.').waitFor();

    assert.equal(calls.slice(before).filter(s => s === 'POST /vision').length, 1); await localOutfit.waitFor();
    await click('Bersihkan simulasi'); rejected.push(code);
  }
  inject = { action: '/vision', respond: route => route.abort('internetdisconnected') };
  await vision(); await page.getByText('Vision stub gagal. Rekomendasi lokal tetap tersedia.').waitFor(); await click('Bersihkan simulasi');
  let releaseResponse;
  const pause = action => { const held = new Promise(resolve => { releaseResponse = resolve; }); inject = { action, respond: async route => { await held; await route.fulfill({ status: 503, body: '' }).catch(() => {}); } }; };
  pause('/vision'); await vision(); await page.getByText('Waktu Vision stub habis. Rekomendasi lokal tetap tersedia.').waitFor({ timeout: 8000 });
  releaseResponse(); await click('Bersihkan simulasi');
  pause('/vision/consent');
  const beforeCancel = calls.filter(s => s === 'POST /vision').length;
  await vision(); await click('Batalkan Vision'); releaseResponse();
  await page.getByText('Simulasi Vision dibatalkan.', { exact: false }).waitFor();
  assert.equal(calls.filter(s => s === 'POST /vision').length, beforeCancel);
  await click('Bersihkan simulasi');
  inject = undefined; await vision(); await readyVision.waitFor();
  inject = { action: '/image', respond: async route => {
    const response = await route.fetch({ maxRedirects: 0 });
    await route.fulfill({ response, headers: { ...response.headers(), 'x-visora-parent': 'foreign-result' } });
  } };
  await image(); await page.getByText('Image stub gagal. Rekomendasi tetap tersedia.', { exact: true }).waitFor();
  assert.equal(await imageLabel.count(), 0); await readyVision.waitFor(); await localOutfit.waitFor();
  await click('Bersihkan simulasi');
  inject = undefined; await vision(); await readyVision.waitFor();
  pause('/image');
  const sent = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/image'));
  await image(); await sent;
  await click('Analisis ulang'); releaseResponse(); await open();
  await trigger.waitFor(); assert.equal(await readyVision.count(), 0); assert.equal(await imageLabel.count(), 0);
  const beforeReset = calls.filter(s => s.startsWith('POST')).length;
  await click('Reset sesi'); await page.getByText('Sesi foto dikosongkan.', { exact: true }).waitFor();
  await analyze(); await trigger.waitFor(); assert.equal(calls.filter(s => s.startsWith('POST')).length, beforeReset);
  const other = await context.newPage();
  other.on('pageerror', e => errors.push(e.message));
  await other.goto(`${origin}/report`);
  await other.getByRole('heading', { name: 'Mulai dengan foto.' }).waitFor();
  await other.getByRole('link', { name: 'Siapkan foto' }).click();
  await select(other);
  await other.getByRole('button', { name: 'Analisis tanpa kuis' }).click();
  await other.getByRole('link', { name: 'Buka laporan' }).click({ timeout: 40_000 });
  inject = undefined; await vision(); await readyVision.waitFor();
  const runA = await panel.getAttribute('data-run-id');
  await other.getByRole('button', { name: 'Simulasikan Vision' }).click();
  await other.getByRole('button', { name: 'Izinkan Vision stub' }).click();
  await other.getByText('Rekomendasi Vision stub tervalidasi.').waitFor();
  const otherPanel = other.locator('[data-main-ai="outfit"]');
  const runB = await otherPanel.getAttribute('data-run-id');
  assert.ok(runA && runB && runA !== runB);
  const { promise: fetched, resolve: ready } = Promise.withResolvers();
  const { promise: releaseImage, resolve: unblock } = Promise.withResolvers();
  const { promise: settled, resolve: done } = Promise.withResolvers();
  inject = { action: '/image', respond: async route => {
    try {
      const response = await route.fetch({ maxRedirects: 0 });
      ready(response.status()); await releaseImage;
      await route.fulfill({ response }).catch(() => {});
    } catch (error) { ready(String(error)); } finally { done(); }
  } };
  await image(); assert.equal(await fetched, 200);
  await click('Reset sesi');
  await page.getByText('Sesi foto dikosongkan.', { exact: true }).waitFor();
  unblock(); await settled; inject = undefined;
  await analyze(); assert.equal(await panel.getAttribute('data-run-id'), null); assert.equal(await imageLabel.count(), 0);
  assert.equal(await otherPanel.getAttribute('data-run-id'), runB);
  await other.getByRole('button', { name: 'Simulasikan visual Outfit' }).click();
  await other.getByRole('button', { name: 'Izinkan Image stub' }).click();
  await other.getByText('Ilustrasi sintetis. Bukan hasil personal.').waitFor();
  assert.equal(traffic.filter(row => row.action === '/image' && row.runId === runA).length, 1);
  assert.equal(traffic.filter(row => row.action === '/image' && row.runId === runB).length, 1);
  await other.close();

  const worker = page.waitForEvent('worker');
  const { promise: held, resolve: unhold } = Promise.withResolvers();
  await page.route('**/generated/models/mesh/model.json', async route => { await held; await route.abort().catch(() => {}); }, { times: 1 });
  await click('Reset sesi'); await select(page); await click('Analisis tanpa kuis');
  const runningWorker = await worker;
  const workerClosed = runningWorker.waitForEvent('close', { timeout: 38_000 });
  await page.getByRole('progressbar', { name: 'Analisis sedang berjalan' }).waitFor();
  await page.getByText('Pemeriksaan terlalu lama. Coba lagi dengan foto yang lebih kecil.').waitFor({ timeout: 38_000 });
  await workerClosed; unhold();
  await click('Analisis ulang'); await open(); await localOutfit.waitFor();

  await vision(); await readyVision.waitFor(); await image(); await imageLabel.waitFor();
  await page.evaluate(() => {
    window.addEventListener('pageshow', event => { window.visoraRestored = event.persisted; });
  });
  let bfcacheReason;
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.enable');
  cdp.on('Page.backForwardCacheNotUsed', event => { bfcacheReason = event.notRestoredExplanations.map(item => item.reason); });
  await page.goto(`${origin}/sample-report`);
  await page.goBack(); await page.getByRole('heading', { name: 'Mulai dengan foto.' }).waitFor();
  assert.equal(await page.locator('#report, canvas[role="img"], .main-ai-stub').count(), 0);
  const lifecycle = { twoTabIsolation: 'PASS', lateValidImageAfterReset: 'PASS', workerTimeoutAndRetry: 'PASS', sidebar: 'click, passive scroll and Back sync', bfcacheRestored: await page.evaluate(() => window.visoraRestored === true), bfcacheReason };
  await page.reload(); await page.getByRole('heading', { name: 'Mulai dengan foto.' }).waitFor();
  const storage = await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length]);
  assert.deepEqual(storage, [0, 0, '', 0, 0, 0]);
  assert.equal(models.size, 4); assert.deepEqual(unexpected, []); assert.deepEqual(errors, []);
  const smoke = {};
  for (const [lane, title] of [['g0', 'G0 · Simulasi gaya sintetis'], ['g1', 'G1 · Integrasi AI sintetis']]) {
    const flag = `VISORA_${lane.toUpperCase()}_LAB`;
    process.env[flag] = 'true';
    const config = visoraConfig({ env: { [flag]: 'true' } })(dev); // G1 intentionally unarmed; no credential lookup.
    delete process.env[flag];
    const lab = await createServer({ ...config, configFile: false, envDir: false, envPrefix: [], optimizeDeps: { entries: ['index.html'] }, server: { ...config.server, host: '127.0.0.1', port: 0, hmr: false } });
    const labContext = await browser.newContext({ serviceWorkers: 'block' });
    try {
      await lab.listen();
      const labOrigin = `http://127.0.0.1:${lab.httpServer.address().port}`;
      const nonLocal = [];
      await labContext.routeWebSocket('**/*', ws => ws.close());
      await labContext.route('**/*', route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== labOrigin || req.method() !== 'GET') { nonLocal.push(url.pathname); return route.abort(); }
        return route.continue();
      });
      const labPage = await labContext.newPage();
      await labPage.goto(`${labOrigin}/uat/${lane}`);
      await labPage.getByRole('heading', { name: title }).waitFor();
      if (lane === 'g0') {
        await labPage.getByRole('button', { name: 'Jalankan fixture sintetis' }).click();
        await labPage.getByRole('img', { name: /Visual outfit dari kepala/ }).waitFor();
      } else {
        const response = await labContext.request.post(`${labOrigin}/uat/g1/vision`, { headers: { Origin: labOrigin, 'X-Visora-G1-Intent': 'synthetic-outfit' } });
        assert.equal(response.status(), 403);
      }
      assert.deepEqual(nonLocal, []); smoke[lane] = 'PASS_NO_INFERENCE';
    } finally { await labContext.close(); await lab.close(); }
  }
  const createdUtc = new Date().toISOString(), expiresUtc = new Date(Date.parse(createdUtc) + 7 * 86_400_000).toISOString();
  const manifest = { schemaVersion: 1, mode: 'face-only', execution: 'offline-stub', status: 'PASS', createdUtc, expiresUtc, browser: browser.version(), node: process.version, os: `${process.platform} ${release()}`, fixture: sha(inputBytes), uploadCrop: sha(crop), sourcePins, binding, captures, successfulTraffic, rejected, lifecycle, storage, models: [...models], smoke, unexpected, errors, blockedDevSockets, realGateway: 0 };
  const bytes = JSON.stringify(manifest, null, 2);
  await writeFile(join(evidence, 'manifest.json'), bytes, { flag: 'wx' });
  console.log(JSON.stringify({ evidence, manifestSha256: sha(bytes), ...manifest }));
} finally { globalThis.fetch = realFetch; await browser.close(); await server.close(); }
