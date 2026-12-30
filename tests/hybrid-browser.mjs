import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

const evidence = 'artifacts/visora-mvp33/browser/d025-refinement';
await mkdir(evidence, { recursive: true });
const outfitEvidence = 'artifacts/visora-mvp33/benchmark-04B/browser/d025-refinement';
await mkdir(outfitEvidence, { recursive: true });
for (const file of (await readdir('dist/assets')).filter(file => file.endsWith('.js'))) {
  assert.doesNotMatch(await readFile(join('dist/assets', file), 'utf8'), /Uji Hybrid AI 3\.3|Simulasikan visual|Ulangi visual/);
}
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', args: ['--disable-background-networking'] });
const start = async flag => {
  process.env.VISORA_HYBRID_EXPERIMENT = flag;
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  return { close: () => server.close(), url: `http://127.0.0.1:${server.httpServer.address().port}` };
};
const off = await start('false');
try {
  const page = await browser.newPage();
  await page.goto(`${off.url}/uat/hybrid`);
  await page.locator('main').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Uji Hybrid AI 3.3' }).count(), 0);
  await page.close();
} finally { await off.close(); }
const on = await start('true');
try {
  const page = await browser.newPage({ hasTouch: true });
  const blocked = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin === on.url && request.method() === 'GET') return route.continue();
    blocked.push([request.method(), new URL(request.url()).origin]); return route.abort();
  });
  await page.goto(`${on.url}/uat/hybrid`);
  await page.getByRole('heading', { name: 'Uji Hybrid AI 3.3' }).waitFor({ timeout: 20_000 });
  await page.getByRole('radio', { name: /Short Comma Hair/ }).check();
  await page.getByRole('button', { name: 'Selesai dengan jawaban ini' }).click();
  await page.getByRole('button', { name: 'Jalankan simulasi' }).click();
  const report = page.getByRole('region', { name: 'Laporan gaya sintetis' });
  await report.or(page.getByText(/Pemeriksaan gagal/)).waitFor({ timeout: 35_000 });
  assert.equal(await report.count(), 1, await page.getByRole('status').first().innerText());
  assert.match(await report.innerText(), /TF\.js menahan pengukuran \(small\)/);
  assert.match(await report.getByRole('radio').first().getAttribute('name'), /chosen-hair/);
  assert(await report.getByRole('radio', { name: 'Short Comma Hair' }).isChecked());
  const outfit = page.getByRole('region', { name: 'Outfit fixture' });
  const card = outfit.locator('.full-outfit');
  await page.setViewportSize({ width: 390, height: 900 });
  await outfit.getByText('Visual AI belum dijalankan.', { exact: true }).waitFor();
  await card.screenshot({ path: join(outfitEvidence, 'ai-idle-390.png') });
  await page.getByRole('button', { name: 'Simulasikan visual' }).click();
  await outfit.getByText('Menyiapkan visual outfit…', { exact: true }).waitFor();
  await card.screenshot({ path: join(outfitEvidence, 'ai-loading-390.png') });
  const retry = page.getByRole('button', { name: 'Ulangi visual Kacamata' });
  await retry.waitFor();
  assert.equal(await page.getByRole('button', { name: /Ulangi visual/ }).count(), 1);
  await page.getByText('2 dari 3 visual selesai. Laporan parsial tersedia.', { exact: true }).waitFor();
  const portrait = outfit.getByRole('img', { name: /Visual outfit dari kepala/ });
  await portrait.evaluate(img => img.decode());
  assert.deepEqual(await portrait.evaluate(img => [img.naturalWidth, img.naturalHeight, getComputedStyle(img).objectFit]), [640, 960, 'contain']);
  await outfit.getByText('Fixture sintetis. Bukan hasil personal.').waitFor();
  const widths = [];
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.screenshot({ path: join(evidence, `hybrid-partial-${width}.png`), fullPage: true });
    await outfit.locator('.full-outfit').screenshot({ path: join(outfitEvidence, `portrait-stub-${width}.png`) });
    widths.push(width);
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await retry.tap();
  await page.getByText('3 dari 3 visual selesai.', { exact: true }).waitFor();
  await page.screenshot({ path: join(evidence, 'hybrid-retried-390.png'), fullPage: true });
  await page.route(`${on.url}/uat/outfit-fixture.png?failure`, route => route.fulfill({ contentType: 'image/png', body: 'broken fixture' }));
  await portrait.evaluate(img => { img.src += '?failure'; });
  await outfit.getByText('Visual AI gagal ditampilkan. Rekomendasi tetap tersedia tanpa gambar.', { exact: true }).waitFor();
  assert.equal(await card.locator('img').count(), 0);
  await card.screenshot({ path: join(outfitEvidence, 'ai-failed-390.png') });
  assert.deepEqual(blocked, []);
  assert.deepEqual(errors, []);
  await page.close();
  // Preview must not enable the lab, even when its environment flag is true.
  const built = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  try {
    const release = await browser.newPage();
    await release.goto(`http://127.0.0.1:${built.httpServer.address().port}/uat/hybrid`);
    await release.locator('main').waitFor();
    assert.equal(await release.getByRole('heading', { name: 'Uji Hybrid AI 3.3' }).count(), 0);
    assert.notEqual((await release.request.get(`http://127.0.0.1:${built.httpServer.address().port}/uat/outfit-fixture.png`)).headers()['content-type'], 'image/png');
    await release.close();
  } finally { await built.close(); }
  const results = { browser: browser.version(), widths, tfjs: 'real worker; withheld: small', ai: 'simulation; no generated pixels', outfitStates: ['idle', 'loading', 'ready', 'failed image decode'], compare: 'short-comma preferred', partial: true, perImageRetry: true, blocked, errors, flagOff: true, releaseGuard: true };
  await writeFile(join(evidence, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
} finally { await on.close(); await browser.close(); }
