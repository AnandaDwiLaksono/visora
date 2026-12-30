import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = 'artifacts/visora-mvp33/benchmark-04B';
const dir = `${root}/browser/d025-refinement`;
await mkdir(dir, { recursive: true });
const face = await readFile('artifacts/visora-mvp33/benchmark-01/input.png');
const body = await readFile(`${root}/input-body.png`);
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ channel: process.env.VISORA_BROWSER || 'chrome', args: ['--disable-background-networking'] });
try {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [], egress = [];
  await context.route('**/*', route => {
    const r = route.request();
    if (new URL(r.url()).origin !== origin || r.method() !== 'GET' || r.postData()) { egress.push(r.method()); return route.abort(); }
    // Isolate the outfit flow. The existing browser suite runs real TF.js.
    if (new URL(r.url()).pathname === '/generated/vision/worker.js') return route.fulfill({ contentType: 'application/javascript', body: `self.onmessage=({data})=>{data.bitmap.close();postMessage({measurements:null,estimates:{shape:null,lighting:'unverified'}})}` });
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const link = name => page.getByRole('link', { name, exact: true }).first();
  const select = (input, buffer) => input.setInputFiles({ name: 'fictional.png', mimeType: 'image/png', buffer });
  await page.goto(`${origin}/upload`);
  const upload = async () => {
    await page.locator('#photo-permission').check();
    await select(page.locator('#photo'), face);
    await page.getByRole('img', { name: 'Pratinjau foto terpilih' }).waitFor();
  };
  const analyze = async () => { await button('Analisis tanpa kuis').tap(); await link('Buka laporan').click(); };
  await upload();
  await analyze();
  const card = page.locator('#outfit .full-outfit');
  await card.getByText('Foto wajah saja', { exact: true }).waitFor();
  assert.equal(await card.locator('img').count(), 0);
  const navigation = [];
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); return document.fonts.ready; });
    const nav = page.locator('.mobile-report-nav');
    const target = nav.getByRole('link', { name: 'Outfit', exact: true });
    const geometry = () => page.evaluate(() => {
      const rect = sel => document.querySelector(sel).getBoundingClientRect();
      const { bottom: header } = rect('.nav');
      const { top: tabsTop, bottom: tabsBottom } = rect('.mobile-report-nav');
      const { top: heading } = rect(`${location.hash} h2`);
      return { header, tabsTop, tabsBottom, heading };
    });
    await target.tap();
    await nav.locator('a[href="#outfit"][aria-current="location"]').waitFor();
    const touch = await geometry();
    assert(touch.header === touch.tabsTop && touch.heading >= touch.tabsBottom && touch.heading < 220, `touch overlap ${width}: ${JSON.stringify(touch)}`);
    await page.screenshot({ path: `${dir}/navigation-touch-${width}.png` });
    const hair = nav.getByRole('link', { name: 'Gaya rambut', exact: true });
    await nav.getByRole('link', { name: 'Profil wajah & warna', exact: true }).focus();
    await page.keyboard.press('Tab');
    assert.equal(await hair.evaluate(el => document.activeElement === el && el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid'), true);
    assert(await hair.evaluate(el => {
      const link = el.getBoundingClientRect(), tabs = el.parentElement.getBoundingClientRect();
      return link.left >= tabs.left && link.right <= tabs.right;
    }), `keyboard focus clipped ${width}`);
    await page.screenshot({ path: `${dir}/navigation-focus-${width}.png` });
    await page.keyboard.press('Enter');
    await nav.locator('a[href="#hair"][aria-current="location"]').waitFor();
    const keyboard = await geometry();
    assert(keyboard.header === keyboard.tabsTop && keyboard.heading >= keyboard.tabsBottom && keyboard.heading < 220, `keyboard overlap ${width}: ${JSON.stringify(keyboard)}`);
    await page.screenshot({ path: `${dir}/navigation-keyboard-${width}.png` });
    navigation.push({ width, touch, keyboard });
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const result of navigation) {
    const { width, touch, keyboard } = result;
    await page.setViewportSize({ width, height: 900 });
    const nav = page.locator('.mobile-report-nav');
    for (const [id, expected] of [['outfit', touch.heading], ['hair', keyboard.heading]]) {
      await nav.locator(`a[href="#${id}"]`).tap();
      await page.waitForFunction(([id, expected]) => {
        const top = document.querySelector(`#${id} h2`).getBoundingClientRect().top;
        return location.hash === `#${id}` && Math.abs(top - expected) < 1;
      }, [id, expected]);
      const gap = await page.evaluate(id => document.querySelector(`#${id} h2`).getBoundingClientRect().top - document.querySelector('.mobile-report-nav').getBoundingClientRect().bottom, id);
      assert(gap >= 0, `smooth scroll overlap: ${id} ${width}`);
      result[`smoothGap-${id}`] = gap;
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  console.log(JSON.stringify({ navigation }));
  assert.equal(await card.getByRole('status').textContent(), 'Fallback lokal. Rekomendasi disusun di perangkat Anda, tanpa visual AI.');
  assert.equal(await card.locator('.outfit-palette li span[aria-hidden="true"]').count(), 3);
  assert.match(await card.innerText(), /Aksesori\n/);
  assert.doesNotMatch(await card.innerText(), /Aksesori 1/);
  assert.equal((await card.innerText()).split('Potongan lurus dengan ruang gerak').length, 2);
  assert.deepEqual(await card.locator('.outfit-palette li').evaluateAll(items => items.map(el => [el.textContent.trim(), el.querySelector('span').style.backgroundColor])), [['Navy', 'rgb(52, 67, 102)'], ['Taupe', 'rgb(130, 117, 105)'], ['Stone', 'rgb(222, 215, 202)']]);

  const capture = async (name, selection) => {
    for (const width of [1440,1024,768,390,320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${name} ${width}`);
      const box = await selection.boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= width + 1, `${name} card ${width}`);
      if (name === 'face-only' || name === 'body-reference') assert.equal(await selection.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1);
      // Element screenshots can scroll tall cards under sticky chrome. The release CSP blocks injected stylesheets.
      const chrome = page.locator('.nav, .mobile-report-nav');
      await chrome.evaluateAll(elements => elements.forEach(el => { el.style.visibility = 'hidden'; }));
      try { await selection.screenshot({ path: `${dir}/${name}-${width}.png`, animations: 'disabled' }); }
      finally { await chrome.evaluateAll(elements => elements.forEach(el => { el.style.removeProperty('visibility'); })); }
      if ((name === 'face-only' || name === 'body-reference') && (width === 1440 || width === 390)) {
        // Full-page evidence keeps the sticky report navigation away from the card.
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: `${dir}/${name}-page-${width}.png`, fullPage: true, animations: 'disabled' });
      }
    }
  };
  await capture('face-only', card);
  await page.goto(`${origin}/upload`); await upload();
  await page.locator('.body-reference summary').tap();
  const consent = page.getByRole('checkbox', { name: /Izinkan penggunaan lokal foto seluruh tubuh/ });
  const bodyInput = page.locator('#body-photo');
  const bodyPreview = page.getByRole('img', { name: 'Pratinjau foto seluruh tubuh' });
  assert(await bodyInput.isDisabled());
  await select(bodyInput, body); assert.equal(await bodyPreview.count(), 0);
  await consent.check(); await select(bodyInput, Buffer.from('invalid'));
  await page.getByText(/dapat lanjut dengan foto wajah saja/).waitFor();
  await select(bodyInput, body); await bodyPreview.waitFor();
  await consent.uncheck(); assert(await bodyInput.isDisabled()); await bodyPreview.waitFor({ state: 'detached' });
  await consent.check(); await select(bodyInput, body); await bodyPreview.waitFor();
  await page.getByText('Foto seluruh tubuh terpilih. Referensi tersedia di perangkat ini.').waitFor();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('Ganti foto seluruh tubuh', { exact: true }).tap()]);
  await chooser.setFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: body }); await bodyPreview.waitFor();
  assert.deepEqual(await bodyPreview.evaluate(el => [el.width, el.height, getComputedStyle(el).objectFit]), [427, 640, 'contain']);
  await button('Hapus foto seluruh tubuh').tap(); assert(await bodyInput.isDisabled());
  await consent.check(); await select(bodyInput, body); await bodyPreview.waitFor();
  await capture('body-consent', page.locator('.body-reference'));
  await button('Lanjut ke kuis').tap();
  await page.getByRole('radio', { name: /Susun outfit/ }).check(); await button('Lanjut').tap();
  for (let i = 0; i < 5; i++) await button('Lewati').tap();
  await page.getByRole('radio', { name: /^Luar ruang/ }).check(); await button('Lanjut').tap();
  const profile = page.locator('.outfit-profile');
  const fit = profile.getByLabel('Preferensi potongan');
  await fit.selectOption('relaxed');
  await profile.getByText('Tambahkan ukuran pakaian dan tubuh').tap();
  await profile.getByLabel('Ukuran pakaian biasa').selectOption('XL');
  const height = profile.getByLabel('Tinggi badan (cm)');
  await height.fill('12'); await profile.getByRole('alert').waitFor(); await height.fill('');
  await profile.getByLabel('Preferensi sepatu').selectOption('boots');
  await profile.locator('summary').first().focus(); await page.keyboard.press('Enter');
  assert.equal(await profile.evaluate(el => el.open), false);
  await page.keyboard.press('Enter'); assert.equal(await fit.inputValue(), 'relaxed');
  await button('Kembali').tap(); assert(await page.getByRole('radio', { name: /^Luar ruang/ }).isChecked());
  await button('Lewati').tap(); assert.equal(await fit.inputValue(), 'relaxed');
  assert.equal(await profile.getByLabel('Ukuran pakaian biasa').inputValue(), 'XL');
  await capture('profile', profile);
  await button('Selesai dengan jawaban ini').tap();
  if (new URL(page.url()).pathname === '/analysis') await link('Buka laporan').click();
  await card.getByText('Foto wajah + referensi tubuh lokal', { exact: true }).waitFor();
  for (const text of ['Atasan','Luaran','Bawahan','Sepatu','Aksesori','Boots','Fit: relaxed']) await card.getByText(text, { exact: true }).waitFor();
  assert.match(await card.innerText(), /kargo/);
  assert.equal(await card.locator('img').count(), 0);
  await capture('body-reference', card);
  await button('Analisis ulang').tap(); await link('Buka laporan').click();
  await card.getByText('Foto wajah + referensi tubuh lokal', { exact: true }).waitFor();
  await button('Reset sesi').tap(); await upload();
  await page.locator('.body-reference summary').tap(); assert(await bodyInput.isDisabled());
  await consent.check(); await select(bodyInput, body); await bodyPreview.waitFor();
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.getByRole('img', { name: 'Pratinjau foto terpilih' }).waitFor({ state: 'detached' });
  assert.equal(await bodyPreview.count(), 0);
  assert.deepEqual(errors, []); assert.deepEqual(egress, []);
  const result = { verdict: 'PASS_LOCAL_ONLY', browser: browser.version(), widths: [1440,1024,768,390,320], modes: ['face-only','body-reference'], navigation, worker: 'stub (real TF.js covered in tests/browser.mjs)', egress, errors };
  await writeFile(`${dir}/results.json`, JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
} finally { await browser.close(); await server.close(); }
