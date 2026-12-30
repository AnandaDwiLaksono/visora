import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const base = process.env.VISORA_TEST_ORIGIN || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', args: ['--disable-background-networking', '--disable-component-update'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
const denied = [], errors = [], modelSources = new Set(), results = [];
const evidence = process.env.VISORA_BROWSER_EVIDENCE || `artifacts/visora-local-mvp/browser-${crypto.randomUUID()}`;
await mkdir(evidence, { recursive: true }); console.log(evidence);
try {
  await context.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== base || req.method() !== 'GET' || req.postData() || u.search) { denied.push([u.origin, u.pathname, req.method()]); return route.abort(); }
    if (u.pathname.includes('/models/')) modelSources.add(u.pathname);
    return route.continue();
  });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  const start = Date.now();
  await page.goto(base); await page.getByRole('heading', { level: 1 }).waitFor(); await page.evaluate(() => document.fonts.ready);
  const firstRenderMs = Date.now() - start;
  const preview = page.getByRole('img', { name: 'Pratinjau foto terpilih' });
  const input = page.getByLabel('Pilih foto', { exact: true });
  const permission = page.getByRole('checkbox', { name: /izin eksplisit dari pemiliknya/ });
  const status = page.getByRole('status');
  const wait = text => status.filter({hasText:text}).waitFor({ timeout: 40_000 });
  const select = async buffer => {
    await permission.check();
    await input.setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer });
  };
  const check = () => page.getByRole('button', { name: 'Analisis ulang', exact: true }).click();
  const button = name => page.getByRole('button', { name, exact: true });
  const link = name => page.getByRole('link', { name, exact: true }).first();
  const path = () => new URL(page.url()).pathname;
  const analyze = () => button('Analisis tanpa kuis').click();
  const open = () => link('Buka laporan').click({ timeout: 40000 });
  const contrast = locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    const luminance = value => value.match(/\d+/g).slice(0, 3).map(Number).map(v => v / 255)
      .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    const values = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
    return (values[0] + .05) / (values[1] + .05);
  });
  const reset = async () => { await button('Reset sesi').click(); assert.equal(path(), '/upload'); await wait('Sesi foto dikosongkan.'); };
  const storage = async () => page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length]);
  const capture = async name => {
    for (const [width,height] of [[1920,1080],[1440,900],[1366,768],[1024,768],[768,1024],[430,932],[390,844],[360,800],[320,568]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => { await document.fonts.ready; for (const img of document.images) { img.loading = 'eager'; await img.decode(); } window.scrollTo(0, 0); });
      const sizes = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]); assert.deepEqual(sizes,[width,width], name);
      if (width <= 390 && ['upload', 'quiz', 'analysis'].includes(name)) {
        const layout = await page.evaluate(() => ({
          steps: [...document.querySelectorAll('.journey li')].map(el => el.getBoundingClientRect().top),
          actions: [...document.querySelectorAll('[data-next]')].map(el => ({ top: el.getBoundingClientRect().top, height: el.offsetHeight })),
          redundantHeader: getComputedStyle(document.querySelector('.nav-cta .dark')).display,
        }));
        assert.equal(new Set(layout.steps).size, 1, `${name}: stepper at ${width}`);
        assert.equal(layout.redundantHeader, 'none');
        if (name === 'quiz') {
          assert.equal(new Set(layout.actions.map(action => action.top)).size, 1, `quiz navigation at ${width}`);
          assert.ok(layout.actions.every(action => action.height >= 44));
        }
      }
      results.push({ page: name, width, height, scrollWidth: sizes[1] });
      await page.screenshot({ path: join(evidence, `${name}-${width}.png`), fullPage: true, mask:[page.locator('canvas[role=img]')] });
    }
    await page.setViewportSize({ width: 390, height: 844 });
  };
  assert.equal(await input.count(), 0);
  await capture('landing');
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.equal(await page.locator('header.nav a[href="/sample-report"]').count(), 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('href')), '#main');
  await page.locator('#faq summary').first().tap();
  assert.equal(await page.locator('#faq details').first().getAttribute('open'), '');
  await link('Lihat contoh hasil').click(); await page.getByRole('heading', { name: 'Personal Style Report' }).waitFor();
  await capture('sample-report');
  await page.setViewportSize({ width: 768, height: 900 });
  assert.equal(await page.locator('.report-side').isVisible(), false);
  assert.ok((await page.locator('.report-content').boundingBox()).width >= 728);
  await page.getByRole('navigation', { name: 'Bagian laporan' }).getByRole('link', { name: 'Kacamata' }).click();
  await page.waitForURL('**/sample-report#glasses');
  await page.locator('.mobile-report-nav [href="#glasses"][aria-current="location"]').waitFor();
  await page.locator('.mobile-report-nav [href="#plan"]').focus();
  assert.ok(await page.locator('.mobile-report-nav').evaluate(el => el.scrollLeft > 0));
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const selector of ['.summary-row', '#outfit .outfits']) {
      const [a, b] = await page.locator(selector).evaluate(el => [...el.children].slice(0, 2).map(child => child.getBoundingClientRect().toJSON()));
      assert.ok(a.width >= width - 32 && b.top >= a.bottom, `${selector} at ${width}px`);
    }
  }
  for (const [label, image] of [['Saat ini', 'p0'], ['+10 tahun', 'p4'], ['+20 tahun', 'p5']]) {
    const zoom = button(`Perbesar Future Look: ${label}`);
    await zoom.focus(); await page.keyboard.press('Enter');
    const modal = page.getByRole('dialog', { name: `Future Look: ${label}` });
    await modal.waitFor();
    assert.ok((await modal.locator(`.photo.${image}`).boundingBox()).width > (await zoom.boundingBox()).width);
    if (image === 'p5') await modal.screenshot({ path: join(evidence, 'future-look-zoom-320.png') });
    if (image === 'p5') await modal.getByRole('button', { name: 'Tutup dialog' }).tap();
    else await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    assert.equal(await zoom.evaluate(el => document.activeElement === el), true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Olive').tap(); assert.equal(await button('Olive').getAttribute('aria-pressed'), 'true');
  for (const [label, title] of [['Panduan ke barber →','Panduan 60:40 Side Part'], ['Lihat cara styling →','Short Comma Hair'], ['Panduan memilih frame →','Panduan memilih soft rectangle']]) {
    await button(label).first().tap(); await page.getByRole('dialog', { name: title }).waitFor();
    await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  }
  await button('☆ Simpan gaya').tap(); assert.equal(await button('★ Gaya tersimpan').getAttribute('aria-pressed'), 'true');
  await page.locator('.day-row input').first().check(); await page.getByText('1 dari 3 langkah ditandai.').waitFor();
  await page.locator('.day-row input').first().uncheck();
  await page.pdf({ path: join(evidence, 'sample-report.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  for (const route of ['/report', '/analysis', '/quiz']) { await page.goto(base + route); await page.getByRole('heading', { name: 'Mulai dengan foto.' }).waitFor(); }
  await link('Siapkan foto').click(); assert.equal(path(), '/upload'); await capture('upload');
  assert.equal(await input.isDisabled(), true);
  await permission.check();
  await input.focus();
  assert.notEqual(await page.locator('label[for="photo"]').evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  const chooser = page.waitForEvent('filechooser'); await page.locator('label[for="photo"]').click(); await chooser;
  await select(Buffer.from('invalid png')); await wait('Pilih file JPEG atau PNG yang valid.'); assert.equal(await preview.count(), 0);
  await page.screenshot({ path: join(evidence, 'error-390.png'), fullPage: true });
  const png = async color => Buffer.from((await page.evaluate(fill => {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d'); g.fillStyle = fill; g.fillRect(0, 0, 512, 512);
    return c.toDataURL('image/png').split(',')[1];
  }, color)), 'base64');
  await select(await png('#000000')); await wait('Foto terlalu gelap.');
  const blank = await png('#8fa5b4'); await select(blank); await preview.waitFor(); const t = Date.now(); await analyze();
  await wait('Tidak ada wajah terdeteksi.'); const coldMs = Date.now() - t;
  const retryAt = Date.now(); await check(); await wait('Tidak ada wajah terdeteksi.'); const recheckMs = Date.now() - retryAt;
  await page.screenshot({ path: join(evidence, 'analysis-error-390.png'), fullPage: true }); await link('Kembali ke foto').click();
  // Public-domain NASA fixture; no screenshot of people, no transfer.
  // Match the frozen baseline crop, not the uncropped source (face too small).
  const source = (await readFile('experiments/ai-feasibility/fixtures/astronaut.png')).toString('base64');
  const portrait = Buffer.from(await page.evaluate(async base64 => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], {type:'image/png'}));
    const c = document.createElement('canvas'); c.width = c.height = 640;
    c.getContext('2d').drawImage(image,130,25,220,220,0,0,640,640); image.close();
    return c.toDataURL('image/png').split(',')[1];
  }, source), 'base64');
  await select(portrait); await preview.waitFor();
  const selectedPixels = await preview.evaluate(el => el.toDataURL());
  await button('Lanjut ke kuis').click(); assert.equal(path(), '/quiz'); await capture('quiz');
  await page.setViewportSize({ width: 320, height: 844 });
  const pick=(key,value)=>page.locator(`input[name="${key}"][value="${value}"]`);
  const next=()=>page.locator('[data-next]').tap();
  await pick('head','Rambut terlihat').check(); await next();
  await pick('goals','Outfit').check(); await pick('styles','Formal').check(); await next();
  await pick('texture','Keriting').check(); await pick('length','Panjang').check(); await next();
  await page.setViewportSize({ width: 390, height: 844 });
  await next(); await next(); await pick('palette','Dingin').check(); await next();
  await pick('glasses','Harian').check(); await pick('frame','Persegi lembut').check(); await next();
  await pick('time','<5 menit').check(); await next(); await next(); assert.equal(path(), '/analysis'); await wait('Pemeriksaan selesai.'); await capture('analysis');
  const openReportContrast = await contrast(link('Buka laporan'));
  assert.ok(openReportContrast >= 4.5, `Buka laporan contrast: ${openReportContrast.toFixed(2)}:1`);
  await open(); assert.equal(path(), '/report');
  await page.getByRole('heading', { name: 'Laporan gaya Anda' }).waitFor({ timeout: 40_000 });

  await page.getByText('Estimasi warna belum tersedia', { exact: true }).waitFor();
  await page.getByText('Belum dapat dipastikan', { exact: true }).first().waitFor();
  assert.equal(await page.locator('#report-title').evaluate(el => el === document.activeElement), true);
  await page.getByText('Navy · Biru es · Beri', { exact: true }).first().waitFor();
  assert.equal(await page.locator('[data-category]').first().getAttribute('data-category'), 'outfit');
  assert.match(await page.locator('#outfit').innerText(), /blazer/i); assert.match(await page.locator('#hair').innerText(), /ikal/i); assert.match(await page.locator('#grooming').innerText(), /5 menit/);
  const report = page.locator('#report');
  const localPreviews = report.locator('canvas[role="img"]');
  assert.deepEqual(await localPreviews.evaluateAll(nodes => nodes.map(el => el.toDataURL())), [selectedPixels, selectedPixels]);
  assert.equal(await report.locator('#future figure').count(), 1);
  await capture('report');
  await report.locator('#future').screenshot({ path: join(evidence, 'future-390.png'), mask:[localPreviews] });
  assert.equal(await page.locator('.personal-report .photo, .personal-report .future-card button').count(), 0);
  await page.locator('.personal-report .mobile-report-nav').getByRole('link', { name: 'Rencana aksi' }).tap();
  await page.waitForURL('**/report#plan');
  await page.locator('.personal-report .mobile-report-nav a[aria-current="location"]').getByText('Rencana aksi', { exact: true }).waitFor();
  await page.locator('#plan input').first().check();
  await page.locator('#plan').getByText('1 dari 3 langkah ditandai.').waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => { window.print = () => { window.visoraTestPrint = true; }; });
  await page.getByRole('button', { name: 'Simpan PDF' }).click();
  assert.equal(await page.evaluate(() => window.visoraTestPrint), true);
  const pdfPath = join(evidence, 'report-fixture.pdf');
  const pdf = await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const pdfText = execFileSync('pdftotext', ['-enc','UTF-8',pdfPath, '-'], { encoding: 'utf8' });
  for (const text of ['Laporan gaya Anda', 'Estimasi warna belum tersedia', 'Navy · Biru es · Beri', 'Future Look', 'Tiga langkah pertama']) assert.ok(pdfText.includes(text), text);
  assert.doesNotMatch(pdfText, /Pratinjau|Pengukuran geometri|Pilih foto/);
  // Chromium emits image XObject dictionaries uncompressed, even when it compresses stream contents.
  assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype\s*\/Image\b/, 'PDF must not contain raster images');
  const pages = pdfText.split('\f').filter(page => page.trim());
  for (const [heading, content] of [
    ['Profil wajah & warna', 'Navy · Biru es · Beri'], ['Outfit untuk aktivitas Anda', 'Blazer'],
    ['Gaya rambut', 'Definisi ikal alami'], ['Kacamata & aksesori', 'Persegi lembut'],
    ['Rutinitas perawatan', 'Tanpa makeup'], ['Future Look', 'belum tersedia'], ['Tiga langkah pertama', 'Hari ini'],
  ]) {
    const page = pages.find(text => text.includes(heading))?.replace(/\s+/g, ' ');
    assert.ok(page?.includes(content), `PDF heading separated: ${heading}`);
  }
  const pdfPages = pages.length;
  assert.ok(pdfPages >= 1 && pdfPages <= 5);
  await button('Analisis ulang').click(); await wait('Pemeriksaan selesai.'); await open(); assert.equal(await page.locator('[data-category]').first().getAttribute('data-category'),'outfit');
  await link('Ubah preferensi').click(); await next(); await pick('goals','Outfit').uncheck(); await pick('goals','Rambut').check(); await page.locator('[data-review]').click(); await next(); assert.equal(path(),'/report'); assert.equal(await page.locator('[data-category]').first().getAttribute('data-category'),'hair');
  await page.goBack(); assert.equal(path(),'/quiz'); await page.goForward(); assert.equal(path(),'/report');
  await reset(); assert.equal(await report.count(), 0); assert.equal(await permission.isChecked(), false);
  await select(portrait); await preview.waitFor(); await analyze(); await open(); await page.getByText('Navy · Krem · Taupe', { exact: true }).first().waitFor(); await link('Mulai analisis').click();
  await permission.uncheck(); await wait('Sesi foto dikosongkan.');
  assert.equal(await input.isDisabled(), true);
  assert.equal(await report.count(), 0); assert.equal(await preview.count(), 0); assert.equal(await input.evaluate(el => el.files.length), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  const multi = Buffer.from(await page.evaluate(async base64 => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], {type:'image/png'}));
    const c = document.createElement('canvas'); c.width = 1280; c.height = 640;
    const g = c.getContext('2d'); g.drawImage(image,0,0); g.drawImage(image,640,0); image.close();
    return c.toDataURL('image/png').split(',')[1];
  }, portrait.toString('base64')), 'base64');
  await select(multi); await preview.waitFor();
  assert.deepEqual(await preview.evaluate(el => [el.width,el.height]), [640,320]);
  await analyze();
  await wait('Lebih dari satu wajah terdeteksi.'); assert.equal(await report.count(), 0);
  await check(); await reset();
  assert.equal(await preview.count(), 0); assert.equal(await input.evaluate(el => el.files.length), 0);
  assert.deepEqual(await storage(), [0,0,'',0,0,0]);
  await context.route('**/generated/models/mesh/model.json', async route => {
    // Hold one local asset briefly to exercise a real pending state with synthetic pixels only.
    await new Promise(resolve => setTimeout(resolve, 1200)); await route.continue();
  }, { times: 1 });
  await select(blank); await preview.waitFor(); await analyze(); await wait('Memeriksa wajah di perangkat…');
  assert.equal(await button('Mulai pemeriksaan').isDisabled(), true);
  await page.screenshot({ path: join(evidence, 'loading-390.png'), fullPage: true });
  await wait('Tidak ada wajah terdeteksi.');
  await reset();
  await context.route('**/generated/models/mesh/model.json', route => route.abort(), { times: 1 });
  await select(blank); await preview.waitFor(); await analyze();
  await wait('Pemeriksaan wajah gagal di perangkat ini.');
  await check(); await wait('Tidak ada wajah terdeteksi.'); await reset();
  await select(portrait); await preview.waitFor(); await analyze(); await open();
  await page.reload(); await page.getByRole('heading', { level: 1 }).waitFor();
  assert.equal(await preview.count(), 0); assert.equal(await report.count(), 0); assert.deepEqual(await storage(), [0,0,'',0,0,0]);
  await link('Siapkan foto').click(); assert.equal(await input.isDisabled(), true);
  await page.goto(`${base}/uat/synthetic`);
  assert.equal(await page.getByRole('button', { name: 'Jalankan fixture sintetis' }).count(), 0);
  assert.equal((await page.request.post(`${base}/api/analysis/fixture`, { headers: { 'x-visora-fixture': 'synthetic' } })).status(), 404);
  assert.deepEqual(denied, []); assert.deepEqual(errors, []); assert.equal(modelSources.size, 4);
  const evidenceData = { browser: browser.version(), firstRenderMs, coldMs, recheckMs, results, reportWidths: results.filter(x=>x.page==='report').map(x=>x.width), openReportContrast, localPreviews: 2, pdfBytes: pdf.length, pdfPages, pdfRasterImages: 0, modelSources: [...modelSources], denied, errors, storageAfterReload: await storage() };
  await writeFile(join(evidence, 'browser-results.json'), JSON.stringify(evidenceData, null, 2)); console.log(evidenceData);
} finally { await browser.close(); }
