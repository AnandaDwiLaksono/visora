// Three fictional adult profiles from the tracked synthetic portrait sheet. Reproducible from a fresh checkout.
// Default: mock transport, no network. --live: real gateway, at most 3 x (1 Vision + 1 Image + 1 Vision match) = 9 requests, no retries.
// Run `npm run assets` first. Live needs explicit approval: node --env-file=.env tests/v3-ai-browser.mjs --live
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {visoraConfig} from '../vite.config.ts';
import {aiConfig,visionModel} from '../backend/provider.ts';
import {imageModel} from '../backend/image-provider.ts';
import {fixturePng} from '../backend/fixture.ts';
import {matchVisual} from '../backend/visual-match.ts';
import {localGuide} from '../src/local-guide.ts';
import {examples} from '../src/studio-examples.ts';

const live=process.argv.includes('--live');
const only=process.argv.find(x=>x.startsWith('--only='))?.slice(7).split(',');
const people=[['man',examples.A,1440],['woman',examples.C,1024],['hijab',examples.D,390]].filter(([id])=>!only||only.includes(id));
const dir=`artifacts/studio-v3/${live?'live':'mock'}-${randomUUID()}`;
await mkdir(dir,{recursive:true});console.log(dir);

const calls=[],errors=[];
let hold;
const mock=async(target,init)=>{
  const body=JSON.parse(init.body);
  if(String(target).endsWith('/chat/completions')){
    assert.equal(body.model,visionModel);calls.push('vision');
    const {profile,evidence}=JSON.parse(body.messages[1].content[0].text);
    const guide=localGuide(profile,evidence);
    guide.summary=`Panduan uji untuk ${profile.job}.`;
    if(hold)await hold();
    return Response.json({model:visionModel,choices:[{finish_reason:'stop',message:{content:JSON.stringify(guide)}}]});
  }
  assert.equal(body.model,imageModel);assert.match(body.prompt,/complete styled look/i);calls.push('image');
  // Flat colour block, deliberately unlike any portrait: the negative control the tester must reject.
  return Response.json({model:imageModel,data:[{b64_json:fixturePng(320,()=>[60,calls.length,200]).split(',')[1]}]});
};
const realFetch=globalThis.fetch;
if(!live)globalThis.fetch=()=>{throw Error('Server network disabled');};
const cfg=live
  ?visoraConfig(undefined,undefined,undefined,undefined,undefined,process.env,(target,init)=>{calls.push(String(target).endsWith('/chat/completions')?'vision':'image');return realFetch(target,init);})({command:'serve',mode:'ai'})
  :visoraConfig(undefined,undefined,undefined,undefined,mock)({command:'serve',mode:'development'});
const server=await createServer({...cfg,configFile:false,server:{...cfg.server,host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','zod']}});
const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
const results=[];
try{
  await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  for(const [id,profile,width] of people){
    const touch=width<=768;
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:touch,isMobile:touch});
    page.setDefaultTimeout(45000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const req=r.request(),uri=new URL(req.url());
      if(uri.protocol!=='blob:'&&(uri.origin!==origin||(req.method()!=='GET'&&uri.pathname!=='/_visora/studio-v3'))){errors.push('unexpected request');return r.abort();}
      return r.continue();
    });
    const click=locator=>touch?locator.tap():locator.click();
    const button=name=>page.getByRole('button',{name,exact:true});
    const shot=async name=>{
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width,`${id} ${name} overflows`);
      await page.screenshot({path:`${dir}/${id}-${width}-${name}.png`,fullPage:true});
    };
    async function intake(){
      await page.locator('#photo-permission').check();
      const png=await page.evaluate(async id=>{
        const img=new Image();img.src='/studio-models.webp';await img.decode();
        const c=document.createElement('canvas'),g=c.getContext('2d',{alpha:false});
        if(id==='man'){c.width=c.height=640;g.translate(320,320);g.rotate(-4*Math.PI/180);g.translate(-320,-320);g.drawImage(img,-16*640/386,-16*640/386,img.width*640/386,img.height*640/386);}
        else{c.width=c.height=836;g.scale(2,2);g.fillStyle='#eeeae4';g.fillRect(0,0,418,418);g.translate(209,209);g.rotate(12*Math.PI/180);g.translate(-209,-209);g.drawImage(img,id==='hijab'?836:418,0,418,418,0,0,418,418);}
        return c.toDataURL().split(',')[1];
      },id);
      await writeFile(`${dir}/${id}-reference.png`,Buffer.from(png,'base64'));
      await page.locator('#photo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      await click(page.getByRole('button',{name:/Lanjut ke kuis/}));
      async function answer(key){
        const value=profile[key];if(value===undefined)return;
        const field=page.locator(`[name="${key}"]`);await field.first().waitFor({state:'attached'});
        const type=await field.first().evaluate(el=>el.type);
        if(type==='radio')await click(page.locator(`[name="${key}"][value="${value}"]`).locator('..'));
        else if(type==='select-one')await field.selectOption(value);
        else await field.fill(String(value));
      }
      const next=()=>click(page.locator('[data-next]'));
      for(const key of ['gender','age','hijab','height','weight']){
        if(key==='hijab')assert.equal(await page.locator('[name=hijab]').count(),id==='man'?0:1,'hijab question context');
        await answer(key);
      }
      await shot('quiz-profile');await next();
      for(const key of ['length','density','texture','coverage','glasses','beard','makeup'])await answer(key);
      await shot('quiz-traits');await next();
      for(const key of ['job','environment','dress','activity','time','limits'])await answer(key);
      await next();
      await button('Buat panduan AI').waitFor();
    }
    await page.goto(origin+'/upload',{waitUntil:'domcontentloaded'});await intake();
    const before=calls.length;
    assert.ok(await button('Buat panduan AI').isDisabled());
    assert.ok(await page.locator('.report-menu').isHidden(),'local fallback must not precede AI');
    await shot('consent');
    await page.locator('#ai-consent').check();await click(button('Buat panduan AI'));
    const outcome=await Promise.race([
      page.locator('[data-slot=glow]').waitFor({timeout:170000}).then(()=>'guide'),
      page.getByRole('alert').waitFor({timeout:170000}).then(()=>'rejected'),
    ]);
    const report={id,width,profile,vision:outcome};results.push(report);
    if(outcome!=='guide'){await shot('vision-failed');assert.ok(live,'mock vision rejected');await page.close();continue;}
    assert.deepEqual(calls.slice(before),['vision']);
    assert.equal(await page.locator('#glow').getAttribute('data-active'),'true','Full Glow Up is the primary view');
    await shot('glow-before');
    report.sections={};
    for(const tab of await page.locator('.report-menu button').all()){
      await click(tab);const section=page.locator('.guide-section[data-active=true]');
      report.sections[await section.getAttribute('id')]=await section.innerText();
      await shot(await section.getAttribute('id'));
    }
    await click(button('Your Glow Up Look'));
    const panel=page.locator('[data-slot=glow]'),control=name=>panel.locator(`[data-visual=${name}]`);
    assert.ok(await control('generate').isDisabled());await control('consent').check();await click(control('generate'));
    const image=await Promise.race([
      control('framing').waitFor({timeout:140000}).then(()=>'shown'),
      page.getByRole('alert').waitFor({timeout:140000}).then(()=>'rejected'),
    ]);
    report.image=image;
    if(image==='shown'){
      assert.match(await control('remaining').innerText(),/4/);
      await control('framing').check();await control('slider').focus();await page.keyboard.press('ArrowRight');
      assert.equal(await control('slider').inputValue(),'51');
      await shot('glow-after');
      const [reference,output,brief]=await page.evaluate(async()=>{
        const root=document.querySelector('[data-slot=glow]');
        const data=el=>{const c=document.createElement('canvas');c.width=el.naturalWidth||el.width;c.height=el.naturalHeight||el.height;c.getContext('2d').drawImage(el,0,0);return c.toDataURL().split(',')[1];};
        return [data(root.querySelector('.sv-pair canvas')),data(root.querySelector('[data-visual=output] img')),root.querySelector('.sv-heading p').textContent];
      });
      await writeFile(`${dir}/${id}-glow-up.png`,Buffer.from(output,'base64'));
      if(live){
        calls.push('match');
        try{report.match=await matchVisual({...aiConfig({...process.env,AI_TIMEOUT_MS:'60000'}),timeout:120000},
          {reference:Buffer.from(reference,'base64'),output:Buffer.from(output,'base64'),brief:profile.glasses&&profile.glasses!=='Tidak'?`${brief}\nPengguna memakai kacamata (${profile.glasses}); bingkai yang disebut memang diminta walau foto referensi tanpa kacamata.`:brief},undefined,realFetch);}
        catch(error){report.match={error:error.code??'failed'};}
        if(report.match.pass===false){await click(control('reject'));assert.equal(await control('output').count(),0);report.image='rejected-by-match';}
      }else{
        await click(control('reject'));assert.equal(await control('output').count(),0);assert.ok(await control('generate').isDisabled());
        await shot('rejected');
      }
    }else await shot('image-failed');
    await click(button('Reset sesi'));
    if(!live&&id==='man'){
      let release;const held=new Promise(started=>{hold=()=>new Promise(r=>{release=r;started();});});
      await intake();await page.locator('#ai-consent').check();await click(button('Buat panduan AI'));await held;
      await click(button('Batalkan permintaan'));release();hold=undefined;
      await click(button('Reset sesi'));await page.locator('#photo').waitFor({state:'attached'});
      assert.equal(await page.locator('#report').count(),0);
    }
    await page.close();console.log(id,width,report.vision,report.image,report.match?.pass??'');
  }
  assert.deepEqual(errors,[]);
  const summaries=results.map(r=>r.sections?.summary).filter(Boolean);
  assert.equal(new Set(summaries).size,summaries.length,'profiles must not share a summary');
  if(!live)assert.deepEqual(calls,['vision','image',...(results.some(r=>r.id==='man')?['vision']:[]),...results.slice(1).flatMap(()=>['vision','image'])]);
  console.log('DONE',live?'live':'mock',calls.length,'requests',calls.join(','));
}finally{
  await writeFile(`${dir}/results.json`,JSON.stringify({live,calls,errors,results},null,2));
  await browser.close();await server.close();
}
