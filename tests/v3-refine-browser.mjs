// Offline replay of the archived synthetic run in the live-mode UI. Mock transport only: no inference, no network.
// Needs the local evidence folder, passed explicitly: node tests/v3-refine-browser.mjs artifacts/studio-v3/live-<id>
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {visoraConfig} from '../vite.config.ts';
import {visionModel} from '../backend/provider.ts';
import {imageModel} from '../backend/image-provider.ts';
import {examples} from '../src/studio-examples.ts';

const source=process.argv[2];assert.ok(source,'evidence folder required');
const dir=`artifacts/studio-v3/refine-${randomUUID()}`;
await mkdir(dir,{recursive:true});console.log(dir);
globalThis.fetch=()=>{throw Error('Server network disabled');};

let current,calls=[],prompts=[],hold;
const mock=async(target,init)=>{
  const body=JSON.parse(init.body);
  if(String(target).endsWith('/chat/completions')){
    calls.push('vision');
    const guide=JSON.parse(await readFile(`tests/fixtures/studio-v3-${current}.json`,'utf8'));
    // Synthetic variation of the archived man guide, only to exercise the keep/change states.
    if(current==='man'){guide.eyewear.action='keep';guide.heads.forEach(h=>h.action='change');}
    return Response.json({model:visionModel,choices:[{finish_reason:'stop',message:{content:JSON.stringify(guide)}}]});
  }
  calls.push('image');prompts.push({id:current,prompt:body.prompt});
  if(hold)await hold();
  // Always the archived picture, so a second request is a duplicate and must surface as "failed".
  return Response.json({model:imageModel,data:[{b64_json:(await readFile(`${source}/${current}-glow-up.png`)).toString('base64')}]});
};
const cfg=visoraConfig(undefined,undefined,undefined,undefined,undefined,{AI_API_KEY:'visora-offline-placeholder',AI_APPROVED_MODELS:visionModel},mock)({command:'serve',mode:'ai'});
const server=await createServer({...cfg,configFile:false,server:{...cfg.server,host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','zod']}});
const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
const errors=[],shots=[];
try{
  await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  for(const [id,profile,width] of [['man',examples.A,1440],['man',examples.A,320],['hijab',examples.D,390],['hijab',examples.D,1024],['man',examples.A,768]]){
    current=id;
    const touch=width<=768;
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:touch,isMobile:touch});
    page.setDefaultTimeout(45000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const uri=new URL(r.request().url());
      if(uri.protocol!=='blob:'&&uri.origin!==origin){errors.push('external request');return r.abort();}
      return r.continue();
    });
    const click=l=>touch?l.tap():l.click();
    const button=name=>page.getByRole('button',{name,exact:true});
    const tab=name=>click(page.locator('.report-menu button').filter({hasText:name}));
    const shot=async name=>{
      await page.evaluate(()=>document.fonts.ready);
      const clipped=await page.evaluate(()=>[...document.querySelectorAll('button,h1,h2,h3,h4,label')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3).map(el=>el.innerText));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width,`${id} ${width} ${name} overflows`);
      assert.deepEqual(clipped,[],`${id} ${width} ${name} clipped`);
      const file=`${id}-${width}-${name}.png`;await page.screenshot({path:`${dir}/${file}`,fullPage:true});shots.push(file);
    };
    await page.goto(origin+'/upload',{waitUntil:'domcontentloaded'});
    await page.locator('#photo-permission').check();
    await page.locator('#photo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:await readFile(`${source}/${id}-reference.png`)});
    await click(page.getByRole('button',{name:/Lanjut ke kuis/}));
    async function answer(key){
      const value=profile[key];if(value===undefined)return;
      const field=page.locator(`[name="${key}"]`);await field.first().waitFor({state:'attached'});
      const type=await field.first().evaluate(el=>el.type);
      if(type==='radio')await click(page.locator(`[name="${key}"][value="${value}"]`).locator('..'));
      else if(type==='select-one')await field.selectOption(value);else await field.fill(String(value));
    }
    const next=()=>click(page.locator('[data-next]'));
    for(const key of ['gender','age','hijab','height','weight'])await answer(key);
    await next();
    for(const key of ['length','density','texture','coverage','glasses','beard','makeup'])await answer(key);
    await next();
    for(const key of ['job','environment','dress','activity','time','limits'])await answer(key);
    await next();
    await button('Buat panduan AI').waitFor();
    assert.match(await page.locator('.ai-consent').innerText(),/sementara di memori[\s\S]*penyedia/);
    await shot('consent');
    await page.locator('#ai-consent').check();await click(button('Buat panduan AI'));
    const panel=page.locator('[data-slot=glow]'),control=name=>panel.locator(`[data-visual=${name}]`);
    await panel.waitFor();
    // Before generation: one explicit state, no repeated reference photo.
    assert.equal(await control('state').getAttribute('data-state'),'empty');
    assert.equal(await panel.locator('canvas:visible').count(),0);
    assert.equal(await page.locator('aside canvas').count(),0);
    assert.equal(await control('generate').innerText(),'Buat Full Glow Up');
    await shot('glow-empty');
    let release;const held=new Promise(started=>{hold=()=>new Promise(r=>{release=r;started();});});
    await control('consent').check();await click(control('generate'));await held;
    assert.equal(await control('state').getAttribute('data-state'),'busy');
    await shot('glow-busy');
    hold=undefined;release();
    await control('review').waitFor();
    assert.equal(await panel.getAttribute('data-layout'),'result');
    const before=await panel.locator('.sv-pair canvas').boundingBox(),after=await control('output').boundingBox();
    assert.ok(after.width>before.width*1.5,'result is the focus');
    assert.equal(await panel.locator('[data-visual=slider]').count(),0);
    await shot('glow-result');
    // Palette follows the selected look.
    const colours=()=>page.locator('#glow .guide-colors strong').allInnerTexts();
    const first=await colours(),looks=page.locator('#glow .variations').last().locator('button');
    await click(looks.nth(1));
    assert.notDeepEqual(await colours(),first);
    assert.equal(await control('state').getAttribute('data-state'),'empty','another look has no picture yet');
    await click(looks.first());
    await click(control('reject'));
    assert.equal(await control('state').getAttribute('data-state'),'rejected');
    assert.equal(await control('generate').innerText(),'Coba buat lagi');
    await shot('glow-rejected');
    await tab(/^(Rambut|Hijab)$/);
    const head=page.locator('[data-slot=head]');
    assert.equal(await head.locator('[data-visual=generate]').innerText(),id==='hijab'?'Simulasikan hijab ini':'Simulasikan rambut ini');
    await head.locator('[data-visual=consent]').check();await click(head.locator('[data-visual=generate]'));
    await head.locator('[data-visual=state][data-state=failed]').waitFor();
    assert.equal(await page.getByRole('alert').count(),1,'one failure message');
    await shot('head-failed');
    await tab('Kacamata');
    if(id==='man'){
      assert.equal(await page.locator('[data-slot=eyewear]').count(),0,'kept frame needs no simulation');
      assert.match(await page.locator('#eyewear').innerText(),/Pertahankan/);
    }else assert.equal(await page.locator('[data-slot=eyewear] [data-visual=generate]').innerText(),'Coba bingkai ini');
    await shot('eyewear');
    await tab('Outfit');
    assert.equal(await page.locator('[data-slot=outfit] [data-visual=generate]').innerText(),'Lihat paduan ini dipakai');
    await shot('outfit');
    await tab('Wajah');await shot('face');
    const pdf=`${dir}/${id}-${width}.pdf`;await page.pdf({path:pdf,format:'A4',printBackground:true});
    const text=execFileSync('pdftotext',['-enc','UTF-8','-layout',pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
    for(const word of ['Ringkasan','Your Glow Up Look','Wajah & warna','Outfit','Warna untuk dieksplorasi','Ciri visual'])assert.ok(text.toLowerCase().includes(word.toLowerCase()),`PDF ${word}`);
    assert.doesNotMatch(text,/Reset sesi|Coba buat lagi|Gagal dibuat|Belum dibuat/);
    await click(button('Reset sesi'));await page.close();console.log(id,width,'OK');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',shots.length,'screenshots;',calls.length,'mock calls');
}finally{
  await writeFile(`${dir}/results.json`,JSON.stringify({offline:true,calls,errors,shots,prompts},null,2));
  await browser.close();await server.close();
}
