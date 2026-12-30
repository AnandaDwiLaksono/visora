import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

const path = '/uat/g0';
const vision = `${path}/vision.json`, image = `${path}/outfit.png`;
const title = 'G0 · Simulasi gaya sintetis';
const outfitTitle = 'Smart-casual formal bernuansa dingin';
const dir = 'artifacts/visora-g0/browser';
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', args: ['--disable-background-networking'] });
const originOf = server => `http://127.0.0.1:${server.httpServer.address().port}`;
const start = async enabled => {
  if (enabled) process.env.VISORA_G0_LAB = 'true';
  else delete process.env.VISORA_G0_LAB;
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  await server.listen();
  return server;
};
async function checkOff(server) {
  const page = await browser.newPage();
  try {
    const origin = originOf(server);
    await page.goto(origin + path);
    await page.locator('main').waitFor();
    assert.equal(await page.getByRole('heading', { name: title }).count(), 0);
    for (const [url, media] of [[vision, /application\/json/], [image, /image\/png/]]) {
      assert.doesNotMatch((await page.request.get(origin + url)).headers()['content-type'] ?? '', media);
    }
  } finally { await page.close(); }
}

async function checkLocalReport(server) {
  const origin = originOf(server);
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
  try {
    const blocked = [];
    await context.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== origin || req.method() !== 'GET' || req.postData() || url.pathname.startsWith('/api/') || url.pathname.startsWith(path)) {
        blocked.push([req.method(), url.pathname]); return route.abort();
      }
      return route.continue();
    });
    await context.addInitScript(() => { window.printCalls = 0; window.print = () => { window.printCalls++; }; });
    const page = await context.newPage();
    await page.goto(origin + '/upload');
    await page.locator('#photo-permission').check();
    // Same public-domain NASA crop used by tests/browser.mjs for the on-device regression.
    const source = (await readFile('experiments/ai-feasibility/fixtures/astronaut.png')).toString('base64');
    const fixture = await page.evaluate(async png => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 640;
      canvas.getContext('2d').drawImage(image, 130, 25, 220, 220, 0, 0, 640, 640);
      image.close();
      return canvas.toDataURL('image/png').split(',')[1];
    }, source);
    await page.locator('#photo').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(fixture, 'base64') });
    await page.getByRole('img', { name: 'Pratinjau foto terpilih' }).waitFor();
    await page.getByRole('button', { name: 'Analisis tanpa kuis' }).click();
    await page.getByRole('link', { name: 'Buka laporan' }).click({ timeout: 40_000 }).catch(async error => {
      console.log('local report state', blocked, await page.locator('main').innerText()); throw error;
    });
    await page.getByRole('heading', { name: 'Laporan gaya Anda' }).waitFor();
    const card = page.locator('#outfit .full-outfit');
    await card.getByRole('heading', { name: 'Navy + Stone' }).waitFor();
    await card.getByRole('status').getByText(/Fallback lokal/).waitFor();
    assert.equal(await card.locator('img').count(), 0);
    await page.getByRole('button', { name: 'Simpan PDF' }).click();
    assert.equal(await page.evaluate(() => window.printCalls), 1);
    const file = `${dir}/local-regression-report.pdf`;
    const pdf = await page.pdf({ path: file, format: 'A4', printBackground: true });
    const text = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
    assert(text.includes('Laporan gaya Anda') && text.includes('Navy + Stone'));
    assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype\s*\/Image\b/);
    assert.deepEqual(blocked, []);
  } finally { await context.close(); }
}

try {
  const off = await start(false);
  try { await checkOff(off); } finally { await off.close(); }
  process.env.VISORA_G0_LAB = 'true';
  process.env.VISORA_SYNTHETIC_LAB = 'true';
  try { await assert.rejects(() => createServer(), /Run G0 without other lab flags/); }
  finally { delete process.env.VISORA_SYNTHETIC_LAB; }
  const server = await start(true);
  const realFetch = globalThis.fetch;
  const serverEgress = [];
  globalThis.fetch = async request => { serverEgress.push('fetch'); throw new Error('Server fetch forbidden in G0'); };
  try {
    const origin = originOf(server);
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const blocked = [], errors = [], requests = [];
    await context.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== origin || req.method() !== 'GET' || req.postData() || url.pathname.startsWith('/api/')) {
        blocked.push([req.method(), url.origin, url.pathname]);
        return route.abort();
      }
      return route.fallback();
    });
    await context.addInitScript(() => { window.printCalls = 0; window.print = () => { window.printCalls++; }; });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { const { pathname } = new URL(request.url()); if ([vision, image].includes(pathname)) requests.push(pathname); });
    const forPath = path => url => url.origin === origin && url.pathname === path;
    await page.goto(origin + path);
    await page.getByRole('heading', { name: title }).waitFor({ timeout: 8000 });
    assert.equal(await page.locator('input[type=file]').count(), 0);
    await mkdir(dir, { recursive: true });
    const run = page.getByRole('button', { name: 'Jalankan fixture sintetis' });
    const reset = page.getByRole('button', { name: 'Reset sesi' });
    const report = page.getByRole('region', { name: 'Laporan gaya sintetis' });
    const outfit = report.locator('.full-outfit');
    const portrait = outfit.getByRole('img', { name: /Visual outfit dari kepala/ });
    const widths = [1440, 1024, 768, 390, 320];
    const delayed = async url => {
      let release, arrive, done;
      const waiting = new Promise(resolve => { release = resolve; });
      const arrived = new Promise(resolve => { arrive = resolve; });
      const handled = new Promise(resolve => { done = resolve; });
      await page.route(forPath(url), async route => {
        arrive();
        await waiting;
        try { await route.fallback(); } finally { done(); }
      }, { times: 1 });
      return { arrived, release, handled };
    };
    const slowVision = await delayed(vision);
    const slowImage = await delayed(image);
    await run.focus();
    await page.keyboard.press('Enter');
    await slowVision.arrived;
    await page.getByRole('status').getByText('Menyiapkan rekomendasi Vision stub…').waitFor();
    assert(await run.isDisabled());
    await page.screenshot({ path: `${dir}/vision-loading-390.png` });
    slowVision.release();
    await slowImage.arrived;
    await outfit.getByText('Menyiapkan visual outfit…').waitFor();
    await outfit.screenshot({ path: `${dir}/image-loading-390.png` });
    const png = page.waitForResponse(response => forPath(image)(new URL(response.url())) && response.ok());
    slowImage.release();
    await report.getByRole('heading', { name: outfitTitle }).waitFor();
    assert.match(await report.innerText(), /Kemeja poplin[\s\S]*Blazer dua kancing[\s\S]*Celana tailored[\s\S]*Derby polos/);
    assert.match(await report.innerText(), /Vision stub/i);
    const visualResponse = await png;
    assert.equal(visualResponse.headers()['cache-control'], 'no-store');
    assert.equal(createHash('sha256').update(await visualResponse.body()).digest('hex'), 'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487');
    await portrait.waitFor();
    assert.equal(await page.locator('main img').count(), 1);
    assert.deepEqual(await portrait.evaluate(img => [img.naturalWidth, img.naturalHeight, getComputedStyle(img).objectFit]), [1024, 1536, 'contain']);
    await outfit.getByText('Fixture sintetis. Bukan hasil personal.').waitFor();
    assert.deepEqual(requests, [vision, image]);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert(await portrait.evaluate(img => img.getBoundingClientRect().width > 0 && img.getBoundingClientRect().right <= innerWidth));
      await outfit.screenshot({ path: `${dir}/outfit-success-${width}.png` });
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await report.locator('header').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/report-success-390.png` });
    const print = report.getByRole('button', { name: 'Simpan PDF' });
    await print.tap();
    assert.equal(await page.evaluate(() => window.printCalls), 1);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await portrait.isVisible(), false);
    const pdfPath = `${dir}/g0-report.pdf`;
    const pdf = await page.pdf({ path: pdfPath, format: 'A4', printBackground: true });
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const text = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
    assert(text.includes(outfitTitle) && text.includes('Bukan laporan personal'));
    assert(!text.includes('Simpan PDF') && !text.includes('Proporsi tubuh pada visual'));
    assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype\s*\/Image\b/);
    await page.emulateMedia({ media: 'screen' });

    await reset.tap();
    await report.waitFor({ state: 'detached' });
    assert(await run.evaluate(el => el === document.activeElement));
    for (const fault of [{ status: 503 }, { json: { outfit: { title: outfitTitle } } }]) {
      const count = requests.filter(url => url === image).length;
      await page.route(origin + vision, route => route.fulfill(fault), { times: 1 });
      await run.tap();
      await page.getByRole('alert').getByText(/Vision stub tidak tersedia atau tidak valid/).waitFor();
      await outfit.getByRole('heading', { name: 'Navy + Stone' }).waitFor();
      assert.equal(await portrait.count(), 0);
      assert.equal(requests.filter(url => url === image).length, count);
      await outfit.getByText(/Fallback lokal/).waitFor();
      await page.screenshot({ path: `${dir}/vision-fallback-390.png` });
      await reset.tap();
    }
    await page.route(forPath(image), route => route.fulfill({ contentType: 'image/png', body: 'broken fixture' }), { times: 1 });
    await run.tap();
    await outfit.getByText(/Visual AI gagal ditampilkan/).waitFor({ timeout: 15_000 }).catch(async error => {
      console.log('fixture state', requests, errors, await page.locator('main').innerText()); throw error;
    });
    await outfit.getByRole('heading', { name: outfitTitle }).waitFor();
    assert.equal(await portrait.count(), 0);
    await outfit.screenshot({ path: `${dir}/image-fallback-390.png` });
    await reset.tap();

    for (const url of [vision, image]) {
      let release;
      const hold = new Promise(resolve => { release = resolve; });
      let arrive, done;
      const arrival = new Promise(resolve => { arrive = resolve; });
      const settled = new Promise(resolve => { done = resolve; });
      await page.route(forPath(url), async route => {
        arrive(); await hold;
        try { await route.fallback(); } finally { done(); }
      }, { times: 1 });
      await run.tap();
      await arrival;
      await reset.tap();
      release(); await settled;
      await report.waitFor({ state: 'detached' });
      assert(await run.isEnabled());
      assert.equal(await page.getByRole('alert').count(), 0);
    }
    await page.screenshot({ path: `${dir}/reset-390.png` });
    await run.tap();
    await portrait.waitFor();
    assert(await portrait.isVisible());
    assert.deepEqual(await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length]), [0, 0, '', 0, 0]);
    assert.deepEqual(await context.cookies(), []);
    assert.equal((await page.request.post(origin + vision, { data: 'synthetic negative check' })).status(), 404);
    assert.equal((await page.request.get(origin + image, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status(), 403);
    assert.equal((await page.request.get(origin + image + '?invalid=1')).status(), 404);
    assert.deepEqual(blocked, []);
    assert.deepEqual(serverEgress, []);
    assert.deepEqual(errors, []);
    await context.close();

    const built = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    try { await checkOff(built); await checkLocalReport(built); } finally { await built.close(); }
    for (const file of await readdir('dist/assets')) {
      if (file.endsWith('.js')) assert.doesNotMatch(await readFile(`dist/assets/${file}`, 'utf8'), /G0 · Simulasi gaya sintetis|\/uat\/g0|Smart-casual formal bernuansa dingin/);
    }
    const result = { browser: browser.version(), widths, viewportHeight: 900, checks: ['fixture-to-report', 'validated Vision', 'matched single Outfit image', 'loading', 'HTTP and malformed Vision fallback', 'Image decode fallback', 'reset and stale response suppression', 'touch and keyboard', 'print and PDF without images', 'on-device local report and PDF regression', 'dev default off and release exclusion', 'reject POST, cross-site request and conflicting lab flag'], browserEgress: blocked, serverFetch: serverEgress, pageErrors: errors };
    await writeFile(`${dir}/results.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } finally {
    globalThis.fetch = realFetch;
    await server.close();
  }
} finally { await browser.close(); }
