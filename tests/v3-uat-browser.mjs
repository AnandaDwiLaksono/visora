// Synthetic-only Studio V3 product UAT. Never loads .env or a gateway transport.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer as reservePort} from 'node:net';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {visoraConfig} from '../vite.config.ts';
import {visionModel} from '../backend/provider.ts';
import {imageModel} from '../backend/image-provider.ts';
import {fixturePng} from '../backend/fixture.ts';
import {localGuide} from '../src/local-guide.ts';
import {examples} from '../src/studio-examples.ts';

const before = process.argv.includes('--before');
const serve = process.argv.includes('--serve');
assert.ok(!process.argv.includes('--live'),'This harness never supports live inference');
const dir = resolve(process.argv.find(s => s.startsWith('--output='))?.slice(9) ?? 'artifacts/studio-v3/uat-review');
const widths = [1440, 1024, 768, 390, 320];
const audit = [];
let visuals;
let hold = '';
let failImage = false;
const prompts=[];
const mock = async (target, init) => {
  const body = JSON.parse(init.body);
  if (String(target).endsWith('/chat/completions')) {
    assert.equal(body.model, visionModel);
    audit.push('vision');
    if (hold === 'vision') await new Promise(r => setTimeout(r, 1300));
    const {profile, evidence} = JSON.parse(body.messages[1].content[0].text);
    const guide = localGuide(profile, evidence);
    if(!before&&profile.gender==='Pria'&&guide.heads[0])guide.heads[0].action='keep';
    return Response.json({model: visionModel, choices: [{finish_reason: 'stop', message: {content: JSON.stringify(guide)}}]});
  }
  assert.equal(body.model, imageModel);
  prompts.push(body.prompt);
  const full=body.prompt.includes('Full length');
  audit.push(full ? 'full' : body.prompt.match(/imagined \+\d+ years/)?.[0] ?? 'detail');
  if (hold === 'image') await new Promise(r => setTimeout(r, 1200));
  if (failImage) return new Response(null, {status: 503});
  return Response.json({model: imageModel, data: [{b64_json: visuals?.[full?'full':'portrait'][prompts.length%16] ?? fixturePng(320, () => [70, prompts.length%256, 140]).split(',')[1]}]});
};
const nativeFetch = globalThis.fetch;
globalThis.fetch = () => { throw Error('Server network disabled'); };
const config = visoraConfig(undefined, undefined, undefined, undefined, mock)({command: 'serve', mode: 'development'});
const port = serve ? 4314 : await new Promise((resolve, reject) => {
  const socket = reservePort().once('error', reject).listen(0, '127.0.0.1', () => {
    const {port} = socket.address(); socket.close(() => resolve(port));
  });
});
const server = await createServer({...config, configFile: false, server: {...config.server, host: '127.0.0.1', port, strictPort: true, hmr: false}});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
console.log(origin, dir);

if (!serve) {
  const stage = before ? 'before' : 'after';
  await mkdir(`${dir}/${stage}`, {recursive: true});
  const browser = await chromium.launch({channel: 'chrome', args: ['--disable-background-networking']});
  const errors = [], shots = [];
  const runs = [];
  try {
    for (const width of widths) {
      audit.length = 0;
      const sampleId=before||width===1440||width===320?'A':width===1024?'C':'D';
      const profile=examples[sampleId];
      const headLabel=sampleId==='D'?'Hijab':'Hairstyle';
      const touch = width <= 768;
      const page = await browser.newPage({viewport: {width, height: 940}, isMobile: touch, hasTouch: touch});
      page.setDefaultTimeout(17000);
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => {
        const req = route.request(), url = new URL(req.url());
        if (url.protocol === 'blob:' || (url.origin === origin && (req.method() === 'GET' || url.pathname === '/_visora/studio-v3'))) return route.continue();
        errors.push(`Unexpected browser request: ${req.method()} ${url.origin}${url.pathname}`);
        return route.abort();
      });
      const click = loc => touch ? loc.tap() : loc.click();
      const text = (name) => page.getByRole('button', {name, exact: true});
      const shot = async name => {
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].filter(img => img.getClientRects().length).map(async img => { img.loading='eager'; await img.decode(); }));
        });
        const actual = await page.evaluate(() => document.documentElement.scrollWidth);
        if (!before) assert.ok(actual <= width, `${name} at ${width}: overflow (${actual})`);
        await page.screenshot({path: `${dir}/${stage}/${width}-${name}.png`, fullPage: true, animations: 'disabled'});
        shots.push({width, name, scrollWidth: actual});
      };
      await page.goto(origin);
      if (!before) for (const id of ['features','how','examples','faq']) assert.equal(await page.locator(`#${id}`).count(), 1, id);
      await shot('landing');
      if (before) await page.goto(`${origin}/sample-report?profile=A`);
      else {await click(page.locator(`.home-profiles a[href$='=${sampleId}']`));await page.waitForURL(`**/sample-report?profile=${sampleId}`);}
      await shot('sample');
      await page.goto(`${origin}/upload`);
      const png = await page.evaluate(async id => {
        const img = new Image(); img.src = '/studio-models.webp'; await img.decode();
        const c = document.createElement('canvas'); c.width = c.height = 640;
        const g = c.getContext('2d', {alpha: false});
        if(id==='A'){
          g.translate(320,320); g.rotate(-4*Math.PI/180); g.translate(-320,-320);
          g.drawImage(img,-16*640/386,-16*640/386,img.width*640/386,img.height*640/386);
        }else{
          c.width=c.height=836;g.scale(2,2);g.fillStyle='#eeeae4';g.fillRect(0,0,418,418);
          g.translate(209,209);g.rotate(12*Math.PI/180);g.translate(-209,-209);
          g.drawImage(img,id==='D'?836:418,0,418,418,0,0,418,418);
        }
        return c.toDataURL().split(',')[1];
      },sampleId);
      if(!before&&width===1440)await writeFile(`${dir}/after/synthetic-face.png`,Buffer.from(png,'base64'));
      if(!before)visuals=await page.evaluate(async id=>{
        const img=new Image(); img.src='/studio-models.webp'; await img.decode();
        const c=document.createElement('canvas'),g=c.getContext('2d',{alpha:false});
        const sw=img.width/3,x=sw*(id==='A'?0:id==='C'?1:2);
        return Object.fromEntries(['portrait','full'].map(type=>[type,Array.from({length:16},(_,i)=>{
          const h=type==='full'?img.height/2:sw*1.45;
          c.width=360;c.height=type==='full'?540:520;
          g.drawImage(img,x,type==='full'?img.height-h:0,sw,h,0,0,c.width,c.height);
          g.fillStyle=`rgb(${i*16},80,120)`;g.fillRect(0,0,1,1);
          return c.toDataURL().split(',')[1];
        })]));
      },sampleId);
      await shot('upload-empty');
      if (before) await page.locator('#photo-permission').check();
      else {
        assert.equal(await page.locator('#photo-permission').count(), 0);
        if(width===1440){
          await page.locator('#photo').focus();
          const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.keyboard.press('Enter')]);
          assert.equal(await chooser.element().getAttribute('id'),'photo');
        }
      }
      async function drop(selector, value) {
        await page.locator(selector).evaluate((el, data) => {
          const transfer = new DataTransfer();
          transfer.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'synthetic.png', {type:'image/png'}));
          for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));
        }, value);
      }
      if (!before && width === 1440) {
        await drop('label[for=photo]', btoa('invalid'));
        await page.locator('[data-tone=error]').waitFor();
        await drop('label[for=photo]', png);
      } else await page.locator('#photo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      await page.locator('.preview').waitFor();
      if (!before) {
        await click(page.locator('.body-reference summary'));
        await drop('label[for=body-photo]', png);
        await page.locator('.body-preview').waitFor();
      }
      await shot('upload-ready');
      const next = () => click(page.locator('[data-next]'));
      async function intake(repeat=false) {
      if(repeat){await page.locator('#photo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await page.locator('.preview').waitFor();}
      await click(page.getByRole('button',{name:/Lanjut ke kuis/}));
      await page.locator(`[name=gender][value=${profile.gender}]`).check();
      if (!before&&!repeat) {
        await page.locator('[name=age]').fill('17'); await next();
        assert.match(await page.getByRole('alert').innerText(), /18/); assert.deepEqual(audit, []);
      }
      await page.locator('[name=age]').fill(String(profile.age));
      if(profile.hijab)await page.locator('[name=hijab]').selectOption(profile.hijab);
      if(!repeat)await shot('quiz-profile'); await next();
      if(sampleId==='D')await page.locator('[name=coverage]').selectOption(profile.coverage);
      else{
        await page.locator(`[name=length][value=${profile.length}]`).check();
        await page.locator(`[name=texture][value=${profile.texture}]`).check();
      }
      await page.locator('[name=glasses]').selectOption('Setiap hari');
      if (!before) assert.equal(await page.locator('[name=beard]').count(), 0);
      if(!repeat)await shot('quiz-traits'); await next();
      await page.locator('[name=job]').selectOption(profile.job);
      await page.locator('[name=dress]').selectOption(profile.dress);
      if(!repeat)await shot('quiz-routine');
      }
      await intake();
      assert.deepEqual(audit, [], 'must not dispatch before active consent');
      if (before) {
        await next(); await text('Buat panduan AI').waitFor({timeout:48000}); await shot('consent');
        await page.locator('#ai-consent').check(); await click(text('Buat panduan AI'));
      } else {
        assert.ok(await text('Mulai Analisis AI').isDisabled());
        assert.equal(await page.locator('#ai-consent').isChecked(), false);
        hold='vision';
        await page.locator('#ai-consent').check(); await shot('consent'); await click(text('Mulai Analisis AI'));
        await page.waitForURL('**/analysis'); await shot('analysis');
        await page.getByRole('heading',{name:'Merangkai gaya untukmu.'}).waitFor();
        await shot('analysis-ai');hold='';
      }
      await page.locator('#glow[data-active=true]').waitFor({timeout:48000});
      if (before) {
        await page.locator('[data-slot=glow] [data-visual=consent]').check();
        await click(page.locator('[data-slot=glow] [data-visual=generate]'));
      }
      const outputs = id => page.locator(`#${id} .studio-visual .enlarge img`);
      await (before ? page.locator('#glow img').first() : outputs('glow').first()).waitFor(); await shot('report-glow');
      const open = async name => {
        const menu = page.locator('.report-menu');
        if (!before && touch && !await menu.isVisible()) await click(page.locator('.toc-toggle'));
        await click(menu.getByRole('button',{name,exact:true}));
      };
      if (before) continue;
      assert.deepEqual(audit, ['vision','full']);
      for (const [name,id,number] of [[headLabel,'head',3],['Kacamata & Aksesori','eyewear',4],['Outfit','outfit',5],['Future Look','future',7]]) {
        await open(name);
        await outputs(id).nth(number === 7 ? 1 : 0).waitFor();
        assert.equal(audit.length, number);
        if(id==='head'&&profile.gender==='Pria')assert.ok((await page.locator('#head').innerText()).includes('Yang sudah cocok'));
        await shot(`report-${id}`);
      }
      for(const [name,key] of [['Ringkasan','summary'],['Wajah & Warna','face'],['Grooming','grooming'],['Glow Up Plan','plan']]){await open(name);await shot(`report-${key}`);}
      await open('Full Glow Up');
      assert.equal(audit.length, 7, 'revisiting must not dispatch');
      const alternatives = page.locator('#glow .variations button');
      assert.equal(await alternatives.count(), 3);
      await click(alternatives.nth(1));
      await outputs('glow').first().waitFor();
      assert.equal(audit.length, 8, 'alternative dispatches once');
      const selected = await page.locator('#glow h3').first().innerText();
      assert.ok(prompts.at(-1).includes(selected),'selected title must also reach image prompt');
      if (width === 1440) {
        const pdf = `${dir}/after/selected.pdf`;
        const data = await page.pdf({path:pdf,format:'A4',printBackground:true});
        assert.doesNotMatch(data.toString('latin1'), /\/Subtype\s*\/Image\b/);
        const pdfText = execFileSync('pdftotext',['-enc','UTF-8',pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
        for (const label of ['Ringkasan','Full Glow Up','Glow Up Plan',selected]) assert.ok(pdfText.includes(label),label);
        await writeFile(`${dir}/after/selected.txt`,pdfText);
      }
      assert.equal(await page.locator('#ai-consent, [data-visual=consent], [data-visual=generate]').count(),0);
      await click(text('Reset sesi')); await page.waitForURL('**/upload');
      assert.equal(await page.locator('.preview').count(),0);
      runs.push({width,profile:sampleId,automatic:[...audit],selected});
      if(width===1440){
        await intake(true);const count=audit.length;
        await click(text('Gunakan panduan lokal'));await page.waitForURL('**/report');
        assert.equal(audit.length,count,'local fallback invoked mock transport');await shot('report-local');
        await click(text('Reset sesi'));await intake(true);hold='vision';
        await page.locator('#ai-consent').check();await click(text('Mulai Analisis AI'));
        await text('Batalkan AI, lihat panduan lokal').waitFor();
        await click(text('Batalkan AI, lihat panduan lokal'));await page.waitForURL('**/report');
        await page.waitForTimeout(1500);hold='';
        assert.equal(await page.locator('[data-slot=glow]').count(),0,'late vision changed local report');
        assert.ok(audit.slice(count).every(call=>call==='vision'),'cancelled vision dispatched an image');
        await click(text('Reset sesi'));await intake(true);hold='image';
        await page.locator('#ai-consent').check();await click(text('Mulai Analisis AI'));
        await page.locator('#glow [data-visual=cancel]').waitFor();await shot('report-loading');
        await click(page.locator('#glow [data-visual=cancel]'));
        await page.locator('#glow [data-state=cancelled]').waitFor();await shot('report-cancelled');
        await page.waitForTimeout(1500);hold='';failImage=true;
        await open('Hairstyle');await page.locator('#head [data-state=failed]').waitFor();await shot('report-error');
        const tried=audit.length;await open('Full Glow Up');await open('Hairstyle');
        assert.equal(audit.length,tried,'revisit must not retry failure or cancellation');
        failImage=false;await click(text('Reset sesi'));
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    await writeFile(`${dir}/${stage}/manifest.json`, JSON.stringify({shots, externalRequests: errors, runs},null,2));
    console.log(`${stage}: ${shots.length} screenshots; no external requests`);
  } finally {
    await browser.close(); await server.close(); globalThis.fetch = nativeFetch;
  }
}
