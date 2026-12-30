import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { faceFixture, outfitRoot, sha256 } from '../backend/outfit-review.ts';

const load = () => import('../scripts/ep-provenance.ts').catch(e => {
  if (e.code === 'ERR_MODULE_NOT_FOUND' && e.message.includes('ep-provenance.ts')) assert.fail('EP screenshot/PDF provenance is missing');
  throw e;
});
const ep = await load();
assert.ok(process.permission && !process.permission.has('net'));
const base = 'artifacts/visora-g2-provenance';
const fixture = await readFile(faceFixture), png = await readFile(`${outfitRoot}/face-only/live/output.png`);
// Same approved 04B synthetic example as the replay PNG; not G1 recovery.
const outfit = await ep.approvedStubOutfit();
const canary = 'EP_TEST_SECRET_CANARY';
const [a, b] = [randomUUID(), randomUUID()];
const viewport = { width: 1024, height: 900 };
const childEnv = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LOCALAPPDATA', 'USERPROFILE', 'HOME'].map(key => [key, process.env[key]]).filter(([, value]) => value !== undefined));
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', env: childEnv, args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-default-browser-check', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
const context = await browser.newContext({ viewport, offline: true, serviceWorkers: 'block' });
const page = await context.newPage();
const requests = [];
await context.route('**/*', route => { requests.push(route.request().method()); return route.abort(); });
const capture = async (report, output, audit) => {
  await page.setContent(`<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>Visora · Bukti sintetis offline</title><style>body{font:16px system-ui;margin:40px}img{width:230px;display:block}@media print{img{display:none!important}}</style><main><h1>Visora · Bukti sintetis offline</h1><p id="id"></p><p id="report"></p><h2 id="title"></h2><ul id="items"></ul><img alt="Output fixture, bukan inference baru"></main>`);
  await page.evaluate(({ report, encoded }) => {
    document.querySelector('#id').textContent = `Run: ${report.runId}`;
    document.querySelector('#report').textContent = `Report: ${report.stageId}`;
    document.querySelector('#title').textContent = report.outfit.title;
    for (const item of [report.outfit.top, report.outfit.outerwear, report.outfit.bottom, report.outfit.shoes, ...report.outfit.accessories]) {
      if (!item) continue;
      const li = document.createElement('li'); li.textContent = `${item.name} · ${item.color}`; document.querySelector('#items').append(li);
    }
    document.querySelector('img').src = `data:image/png;base64,${encoded}`;
  }, { report, encoded: output.toString('base64') });
  await page.locator('img').evaluate(img => img.decode());
  await page.evaluate(() => document.fonts.ready);
  const ui = await page.locator('main').evaluate(main => ({
    runId: main.querySelector('#id').textContent.replace('Run: ', ''),
    reportStageId: main.querySelector('#report').textContent.replace('Report: ', ''),
    encoded: main.querySelector('img').getAttribute('src').split(',')[1],
    title: main.querySelector('#title').textContent,
  }));
  assert.equal(ui.runId, report.runId);
  assert.equal(ui.reportStageId, report.stageId);
  assert.equal(ui.title, report.outfit.title);
  const binding = { runId: ui.runId, reportStageId: ui.reportStageId, outputSha256: sha256(Buffer.from(ui.encoded, 'base64')), viewport, tool: `Chromium ${browser.version()}` };
  await audit('screenshot', await page.screenshot({ animations: 'disabled' }), binding);
  await page.emulateMedia({ media: 'print' });
  try {
    assert.equal(await page.locator('img').isVisible(), false);
    const pdf = await page.pdf({ format: 'A4', displayHeaderFooter: false, tagged: true });
    assert.ok(!/\/Subtype\s*\/Image\b/.test(pdf.toString('latin1')));
    const temporary = join(base, report.runId, '.pdf-extraction.pdf');
    await writeFile(temporary, pdf, { flag: 'wx', mode: 0o600 });
    let text;
    try { text = execFileSync('pdftotext', ['-enc', 'UTF-8', temporary, '-'], { env: childEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
    finally { await unlink(temporary); }
    assert.ok(text.includes(ui.runId) && text.includes(ui.reportStageId) && text.includes(ui.title));
    assert.ok(!text.includes(canary) && !text.includes('data:image'));
    await audit('pdf', pdf, binding);
  } finally { await page.emulateMedia({ media: 'screen' }); }
};
const keep = process.argv[2] === '--retain';
let keepA = false;
const roots = [a, b].map(id => join(base, id));
const run = runId => ep.runSynthetic({ runId, fixture, vision: async () => outfit, image: async () => png, capture });
try {
  const A = await run(a), B = await run(b);
  const pin = A.manifestSha256;
  assert.equal((await ep.verifyPackage(a, pin)).technical, 'PASS_OFFLINE_STUB');
  assert.equal((await ep.verifyPackage(a, pin)).owner, 'NOT_REVIEWED');
  assert.equal((await ep.verifyPackage(b, B.manifestSha256)).technical, 'PASS_OFFLINE_STUB');
  await assert.rejects(ep.verifyPackage(a, B.manifestSha256), { message: 'EP04_REFERENCE' });
  for (const file of ['report.png', 'report.pdf', '08-screenshot.json', '09-pdf.json']) {
    const path = join(roots[0], file), bytes = await readFile(path);
    await writeFile(path, await readFile(join(roots[1], file)));
    await assert.rejects(ep.verifyPackage(a, pin), { message: 'EP04_CAPTURE' });
    await writeFile(path, bytes);
  }
  const pdfPath = join(roots[0], 'report.pdf'), pdf = await readFile(pdfPath);
  await writeFile(pdfPath, Buffer.concat([pdf, Buffer.from('\n')]));
  await assert.rejects(ep.verifyPackage(a, pin), { message: 'EP04_CAPTURE' });
  await writeFile(pdfPath, pdf);
  const screenshotPath = join(roots[0], '08-screenshot.json'), sidecar = await readFile(screenshotPath);
  const record = JSON.parse(sidecar.toString());
  for (const patch of [{ status: 'redacted' }, { viewport: null }, { outputSha256: B.manifestSha256 }]) {
    await writeFile(screenshotPath, ep.canonical({ ...record, data: { ...record.data, ...patch } }));
    await assert.rejects(ep.verifyPackage(a, pin), { message: 'EP04_CAPTURE' });
  }
  await writeFile(screenshotPath, sidecar);
  const originalPdf = Buffer.from(pdf);
  const copy = await ep.describeCaptureDerivative(a, pin, 'pdf', 'byte-identical-copy', originalPdf);
  assert.equal(copy.sourceSha256, copy.sha256);
  const alteredPdf = Buffer.concat([pdf, Buffer.from('\n')]);
  await assert.rejects(ep.describeCaptureDerivative(a, pin, 'pdf', 'byte-identical-copy', alteredPdf), { message: 'EP04_DERIVATIVE' });
  const derivative = await ep.describeCaptureDerivative(a, pin, 'pdf', 'converted', alteredPdf);
  assert.equal(derivative.sourceSha256, copy.sourceSha256);
  assert.notEqual(derivative.sha256, copy.sha256);
  assert.equal(derivative.validAsOriginal, false);
  const result = await ep.verifyPackage(a, pin);
  const clock = Date.now;
  Date.now = () => Date.parse(A.expiresAt);
  try { await assert.rejects(ep.verifyPackage(a, pin), { message: 'EP05_EXPIRED' }); }
  finally { Date.now = clock; }
  assert.deepEqual(requests, []);
  console.log(JSON.stringify({ ...result, ...viewport, browser: browser.version(), runId: a, manifestSha256: pin, expiresAt: A.expiresAt, directory: keep ? roots[0] : null, realGatewayCalls: 0, crossRunAndMutationRejected: true, pdfText: true, pdfImages: 0 }));
  keepA = keep;
} finally {
  await browser.close();
  for (const path of keepA ? roots.slice(1) : roots) await rm(path, { recursive: true, force: true });
}
