import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { createServer as createVite } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createStatusServer } from '../backend/server.ts';

const liveOrigin = process.env.VISORA_LIVE_UAT_ORIGIN;
if (liveOrigin) assert.match(liveOrigin, /^http:\/\/127\.0\.0\.1:\d+$/);
const model = 'cx/gpt-6.2-sol';
let fail = true, calls = 0;
const owned = [];
const listen = async server => {
  owned.push(server);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return server.address().port;
};
let vite, browser;
const evidence = 'artifacts/visora-uat';
try {
  let base = liveOrigin;
  if (!base) {
    // Only the downstream provider is substituted. Read the real backend's known-answer PNG.
    const gateway = await listen(createServer(async (req, res) => {
      calls++;
      let raw = ''; for await (const part of req) raw += part;
      const { model: requested, messages } = JSON.parse(raw);
      assert.equal(requested, model);
      const [text, image] = messages[1].content;
      assert.deepEqual(Object.keys(JSON.parse(text.text)).sort(), ['estimates', 'measurements']);
      await new Promise(resolve => setTimeout(resolve, 250));
      if (fail) return res.writeHead(503).end();
      const png = Buffer.from(image.image_url.url.split(',')[1], 'base64');
      const bytes = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
      const names = new Map([['238,22,28','red'],['0,158,62','green'],['18,66,221','blue'],['249,221,12','yellow']]);
      const quadrants = [[10,10],[200,10],[10,200],[200,200]].map(([x,y]) => names.get([...bytes.subarray(y*769+1+x*3,y*769+1+x*3+3)].join(',')));
      res.end(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ quadrants, interpretation: { focus: 'palette', priority: ['outfit', 'grooming', 'hairstyle'] } }) } }] }));
    }));
    const backend = await listen(createStatusServer({ base: new URL(`http://127.0.0.1:${gateway}/v1`), key: 'test-only', model, timeout: 5000 }));
    process.env.VISORA_SYNTHETIC_LAB = 'true';
    process.env.VISORA_UAT_BACKEND_PORT = String(backend);
    vite = await createVite({ server: { host: '127.0.0.1', port: 4196, strictPort: true } });
    await vite.listen();
    base = `http://127.0.0.1:${vite.httpServer.address().port}`;
    const submit = (headers, body) => fetch(`${base}/api/analysis/fixture`, { method: 'POST', headers, body });
    const intent = { 'x-visora-fixture': 'synthetic' };
    assert.equal((await submit(intent)).status, 403, 'dev relay rejects unauthenticated browser origin');
    assert.equal((await submit({ ...intent, Origin: 'http://example.test' })).status, 403);
    assert.equal((await submit({ ...intent, Origin: base }, 'not a fixture')).status, 400);
    assert.equal(calls, 0);
  }
  await mkdir(evidence, { recursive: true });
  browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', args: ['--disable-background-networking'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', hasTouch: true });
  const requests = [], unexpected = [];
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== base || request.method() !== 'GET' && (request.method() !== 'POST' || url.pathname !== '/api/analysis/fixture' || request.postDataBuffer() !== null)) {
      unexpected.push([url.origin, url.pathname, request.method()]); return route.abort();
    }
    if (request.method() === 'POST') requests.push(url.pathname);
    return route.continue();
  });
  await page.goto(`${base}/uat/synthetic`);
  const run = page.getByRole('button', { name: 'Jalankan fixture sintetis' });
  const pdf = page.getByRole('button', { name: 'Simpan PDF' });
  let successfulResponse;
  page.on('response', response => {
    if (response.url() === `${base}/api/analysis/fixture` && response.status() === 200) successfulResponse = response;
  });
  assert.equal(await page.locator('input[type=file]').count(), 0);
  assert.equal(requests.length, 0);
  await run.click();
  if (!liveOrigin) {
    await page.getByText('Menjalankan fixture sintetis…', { exact: true }).waitFor();
    assert.equal(await run.isDisabled(), true);
    await page.getByRole('alert').getByText(/Laporan tidak dibuat/).waitFor();
    assert.equal(await pdf.count(), 0);
    fail = false;
    await page.getByRole('button', { name: 'Coba lagi' }).click();
  }
  await page.getByRole('heading', { name: 'Laporan Hybrid sintetis' }).waitFor({ timeout: 65_000 });
  assert.ok(successfulResponse, 'missing successful fixture response');
  const { version, source, model: reportedModel, elapsedMs, interpretation } = await successfulResponse.json();
  assert.equal(version, 'visora.hybrid.v1'); assert.equal(source, 'synthetic'); assert.equal(reportedModel, model);
  assert.ok(Number.isInteger(elapsedMs) && elapsedMs >= 0);
  assert.equal(await page.getByRole('alert').count(), 0);
  const widths = [1440, 768, 390, 320];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.screenshot({ path: `${evidence}/synthetic-${liveOrigin ? 'live' : 'stub'}-${width}.png`, fullPage: true });
  }
  await page.evaluate(() => { window.print = () => { window.visoraTestPrint = true; }; });
  await pdf.click(); assert.equal(await page.evaluate(() => window.visoraTestPrint), true);
  const file = `${evidence}/synthetic-${liveOrigin ? 'live' : 'stub'}.pdf`;
  const bytes = await page.pdf({ path: file, format: 'A4', printBackground: true });
  const text = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
  for (const term of ['Laporan Hybrid sintetis', 'Bukan analisis foto manusia', model, 'HAIRSTYLE', 'OUTFIT', 'GROOMING']) assert.ok(text.includes(term), term);
  assert.doesNotMatch(text, /Jalankan fixture|Pilih foto|Simpan PDF/);
  assert.doesNotMatch(bytes.toString('latin1'), /\/Subtype\s*\/Image\b/);
  assert.deepEqual(unexpected, []);
  assert.equal(requests.length, liveOrigin ? 1 : 2);
  if (!liveOrigin) {
    assert.equal(calls, 2);
    fail = true;
    await run.click();
    await page.getByRole('alert').getByText(/Laporan tidak dibuat/).waitFor();
    assert.equal(await pdf.count(), 0, 'a failed re-run must not leave an exportable stale report');
  }
  const result = { mode: liveOrigin ? 'live' : 'stub', version, source, model: reportedModel, elapsedMs, priority: interpretation.priority, browser: browser.version(), widths, pdfBytes: bytes.length, pdfPages: text.split('\f').filter(p => p.trim()).length, unexpected };
  await writeFile(`${evidence}/synthetic-${result.mode}.json`, JSON.stringify(result, null, 2));
  console.log(result);
} finally {
  await browser?.close();
  await vite?.close();
  await Promise.all(owned.map(server => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); }));
}
