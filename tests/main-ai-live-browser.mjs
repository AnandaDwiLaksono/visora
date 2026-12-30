import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { visoraConfig } from '../vite.config.ts';
import { mainLiveBase, mainVisionSchema } from '../src/main-ai-contract.ts';

const [mode, runId, receiptSha] = process.argv.slice(2);
assert.ok((['intake', 'receipt'].includes(mode) && process.argv.length === 3) || (mode === 'owner-approved' && process.argv.length === 5 &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(runId) && /^[a-f0-9]{64}$/.test(receiptSha)));
const live = mode === 'owner-approved';
for (const key of Object.keys(process.env)) {
  if (/^(AI_|VITE_|VISORA_)/i.test(key) || /^(NODE_ENV|NODE_OPTIONS)$/i.test(key)) delete process.env[key];
}
const root = 'artifacts/visora-main-live';
const run = live && join(root, 'runs', runId);
const capture = live && join(run, 'capture');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const absent = async path => assert.equal(await stat(path).then(() => false, error => {
  if (error.code !== 'ENOENT') throw error;
  return true;
}), true, 'Approval/reservation target already exists');
const extractPdf = path => execFileSync('pdftotext', ['-enc', 'UTF-8', path, '-'], { encoding: 'utf8', timeout: 15_000 });
const viewport = { width: 1440, height: 900 };
const slots = [
  ['outfit', 'Outfit', '/image', '[data-main-ai="outfit"]', 'img[alt="Visual outfit dari kepala hingga kedua sepatu"]'],
  ['hair', 'Rambut', '/image/hair', '[data-visual="hair"]', 'img'],
  ['glasses', 'Kacamata', '/image/glasses', '[data-visual="glasses"]', 'img'],
  ['future10', 'Future Look +10', '/image/future10', '[data-visual="future10"]', 'img'],
  ['future20', 'Future Look +20', '/image/future20', '[data-visual="future20"]', 'img'],
];
const inference = ['/vision', ...slots.map(([, , route]) => route)];
const allowedPosts = new Set(inference.flatMap(path => [path, `${path}/consent`]));
const fetches = [];
const recordInference = ({ request }) => {
  if (request.origin === 'http://localhost:20128' && request.method === 'POST') fetches.push(request.path);
};
const browserPosts = [], denials = [], pageErrors = [], slotsVerified = {}, files = {};
let server, browser, page, advice, binding, stage = 'boundary', outcome = 'NOT_RUN';

function boundary() {
  const listeners = execFileSync('netstat.exe', ['-ano', '-p', 'tcp'], { encoding: 'utf8' }).split(/\r?\n/)
    .map(line => line.trim().split(/\s+/)).filter(parts => parts[3] === 'LISTENING' && /:(20128|5177)$/.test(parts[1]));
  assert.deepEqual(listeners.map(parts => parts[1]), ['127.0.0.1:20128'], '9Router not loopback-only or Visora port occupied');
  // Inspect ACLs without opening the credential file or modifying permissions.
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $allowed=@([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18','S-1-5-32-544'); " +
    "$root=Get-Item -LiteralPath 'artifacts/visora-main-live'; $items=@((Get-Item -LiteralPath '.env'),$root)+@(Get-ChildItem -LiteralPath $root.FullName -Force -Recurse); " +
    "foreach ($item in $items) { if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected reparse point' }; " +
    "$acl=Get-Acl -LiteralPath $item.FullName; foreach ($ace in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) { " +
    "if ($ace.AccessControlType -eq 'Allow' -and $ace.IdentityReference.Value -notin $allowed) { throw 'Unexpected ACL' } } }"], { timeout: 15_000 });
}

if (mode === 'receipt') {
  boundary();
  const receipt = JSON.parse(execFileSync(process.execPath, ['backend/main-ai-live.ts', 'readiness'], { encoding: 'utf8', timeout: 60_000 }));
  assert.equal(receipt.status, 'METADATA_READY_NO_INFERENCE'); assert.equal(receipt.attempts, 0);
  assert.equal(sha(await readFile(join(root, 'readiness', `${receipt.runId}.json`))), receipt.receiptSha256);
  await absent(join(root, 'approval', `${receipt.runId}.json`));
  await absent(join(root, 'runs', receipt.runId));
  assert.ok(Date.now() < receipt.expiresAt);
  console.log(JSON.stringify({ ...receipt, expiresWIB: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'medium' }).format(receipt.expiresAt) }));
  process.exit(0);
}

async function intake() {
  await page.locator('#photo-permission').check();
  await page.locator('#photo').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: crop });
  await page.getByRole('button', { name: 'Analisis tanpa kuis', exact: true }).click();
  await page.getByRole('link', { name: 'Buka laporan' }).click({ timeout: 40_000 });
  await page.getByRole('heading', { name: 'Laporan gaya Anda', exact: true }).waitFor();
}

let crop;
const button = name => page.getByRole('button', { name, exact: true });
const evidence = async (name, bytes) => {
  await mkdir(capture, { recursive: true });
  await writeFile(join(capture, name), bytes, { flag: 'wx' });
  files[name] = sha(bytes);
};
const screenshot = (name, locator) => locator ? locator.screenshot({ animations: 'disabled', timeout: 8_000 }).then(bytes => evidence(name, bytes)) :
  page.screenshot({ fullPage: true, animations: 'disabled', timeout: 12_000 }).then(bytes => evidence(name, bytes));
const display = async (trigger, dialog, grant, action, timeout) => {
  stage = action;
  assert.deepEqual([denials, pageErrors], [[], []]);
  const before = browserPosts.length;
  await button(trigger).click();
  const modal = page.getByRole('dialog', { name: dialog, exact: true });
  await modal.waitFor();
  assert.match(await modal.innerText(), /9Router lokal dan provider CX/);
  assert.deepEqual(browserPosts.slice(before), [], 'Dispatch before consent');
  const response = page.waitForResponse(res => res.request().method() === 'POST' &&
    (res.url().endsWith(mainLiveBase + action) || !res.ok() && res.url().endsWith(mainLiveBase + action + '/consent')), { timeout });
  void response.catch(() => {});
  await modal.getByRole('button', { name: grant, exact: true }).click();
  const res = await response;
  assert.equal(res.status(), 200, `${action} HTTP ${res.status()}`);
  assert.deepEqual(browserPosts.slice(before), [`${action}/consent`, action]);
  assert.deepEqual(denials, []);
  assert.equal(pageErrors.length, 0);
  return res;
};

try {
  boundary();
  const input = await readFile('artifacts/visora-mvp33/benchmark-01/input.png');
  assert.equal(sha(input), '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4');
  let receipt;
  if (live) {
    stage = 'approval';
    const approvalFile = join(root, 'approval', `${runId}.json`);
    const raw = await readFile(join(root, 'readiness', `${runId}.json`));
    assert.equal(sha(raw), receiptSha);
    receipt = JSON.parse(raw);
    assert.equal(runId, receipt.runId);
    assert.ok(Date.now() < receipt.expiresAt, 'Receipt expired');
    await absent(run); await absent(approvalFile);
    const recorded = JSON.parse(execFileSync(process.execPath, ['backend/main-ai-live.ts', 'approve', runId, receiptSha, '--owner-authorized-synthetic-1v5i'], { encoding: 'utf8', timeout: 60_000 }));
    const approved = await json(approvalFile);
    assert.equal(recorded.status, 'OWNER_APPROVAL_RECORDED_NO_INFERENCE');
    assert.equal(recorded.attempts, 0);
    assert.equal(approved.runId, runId); assert.equal(approved.receiptSha256, receiptSha);
    assert.equal(approved.approvedBy, 'Project Owner');
    assert.equal(approved.acknowledgedSyntheticEgressAndCharge, true);
    assert.equal(approved.credentialedMetadataRequestVerified, true);
    assert.ok(approved.recordedAt >= receipt.checkedAt && approved.recordedAt < receipt.expiresAt);
    await absent(run);
    console.log('OWNER_APPROVAL_RECORDED_NO_INFERENCE; reservation unspent');
    process.env.VISORA_MAIN_AI_LIVE = 'true';
    process.env.VISORA_MAIN_LIVE_RUN_ID = runId;
    process.env.VISORA_MAIN_LIVE_RECEIPT_SHA256 = receiptSha;
  }
  subscribe('undici:request:create', recordInference);
  stage = 'intake';
  const cfg = visoraConfig()({ command: 'serve', mode: 'development', isPreview: false });
  server = await createServer({ ...cfg, configFile: false,
    optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'zod'] },
    server: { ...cfg.server, host: '127.0.0.1', port: 5177, strictPort: true, hmr: false } });
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: ['--disable-background-networking', '--disable-component-update'] });
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const origin = 'http://127.0.0.1:5177';
  await context.routeWebSocket('**/*', ws => {
    if (!/^ws:\/\/127\.0\.0\.1:5177\//.test(ws.url())) denials.push('Non-Visora WebSocket');
    ws.close();
  });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const action = url.pathname.startsWith(mainLiveBase + '/') && url.pathname.slice(mainLiveBase.length);
    const allowed = !req.postDataBuffer() && url.origin === origin && (action ? live && !url.search &&
      (method === 'POST' && allowedPosts.has(action) || method === 'DELETE' && (action === '/run' || slots.some(s => s[2] === action))) :
      method === 'GET' && !/^\/(?:api|v1|_visora)\//.test(url.pathname));
    if (!allowed) { denials.push(`${method} ${url.pathname}`); return route.abort(); }
    if (method === 'POST') browserPosts.push(action);
    return route.continue();
  });
  await context.addInitScript(() => { window.print = () => { window.printInvoked = true; }; });
  page = await context.newPage();
  page.on('pageerror', () => pageErrors.push('uncaught page error'));
  stage = 'navigation';
  await page.goto(`${origin}/upload`, { timeout: 20_000 });
  crop = Buffer.from(await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 640;
    canvas.getContext('2d').drawImage(image, 65, 32, 310, 310, 0, 0, 640, 640); image.close();
    return canvas.toDataURL('image/png').split(',')[1];
  }, input.toString('base64')), 'base64');
  stage = 'local TF.js';
  await intake();
  await page.getByRole('heading', { name: 'Navy + Stone', exact: true }).waitFor({ timeout: 5_000 });
  assert.deepEqual([denials, pageErrors, browserPosts, fetches], [[], [], [], []]);
  if (!live) {
    const temp = await mkdtemp(join(tmpdir(), 'visora-live-pdf-'));
    try {
      const path = join(temp, 'local.pdf');
      await page.pdf({ path, format: 'A4', preferCSSPageSize: true });
      assert.match(extractPdf(path), /Laporan gaya Anda/);
    } finally { await rm(temp, { recursive: true, force: true }); }
    console.log(`INTAKE_READY_NO_INFERENCE: Chrome ${browser.version()}, local report, PDF and pdftotext available`);
  } else {
    await absent(run);
    await page.getByRole('heading', { name: 'UAT live · fixture sintetis', exact: true }).waitFor({ timeout: 5_000 });
    const vision = await display('Simulasikan Vision', 'Izin simulasi Vision', 'Izinkan Vision sintetis live', '/vision', 72_000);
    advice = mainVisionSchema.parse(await vision.json());
    const panel = page.locator(slots[0][3]);
    await page.getByText('Rekomendasi Vision sintetis live tervalidasi.', { exact: true }).waitFor({ timeout: 8_000 });
    const attempt = await json(join(run, 'vision-attempt.json'));
    const vr = await json(join(run, 'vision-result.json'));
    assert.equal(attempt.runId, runId); assert.equal(attempt.attempt, 1); assert.equal(attempt.receiptSha256, receiptSha);
    assert.equal(attempt.model, 'cx/gpt-6.2-sol'); assert.equal(attempt.fixtureSha256, sha(input));
    assert.match(attempt.sessionSha256, /^[a-f0-9]{64}$/);
    assert.equal(vr.status, 'VALIDATED'); assert.equal(vr.sessionSha256, attempt.sessionSha256);
    assert.equal(await panel.getAttribute('data-run-id'), runId);
    for (const key of ['adviceSha256', 'outfitSha256', 'briefSha256']) assert.equal(vr[key], advice[key]);
    for (const name of ['Panduan grooming', 'Panduan eksplorasi warna', 'Contoh rencana gaya']) {
      assert.ok(await page.getByRole('heading', { name, exact: true }).isVisible());
    }
    assert.equal(sha(await readFile(join(run, 'recommendation.json'))), advice.adviceSha256);
    assert.deepEqual(fetches, ['/v1/chat/completions']);
    await screenshot('vision.png', panel);
    console.log(`VISION_VALIDATED ${vr.elapsedMs} ms; exclusive reservation verified`);
    assert.equal(await button('Simulasikan visual Future Look +20').getAttribute('aria-disabled'), 'true');
    for (const [slot, title, action, selector, img] of slots) {
      const response = await display(`Simulasikan visual ${title}`, 'Izin simulasi Image', 'Izinkan Image sintetis live', action, 132_000);
      const node = page.locator(selector), output = node.locator(img);
      await output.waitFor({ timeout: 10_000 });
      await output.evaluate(image => image.decode());
      const stageId = `image-${slot}`;
      const record = await json(join(run, `${stageId}-result.json`));
      const imageAttempt = await json(join(run, `${stageId}-attempt.json`));
      assert.equal(record.runId, runId); assert.equal(record.sessionSha256, attempt.sessionSha256);
      assert.equal(record.adviceSha256, advice.adviceSha256); assert.equal(record.status, 'PNG_PENDING_OWNER_REVIEW');
      assert.equal(record.parent, `${stageId}-attempt`); assert.equal(imageAttempt.model, 'cx/gpt-image-2');
      assert.equal(record.receiptSha256, receiptSha); assert.equal(imageAttempt.receiptSha256, receiptSha);
      assert.equal(imageAttempt.runId, runId); assert.equal(imageAttempt.sessionSha256, attempt.sessionSha256);
      assert.equal(imageAttempt.adviceSha256, advice.adviceSha256); assert.equal(imageAttempt.briefSha256, record.briefSha256);
      if (slot === 'outfit') assert.equal(record.briefSha256, advice.briefSha256);
      assert.equal(imageAttempt.attempt, 1); assert.equal(imageAttempt.fixtureSha256, sha(input));
      assert.equal(imageAttempt.parent, slot === 'future20' ? 'image-future10-result' : 'vision-result');
      assert.equal(record.parentSha, slot === 'future20' ? slotsVerified.future10.outputSha256 : undefined);
      assert.equal(imageAttempt.parentSha, record.parentSha);
      assert.equal(record.briefSha256, sha(await readFile(join(run, `${stageId}-brief.txt`))));
      assert.equal(record.outputSha256, sha(await response.body()));
      assert.equal(record.outputSha256, sha(await readFile(join(run, `${stageId}.png`))));
      assert.equal(record.outputSha256, await node.getAttribute('data-output-sha256'));
      assert.deepEqual(await output.evaluate(image => [image.naturalWidth, image.naturalHeight]), [record.width, record.height]);
      assert.equal(fetches.length, Object.keys(slotsVerified).length + 2);
      assert.equal(fetches.at(-1), '/v1/images/generations');
      await screenshot(`${stageId}.png`, slot === 'outfit' ? output : node);
      slotsVerified[slot] = { ...record, visualVerdict: 'DISPLAYED_AND_DECODED; OWNER_SEMANTIC_REVIEW_PENDING' };
      console.log(`IMAGE_DISPLAYED ${slot} ${record.width}x${record.height} ${record.elapsedMs} ms`);
    }
    stage = 'report/PDF';
    binding = await panel.evaluate(el => ({ runId: el.dataset.runId, outfitSha256: el.dataset.outfitSha256,
      briefSha256: el.dataset.briefSha256, outputSha256: el.dataset.outputSha256 }));
    assert.deepEqual(binding, { runId, outfitSha256: advice.outfitSha256, briefSha256: advice.briefSha256, outputSha256: slotsVerified.outfit.outputSha256 });
    assert.equal(await page.locator('[data-visual][data-output-sha256]').count(), 4);
    assert.match(await page.locator('#future').innerText(), /bukan prediksi/);
    await page.evaluate(async () => { await document.fonts.ready; scrollTo(0, 0); });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    await screenshot('report.png');
    await button('Simpan PDF').click(); assert.equal(await page.evaluate(() => window.printInvoked), true);
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
    await evidence('report.pdf', pdf);
    const pdfText = extractPdf(join(capture, 'report.pdf'));
    assert.match(pdfText, /Sumber: Vision sintetis live/); assert.match(pdfText, /bukan prediksi/i);
    const words = s => s.replace(/\s+/g, ' ').trim();
    assert.ok(words(pdfText).includes(words(advice.advice.hair[0].title)), 'Missing live recommendation in PDF');
    assert.ok(!pdfText.includes(runId) && !pdfText.includes(receiptSha));
    assert.doesNotMatch(pdfText, /Simpan PDF|Izinkan (Vision|Image)|Bersihkan simulasi|landmark/i);
    assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype\s*\/Image\b/);
    const manifest = { runId, receiptSha256: receiptSha, sourceSha256: receipt.sourceSha256, fixtureSha256: sha(input),
      capturedUtc: new Date().toISOString(), viewport, chrome: browser.version(), node: process.version, binding, vision: vr,
      slots: slotsVerified, files, browserPosts, gatewayPosts: fetches, pdfReopened: 'pdftotext; no raster images; Playwright print, not native dialog' };
    await evidence('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
    stage = 'reset';
    const beforeReset = browserPosts.length;
    await button('Reset sesi').click();
    await page.getByText('Sesi foto dikosongkan.', { exact: true }).waitFor();
    await page.goto(`${origin}/upload`);
    await intake();
    assert.equal(await page.locator('[data-run-id]').count(), 0);
    assert.equal(browserPosts.length, beforeReset); assert.equal(fetches.length, 6);
    assert.deepEqual([denials, pageErrors], [[], []]);
    outcome = 'LIVE_FUNCTIONAL_VERIFIED';
    console.log(JSON.stringify({ outcome, runId, capture, gatewayPosts: fetches.length, resetWithoutInference: true, files }));
  }
} catch (error) {
  if (run && page && await stat(run).then(s => s.isDirectory(), () => false)) {
    await screenshot('partial.png').catch(() => {});
    await evidence('partial.json', JSON.stringify({ runId, stage, slotsVerified, files, browserPosts, gatewayPosts: fetches, denials, pageErrorCount: pageErrors.length }, null, 2) + '\n').catch(() => {});
  }
  console.error(JSON.stringify({ outcome: 'STOPPED_NO_RETRY', stage, gatewayPosts: fetches.length, denials, pageErrorCount: pageErrors.length }));
  console.error(error.message);
  throw error;
} finally {
  delete process.env.VISORA_MAIN_AI_LIVE;
  delete process.env.VISORA_MAIN_LIVE_RUN_ID;
  delete process.env.VISORA_MAIN_LIVE_RECEIPT_SHA256;
  unsubscribe('undici:request:create', recordInference);
  try { await browser?.close(); } finally { await server?.close(); }
}
