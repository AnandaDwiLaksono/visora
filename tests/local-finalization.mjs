import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { visoraConfig } from '../vite.config.ts';
import { mainAiStub } from '../backend/main-ai-stub.ts';
import { canonicalJson } from '../src/canonical-json.ts';
import { outfitPrompt } from '../src/outfit.ts';
import { imageModel } from '../backend/image-provider.ts';
import { visionModel, gateway } from '../backend/provider.ts';

const sha = data => createHash('sha256').update(data).digest('hex');
const id = 'a5e5c2d5-e0b9-44fb-9633-147a65528865';
const archive = `artifacts/visora-main-live/runs/${id}`;
const manifestBytes = await readFile(`${archive}/capture/manifest.json`);
assert.equal(sha(manifestBytes), '2de3d911b814d431a0bbc5d95746831440f30ae1170b22c9ae119c51ce8099f5');
const manifest = JSON.parse(manifestBytes);
for (const [name, digest] of Object.entries(manifest.files)) assert.equal(sha(await readFile(`${archive}/capture/${name}`)), digest);
const recommendation = JSON.parse(await readFile(`${archive}/recommendation.json`));
assert.equal(sha(canonicalJson(recommendation)), manifest.vision.adviceSha256);
assert.equal(sha(canonicalJson(recommendation.outfit)), manifest.vision.outfitSha256);
assert.equal(sha(outfitPrompt(recommendation.outfit, 'face-only')), manifest.vision.briefSha256);
const slots = ['outfit', 'hair', 'glasses', 'future10', 'future20'];
const images = Object.fromEntries(await Promise.all(slots.map(async slot => {
  const png = await readFile(`${archive}/image-${slot}.png`), proof = manifest.slots[slot];
  assert.equal(sha(png), proof.outputSha256);
  return [slot, { png, width: proof.width, height: proof.height, outputSha256: proof.outputSha256, prompt: await readFile(`${archive}/image-${slot}-brief.txt`, 'utf8') }];
})));
const input = await readFile('artifacts/visora-mvp33/benchmark-01/input.png');
assert.equal(sha(input), manifest.fixtureSha256);
const output = `artifacts/visora-local-mvp/finalization-${randomUUID()}`;
await mkdir(output, { recursive: true });
console.log(`Evidence: ${output}`);
const offlineCalls = [];
let face;
const mock = async (target, init) => {
  const body = JSON.parse(init.body);
  const pathname = new URL(target).pathname;
  if (String(target) === `${gateway}/chat/completions`) {
    assert.equal(body.model, visionModel);
    const [prefs, image] = body.messages[1].content;
    assert.equal(body.messages[1].content.length, 2);
    assert.deepEqual(JSON.parse(prefs.text).preferences, { goal: 'hair' });
    assert.equal(JSON.parse(prefs.text).tfjs.measurements, null);
    assert.match(image.image_url.url, /^data:image\/png;base64,/);
    face = image.image_url.url;
    assert.equal(Buffer.from(face.split(',')[1], 'base64').readUInt32BE(16), 640);
    offlineCalls.push(pathname);
    return Response.json({ model: visionModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(recommendation) } }] });
  }
  assert.equal(String(target), `${gateway}/images/generations`);
  assert.equal(body.model, imageModel);
  assert.equal(body.image, face);
  assert.equal(body.images, undefined);
  const slot = slots[offlineCalls.length - 1];
  offlineCalls.push(pathname);
  return Response.json({ model: imageModel, data: [{ b64_json: images[slot].png.toString('base64') }] });
};
globalThis.fetch = () => { throw Error('Unexpected real server fetch'); };
const dev = { command: 'serve', mode: 'development', isPreview: false };
const kiosk = process.argv.includes('--native-kiosk');
const native = kiosk || process.argv.includes('--native');
for (const key of Object.keys(process.env)) if (/^VISORA_.*(?:_LAB|_AI_STUB|_AI_LIVE|_EXPERIMENT)$/.test(key) && process.env[key] === 'true') throw Error('Disable Visora experiment flags before this offline test.');
const args = ['--disable-background-networking', '--disable-component-update', '--disable-features=Translate'];
let nativeContext;
if (native) {
  const profile = await mkdtemp(resolve(process.env.TMPDIR || output, 'visora-print-'));
  await mkdir(`${profile}/Default`);
  await writeFile(`${profile}/Default/Preferences`, JSON.stringify({ savefile: { default_directory: resolve(output) }, printing: { print_preview_sticky_settings: { appState: JSON.stringify({ version: 2, recentDestinations: [{ id: 'Save as PDF', origin: 'local', account: '' }], selectedDestinationId: 'Save as PDF', isHeaderFooterEnabled: false }) } } }));
  nativeContext = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: false, args: kiosk ? [...args, '--kiosk-printing'] : args, viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
}
const browser = nativeContext?.browser() ?? await chromium.launch({ channel: 'chrome', args });
try {
  for (const mode of native ? ['replay'] : ['local', 'replay', 'personal-test']) {
    const personal = mode === 'personal-test', replay = mode === 'replay';
    const cfg = visoraConfig(undefined, undefined, personal ? mock : undefined)(dev);
    const replayCalls = [];
    if (replay) {
      cfg.define['import.meta.env.VISORA_MAIN_AI_STUB'] = 'true';
      cfg.define['import.meta.env.VISORA_MAIN_LIVE_ID'] = JSON.stringify(id);
      cfg.server.headers['Content-Security-Policy'] = cfg.server.headers['Content-Security-Policy'].replace("img-src 'self'", "img-src 'self' blob:");
      cfg.plugins.push(mainAiStub({ runId: id, expiresAt: Date.now() + 300_000,
        vision: async () => { replayCalls.push('vision'); return recommendation; },
        image: async slot => { replayCalls.push(slot); return images[slot]; },
      }));
      // Test-only replay adapter: never instantiate the real live configuration.
      process.env.VISORA_MAIN_AI_LIVE = 'true';
    }
    const server = await createServer({ ...cfg, configFile: false,
      optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'zod'] },
      server: { ...cfg.server, host: '127.0.0.1', port: 0, hmr: false } });
    const context = nativeContext ?? await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
      await server.listen();
      const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
      const page = await context.newPage();
      const unexpected = [], posts = [];
      page.on('pageerror', error => unexpected.push(error.message));
      await context.routeWebSocket('**/*', ws => ws.close());
      await context.route('**/*', route => {
        const req = route.request(), url = new URL(req.url());
        const expectedPath = replay ? '/_visora/synthetic-live/' : '/_visora/personal-test/';
        if (url.origin !== origin || (req.method() !== 'GET' && (mode === 'local' || !url.pathname.startsWith(expectedPath))) ||
            (req.postDataBuffer() && (!personal || url.pathname !== `${expectedPath}vision`))) {
          unexpected.push(`${req.method()} ${url.pathname}`); return route.abort();
        }
        if (req.method() === 'POST') posts.push(url.pathname);
        return route.continue();
      });
      await page.goto(`${origin}/upload`);
      const crop = Buffer.from(await page.evaluate(async b64 => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 640;
        canvas.getContext('2d').drawImage(image, 65, 32, 310, 310, 0, 0, 640, 640); image.close();
        return canvas.toDataURL('image/png').split(',')[1];
      }, input.toString('base64')), 'base64');
      const button = name => page.getByRole('button', { name, exact: true });
      const header = page.locator('.personal-report .report-top');
      await page.locator('#photo-permission').check();
      await page.locator('#photo').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: crop });
      if (personal) {
        await button('Lanjut ke kuis').click();
        await page.getByText('Segarkan rambut', { exact: true }).click();
        await button('Selesai dengan jawaban ini').click();
      } else await button('Analisis tanpa kuis').click();
      await page.getByRole('link', { name: 'Buka laporan' }).click({ timeout: 45_000 });
      await header.getByRole('heading').waitFor();
      assert.equal(posts.length, 0);
      const label = personal ? 'Personal AI · uji offline' : replay ? 'AI live · fixture sintetis' : 'Analisis lokal';
      assert.equal(await header.locator('.tag').textContent(), label);
      assert.match(await header.locator('[role=status]').textContent(), personal ? /belum dikirim ke backend/ : replay ? /belum dikirim/ : /tetap di browser/);
      if (mode !== 'local') {
        await button('Simulasikan Vision').click();
        const grant = button(personal ? 'Izinkan Vision personal · uji offline' : 'Izinkan Vision sintetis live');
        if (personal) {
          await grant.click(); assert.equal(posts.length, 0);
          await page.getByRole('checkbox', { name: /foto diri pengguna dewasa/ }).check();
        }
        await grant.click();
        await header.getByText(personal ? /dikirim ke backend Visora lokal/ : /Fixture sintetis dikirim melalui 9Router/).waitFor();
        for (const [slot, name] of slots.map((slot, i) => [slot, ['Outfit', 'Rambut', 'Kacamata', 'Future Look +10', 'Future Look +20'][i]])) {
          await button(`Simulasikan visual ${name}`).click();
          assert.equal(posts.length, 2 + 2 * slots.indexOf(slot), 'No request before per-action consent');
          await button(personal ? 'Izinkan Image personal · uji offline' : 'Izinkan Image sintetis live').click();
          const card = page.locator(slot === 'outfit' ? '[data-main-ai=outfit]' : `[data-visual=${slot}]`);
          await card.locator('img[src^="blob:"]').waitFor();
          assert.equal(await card.getAttribute('data-output-sha256'), images[slot].outputSha256);
        }
      }
      assert.ok((await page.locator('.side-bottom').textContent()).includes(label));
      if (!personal) for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${mode} overflow ${width}`);
        if (replay) {
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await page.screenshot({ path: `${output}/replay-${width}.png`, fullPage: width >= 768 });
        }
      }
      const pdf = `${output}/${mode}.pdf`;
      await page.pdf({ path: pdf, format: 'A4', printBackground: true });
      const text = execFileSync('pdftotext', ['-enc', 'UTF-8', pdf, '-'], { encoding: 'utf8' });
      assert.ok(text.includes(label));
      assert.match(text, personal ? /dikirim ke backend Visora lokal/ : replay ? /Fixture sintetis dikirim melalui 9Router/ : /tetap di browser/);
      assert.doesNotMatch(text, /Generative AI belum aktif|Simpan PDF|a5e5c2d5-e0b9-44fb-9633-147a65528865|Run uji:|\/Subtype\s*\/Image/);
      assert.doesNotMatch((await readFile(pdf)).toString('latin1'), /\/Subtype\s*\/Image/);
      if (native) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.evaluate(() => { document.title = 'Visora Replay Native'; });
        const saved = `${output}/${kiosk ? 'Visora Replay Native' : 'native'}.pdf`;
        console.log(`Native Save as PDF target: ${resolve(saved)}`);
        await button('Simpan PDF').evaluate(el => { setTimeout(() => el.click(), 0); });
        const stop = Date.now() + (kiosk ? 30_000 : 240_000);
        for (;;) {
          if (Date.now() > stop) throw Error(`Native Save as PDF not completed; files: ${(await readdir(output)).join(', ')}`);
          await new Promise(resolve => setTimeout(resolve, 500));
          try {
            const extracted = execFileSync('pdftotext', ['-enc', 'UTF-8', saved, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
            assert.match(extracted, /Fixture sintetis dikirim melalui 9Router/);
            assert.match(extracted, /AI live · fixture sintetis/);
            assert.doesNotMatch(extracted, /Generative AI belum aktif|Simpan PDF|a5e5c2d5-e0b9-44fb-9633-147a65528865|Run uji:/);
            const pdf = (await readFile(saved)).toString('latin1');
            assert.doesNotMatch(pdf, /\/Subtype\s*\/Image/);
            assert.match(pdf, /\/Type\s*\/Pages\b/);
            break;
          } catch (error) { if (error instanceof assert.AssertionError) throw error; }
        }
        console.log(`Native Chrome Save as PDF (${kiosk ? 'kiosk; no interactive dialog' : 'dialog'}) and reopen: PASS (text, source, transfer; 0 raster)`);
      }
      if (replay) {
        await button('Bersihkan simulasi').click();
        assert.match(await header.locator('[role=status]').textContent(), /Fixture sintetis dikirim/);
        assert.deepEqual(replayCalls, ['vision', ...slots]);
      }
      if (personal) assert.equal(offlineCalls.length, 6);
      await button('Reset sesi').click();
      await page.getByRole('heading', { name: 'Siapkan satu foto wajah.' }).waitFor();
      assert.equal(posts.length, mode === 'local' ? 0 : 12);
      assert.deepEqual(unexpected, []);
      console.log(`${mode}: PASS (${posts.length} consent/action POST; no real gateway)`);
    } finally { await context.close(); await server.close(); delete process.env.VISORA_MAIN_AI_LIVE; }
  }
} finally { if (nativeContext) await nativeContext.close(); else await browser.close(); }
