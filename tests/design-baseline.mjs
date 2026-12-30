import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const output = 'artifacts/visora-mvp3/comparison';
const prototype = await readFile('artifacts/design-baseline/Visora-Design-Prototype.html');
const app = process.env.VISORA_TEST_ORIGIN || 'http://127.0.0.1:4173';
const server = createServer((req, res) => {
  if (req.url !== '/') return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(prototype);
}).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const reference = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-background-networking'] });
try {
  const evidence = [];
  await mkdir(output, { recursive: true });
  for (const width of [1440, 1024, 768, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 760, reducedMotion: 'reduce' });
    await context.route('**/*', route => [app, reference].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    for (const [name, hash, path, selectors] of [
      ['landing', '#home', '/', ['.nav', '.hero', '.hero-copy h1', '.hero-board', '.strip', '.features', '.workflow', '.footer']],
      ['sample-report', '#report', '/sample-report', ['.report-shell', '.report-side', '.report-top', '.overview', '.face-color', '.hair-main', '.outfits', '.future-grid', '#plan', '.footer']],
    ]) {
      const images = [], metrics = [];
      for (const [version, url] of [['prototype', reference + '/' + hash], ['app', app + path]]) {
        // Force a fresh document when switching between reference views.
        await page.goto('about:blank');
        await page.goto(url);
        await page.getByRole('heading', { level: 1, name: name === 'landing' ? 'Temukan gaya yang paling kamu.' : 'Personal Style Report' }).waitFor();
        await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
        const state = await page.evaluate(items => ({
          viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
          boxes: Object.fromEntries(items.map(selector => {
            const element = document.querySelector(selector);
            const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
            return [selector, { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height), font: style.fontFamily, fontSize: style.fontSize }];
          })),
        }), selectors);
        assert.equal(state.viewport, width);
        if (version === 'app') assert.equal(state.scrollWidth, width, `${name} ${width}`);
        metrics.push({ version, ...state });
        images.push(await page.screenshot({ path: `${output}/${name}-${width}-${version}.png`, fullPage: true }));
      }
      const height = Math.max(...images.map(png => png.readUInt32BE(20))) + 44;
      const combined = await browser.newPage({ viewport: { width: 2 * width + 16, height: 900 } });
      await combined.setContent(`<body style="margin:0;background:#e2e6ef;font:700 14px system-ui;color:#12182b"><div style="display:flex;gap:16px">${images.map((png, i) => `<div style="width:${width}px"><header style="height:44px;box-sizing:border-box;padding:12px">${i === 0 ? 'Prototype' : 'React'} · ${width} px</header><img style="display:block" width="${width}" src="data:image/png;base64,${png.toString('base64')}"></div>`).join('')}</div><div style="position:absolute;top:${height - 1}px;height:1px"></div></body>`);
      await combined.screenshot({ path: `${output}/${name}-${width}-side-by-side.png`, fullPage: true });
      await combined.close();
      evidence.push({ name, width, metrics });
    }
    await context.close();
  }
  await writeFile(`${output}/layout-metrics.json`, JSON.stringify(evidence, null, 2));
  console.log(`${evidence.length} perbandingan, ${browser.version()}`);
} finally {
  await browser.close();
  server.close();
}
