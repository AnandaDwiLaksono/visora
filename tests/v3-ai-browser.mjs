import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {visoraConfig} from '../vite.config.ts';
import {visionModel} from '../backend/provider.ts';
import {imageModel} from '../backend/image-provider.ts';
import {faceFixture,faceDigest,outfitRoot,sha256} from '../backend/outfit-review.ts';
import {localGuide} from '../src/local-guide.ts';

const face=await readFile(faceFixture),negative=await readFile(`${outfitRoot}/face-only/live/output.png`);
assert.equal(sha256(face),faceDigest);
assert.equal(sha256(negative),'dde8185535a1f7deba14e6cf27aa43c6feb5e55262a0947c27c0de06a3f4d487');
const dir=`artifacts/studio-v3/mock-${randomUUID()}`;
await mkdir(dir,{recursive:true});console.log(dir);
const calls=[],errors=[];
let delayed,release;
const mock=async(target,init)=>{
 const body=JSON.parse(init.body);
 if(String(target).endsWith('/chat/completions')){
   assert.equal(body.model,visionModel);calls.push('vision');
   const {profile,evidence}=JSON.parse(body.messages[1].content[0].text);
   const guide=localGuide(profile,evidence);
   guide.summary='Coba lipatan manset tunggal agar pergelangan bebas saat bekerja.';
   if(delayed){delayed();await new Promise(r=>{release=r;});}
   return Response.json({model:visionModel,choices:[{finish_reason:'stop',message:{content:JSON.stringify(guide)}}]});
 }
 assert.equal(body.model,imageModel);assert.match(body.prompt,/Complete styled look/);calls.push('glow');
 // Negative control only: a historical, unrelated outfit is explicitly rejected in the UI.
 return Response.json({model:imageModel,data:[{b64_json:negative.toString('base64')}]});
};
globalThis.fetch=()=>{throw Error('Server network disabled');};
const cfg=visoraConfig(undefined,undefined,undefined,undefined,mock)({command:'serve',mode:'development'});
const server=await createServer({...cfg,configFile:false,server:{...cfg.server,host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','zod']}});
const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
try{
 await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(18000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
   const req=r.request(),uri=new URL(req.url());
   if(uri.origin!==origin||(req.method()!=='GET'&&uri.pathname!=='/_visora/studio-v3')){errors.push('unexpected request');return r.abort();}
   return r.continue();
 });
 const button=name=>page.getByRole('button',{name,exact:true});
 async function intake(){
   await page.locator('#photo-permission').check();
   const data=await page.evaluate(async src=>{
     const img=await createImageBitmap(new Blob([Uint8Array.from(atob(src),x=>x.charCodeAt(0))],{type:'image/png'}));const c=document.createElement('canvas');c.width=c.height=836;c.getContext('2d').drawImage(img,0,0,836,836);img.close();return c.toDataURL().split(',')[1];
   },face.toString('base64'));
   await page.locator('#photo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
   await page.getByRole('button',{name:/Lanjut ke kuis/}).click();
   const next=()=>page.locator('[data-next]').click();
   await page.locator('[name=age]').fill('17');await next();assert.ok(await page.locator('.iq-error').isVisible());
   await page.locator('[name=age]').fill('27');await page.locator('[name=hijab]').selectOption('Tidak');await next();
   await page.locator('[name=length]').selectOption('Pendek');await page.locator('[name=glasses]').selectOption('Sesekali');
   await button('Kembali').click();assert.equal(await page.locator('[name=age]').inputValue(),'27');await next();
   assert.equal(await page.locator('[name=length]').inputValue(),'Pendek');await next();await next();
   await button('Izinkan satu analisis uji').waitFor({timeout:45000});
 }
 await page.goto(origin+'/upload',{waitUntil:'domcontentloaded',timeout:45000});await intake();assert.deepEqual(calls,[]);
 await button('Izinkan satu analisis uji').tap();await page.getByText(/Coba lipatan manset tunggal/).waitFor();assert.deepEqual(calls,['vision']);
 assert.deepEqual((await page.locator('[data-slot]').evaluateAll(els=>els.map(x=>x.dataset.slot))).sort(),['eyewear','future10','future20','glow','head','outfit']);
 await button('Your Glow Up Look').tap();const panel=page.locator('[data-slot=glow]');
 const control=id=>panel.locator(`[data-visual=${id}]`);
 assert.ok(await control('generate').isDisabled());await control('consent').check();await control('generate').tap();await control('framing').waitFor();
 assert.deepEqual(calls,['vision','glow']);assert.match(await control('remaining').innerText(),/4/);
 assert.equal(await control('slider').count(),0);await control('framing').check();await control('slider').focus();await page.keyboard.press('ArrowRight');assert.equal(await control('slider').inputValue(),'51');await control('framing').uncheck();
 await control('output').click();await page.keyboard.press('Escape');
 assert.equal(await panel.locator('[data-status="NOT VERIFIED"]').count(),11);
 await panel.locator('[data-check=colors]').selectOption('MISMATCH');assert.equal(await control('output').count(),0);assert.ok(await control('generate').isDisabled());
 await page.screenshot({path:`${dir}/rejected.png`,fullPage:true});
 await button('Reset sesi').click();await intake();const wait=new Promise(r=>{delayed=r;});await button('Izinkan satu analisis uji').click();await wait;
 await button('Batalkan permintaan').click();release();await button('Reset sesi').click();await page.locator('#photo').waitFor({state:'attached'});
 assert.equal(await page.locator('#report').count(),0);assert.deepEqual(calls,['vision','glow','vision']);assert.deepEqual(errors,[]);
 console.log('PASS main synthetic offline: age/back, consent, 6 slots, negative control, rejection, cancellation and reset',calls);
}finally{release?.();await browser.close();await server.close();}
