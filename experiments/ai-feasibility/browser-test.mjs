import {chromium} from 'playwright-core';
import {existsSync, readFileSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {serve} from './server.mjs';
import os from 'node:os';
import assert from 'node:assert/strict';

const {server,origin}=await serve();
const fixture=readFileSync(new URL('fixtures/astronaut.png',import.meta.url)).toString('base64');
const paths={Chrome:join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),Edge:join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe')};
const result={date:new Date().toISOString(),node:process.version,os:os.release(),cpu:os.cpus()[0]?.model,logicalCores:os.cpus().length,ramBytes:os.totalmem(),origin:'loopback only',browsers:{}};
const cases={clear:'accepted',noFace:'rejected',multiple:'rejected',blur:'rejected',moderateBlur:'rejected',dark:'rejected',occluded:'rejected',texturedOcclusion:'rejected',lowResolution:'rejected',smallFace:'rejected',wrongFormat:'rejected',oversizeHeader:'rejected',transparent:'rejected',corrupt:'rejected',exif:'accepted'};

async function open(browser) {
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await ctx.addInitScript(()=>{
    globalThis.objectUrlAudit={created:0,revoked:0};
    for(const [method,key] of [['createObjectURL','created'],['revokeObjectURL','revoked']]){
      const original=URL[method];
      URL[method]=function(...args){globalThis.objectUrlAudit[key]++;return Reflect.apply(original,this,args);};
    }
  });
  const page=await ctx.newPage();
  const network=[], errors=[];
  let phase='load';
  // Deny any outbound request before transmission. CSP also blocks telemetry;
  // route is independent defense in depth, not a compliant vendor opt-out.
  await ctx.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin && ['GET','HEAD'].includes(req.method())) return route.continue();
    network.push({phase,event:'denied',method:req.method(),path:url.origin+url.pathname});
    return route.abort('blockedbyclient');
  });
  const summarize=req=>{const u=new URL(req.url());return {phase,method:req.method(),path:u.origin===origin?u.pathname:u.origin+u.pathname,hasBody:!!req.postDataBuffer()};};
  page.on('request',req=>network.push({...summarize(req),event:'request'}));
  page.on('requestfailed',req=>network.push({...summarize(req),event:'failed',error:req.failure()?.errorText}));
  page.on('response',res=>network.push({...summarize(res.request()),event:'response',status:res.status(),bytes:Number(res.headers()['content-length']??0)}));
  page.on('pageerror',e=>errors.push({phase,kind:e.name}));
  page.on('console',m=>{const text=m.text(); if(/XNNPACK|Created TensorFlow Lite|GL version|GL renderer|inference calculator|WebGL|delegate|Content Security Policy/i.test(text)) {
    // Exclude potentially credential-bearing URLs and arbitrary payloads.
    errors.push({phase,kind:m.type(),message:text.replace(/https?:\/\/[^\s'"<>]+/g,'[URL]').slice(0,260)});
  }});
  await page.goto(origin+'/?audit'); await page.waitForFunction(()=>window.lab?.analyze);
  const initial=await storage(page);
  return {page,ctx,network,errors,initial,phase:p=>phase=p};
}
async function storage(page) {return page.evaluate(async()=>({local:localStorage.length,session:sessionStorage.length,cookieCount:document.cookie?document.cookie.split(';').length:0,dbs:(await indexedDB.databases()).length,caches:(await caches.keys()).length,workers:(await navigator.serviceWorker.getRegistrations()).length,history:history.length,objectURLCounters:globalThis.objectUrlAudit}));}

async function fixtures(page) {
  await page.evaluate(async base64=>{
    const raw=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const bmp=await createImageBitmap(new Blob([raw],{type:'image/png'}));
    const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
    const face=canvas(640,640); face.getContext('2d').drawImage(bmp,130,25,220,220,0,0,640,640);bmp.close();
    const f={};
    const blob=async(c,m='image/png')=>new Promise(r=>c.toBlob(r,m,0.95));
    const save=async(name,c,m)=>{const b=await blob(c,m); f[name]=new File([b],name,{type:b.type});};
    const variant=(w=640,h=640)=>{const c=canvas(w,h),g=c.getContext('2d');g.fillStyle='#bdbdbd';g.fillRect(0,0,w,h);return [c,g];};
    await save('clear',face);
    let [c,g]=variant(); g.fillStyle='#008899';g.fillRect(100,150,400,250);await save('noFace',c);
    [c,g]=variant(1280,640);g.drawImage(face,0,0);g.drawImage(face,640,0);await save('multiple',c);
    [c,g]=variant();g.filter='blur(22px)';g.drawImage(face,0,0);await save('blur',c);
    [c,g]=variant();g.filter='blur(7px)';g.drawImage(face,0,0);await save('moderateBlur',c);
    [c,g]=variant();g.filter='brightness(0.08)';g.drawImage(face,0,0);await save('dark',c);
    [c,g]=variant();g.drawImage(face,0,0);g.fillStyle='#333333';g.fillRect(120,225,410,270);await save('occluded',c);
    [c,g]=variant();g.drawImage(face,0,0);for(let i=0;i<19;i++){g.fillStyle=i%2?'#42435b':'#777995';g.fillRect(125+i*20,350,20,104);}await save('texturedOcclusion',c);
    [c,g]=variant(240,240);g.drawImage(face,0,0,240,240);await save('lowResolution',c);
    [c,g]=variant();g.drawImage(face,152,152,336,336);await save('smallFace',c);
    [c,g]=variant(); await save('wrongFormat',c,'image/webp');
    f.corrupt=new File([Uint8Array.of(255,216,255,192,0,8,8,2,128,2,128,3,255,217)],'corrupt',{type:'image/jpeg'});
    const png=new Uint8Array(await f.clear.arrayBuffer());const big=png.slice();new DataView(big.buffer).setUint32(16,100000);f.oversizeHeader=new File([big],'oversize',{type:'image/png'});
    await save('transparent',canvas(640,640));
    // Rotate pixels CCW, insert EXIF orientation 6 (rotate CW). Non-square source proves dimension swap.
    [c,g]=variant(800,640);g.drawImage(face,80,0);const original=c;
    [c,g]=variant(640,800);g.translate(0,800);g.rotate(-Math.PI/2);g.drawImage(original,0,0);
    const jpeg=new Uint8Array(await (await blob(c,'image/jpeg')).arrayBuffer());
    const exif=Uint8Array.of(0xff,0xe1,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0);
    f.exif=new File([jpeg.slice(0,2),exif,jpeg.slice(2)],'rotated',{type:'image/jpeg'});
    window.testFixtures=f;
    face.width=face.height=original.width=original.height=c.width=c.height=0;
  },fixture);
}
const run=(s,name,opts={})=>s.page.evaluate(({name,opts})=>lab.analyze(testFixtures[name],opts),{name,opts});
const mem=async s=>s.page.evaluate(()=>performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null);
const cleanup=async s=>{await s.page.evaluate(()=>{lab.close();delete window.testFixtures;});};

async function testBrowser(name,path) {
  if(!existsSync(path))return {status:'NOT RUN',reason:'executable not found'};
  const browser=await chromium.launch({executablePath:path,headless:true,args:['--no-first-run','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--no-pings']});
  const b={version:browser.version(),headless:true,cold:[],warm:[],cases:{}};
  let s;
  try {
    s=await open(browser);await fixtures(s.page);b.initialStorage=s.initial;
    if (process.env.MODULE_CHECK) {
      s.phase('module integration');const valid=await run(s,'clear',{auditAlgorithms:true});
      const invalid=await run(s,'noFace',{auditAlgorithms:true});
      assert.equal(valid.status,'accepted');assert.equal(valid.moduleAudit.shapeValidated,false);
      assert.equal(valid.moduleAudit.shapeStatus,'insufficient_confidence');
      assert.equal(valid.moduleAudit.colorPhotoUsed,false);assert.equal(valid.moduleAudit.colorFallback,'Preferensi');
      assert.equal(valid.moduleAudit.recommendation.guardrails.photoSignalUsedForShape,false);
      assert.equal(valid.moduleAudit.recommendation.guardrails.photoSignalUsedForColor,false);
      assert.equal(invalid.status,'rejected');assert.equal(invalid.moduleAudit,undefined);
      b.moduleIntegration={valid,invalid};await cleanup(s);b.network=s.network;
      b.violations=await s.page.evaluate(()=>lab.violations);b.status='EXECUTED';await s.ctx.close();s=null;return b;
    }
    b.renderer=await s.page.evaluate(()=>{const c=document.createElement('canvas'),g=c.getContext('webgl2');const ext=g?.getExtension('WEBGL_debug_renderer_info');return ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g?.getParameter(g.RENDERER)??null;});
    s.phase('cold'); b.cold.push(await run(s,'clear'));
    s.phase('photo cases');for(const [id,expected] of Object.entries(cases)) {
      const actual=await run(s,id);
      const dimensionsOk=id!=='exif'||actual.width===800&&actual.height===640;
      b.cases[id]={expected,actual,status:actual.status===expected&&dimensionsOk?'PASS':'FAIL'};
    }
    s.phase('warm');b.memoryBefore=await mem(s);for(let i=0;i<20;i++)b.warm.push(await run(s,'clear'));b.memoryAfter=await mem(s);
    s.phase('GPU');b.gpu=await run(s,'clear',{delegate:'GPU'});
    s.phase('injected GPU failure');b.fallback=await run(s,'clear',{delegate:'GPU',forceGpuFailure:true});
    s.phase('asset failure');b.loadFailure=await run(s,'clear',{modelPath:'/assets/missing.task'});
    s.phase('retry');b.retry=await run(s,'clear');
    b.resources=await s.page.evaluate(()=>performance.getEntriesByType('resource').map(e=>({path:new URL(e.name).pathname,encodedBodySize:e.encodedBodySize,decodedBodySize:e.decodedBodySize,transferSize:e.transferSize})));
    if(name==='Chrome') {
      s.phase('offline warm');await s.ctx.setOffline(true);b.offline=await run(s,'clear');await s.ctx.setOffline(false);
      if(!process.env.QUICK){s.phase('idle 155s');await s.page.waitForTimeout(155000);}
    }
    s.phase('close/reset');await cleanup(s);await s.page.waitForTimeout(1000);b.afterStorage=await storage(s.page);
    b.violations=await s.page.evaluate(()=>lab.violations);b.longTasks=await s.page.evaluate(()=>lab.longTasks);b.network=s.network;b.console=s.errors;
    // Browser UI with file input and reset; use synthetic derivatives to avoid persisting photos.
    s.phase('UI');await s.page.locator('#photo').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
    await s.page.locator('#run').click();await s.page.waitForFunction(()=>document.getElementById('result').textContent.trim().startsWith('{'));
    b.ui=JSON.parse(await s.page.locator('#result').innerText());await s.page.locator('#reset').click();
    b.resetClears=await s.page.evaluate(()=>!document.querySelector('#photo').files.length&&!document.querySelector('#result').textContent);
    if(name==='Chrome') {
      b.viewports=[];for(const w of [1440,1024,768,390,320]) {await s.page.setViewportSize({width:w,height:900});b.viewports.push(await s.page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})));}
      await s.page.screenshot({path:'evidence/lab-320.png'});await s.page.setViewportSize({width:1440,height:900});await s.page.screenshot({path:'evidence/lab-1440.png'});
    }
    await s.page.reload();await s.page.waitForFunction(()=>window.lab?.analyze);b.reloadStorage=await storage(s.page);await s.ctx.close();s=null;
    // Fresh context + no-store, not OS/browser executable cold boot. Sequential samples.
    for(let i=1;i<(process.env.QUICK?1:20);i++){const cold=await open(browser);try{await fixtures(cold.page);b.cold.push(await run(cold,'clear'));await cleanup(cold);}finally{await cold.ctx.close();}}
    if(name==='Chrome'&&!process.env.QUICK){
      b.throttled=[];
      for(let i=0;i<3;i++){
        const cold=await open(browser);
        try {
          await fixtures(cold.page);
          const cdp=await cold.ctx.newCDPSession(cold.page);
          await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:1250000,uploadThroughput:1250000});
          b.throttled.push(await run(cold,'clear'));
          await cleanup(cold);
        }finally{await cold.ctx.close();}
      }
    }
    b.status='EXECUTED';
  }catch(e){b.status='ERROR';b.error=String(e.message).split('\n')[0].replace(/https?:\/\/[^\s'"<>]+/g,'[URL]');if(s){b.network=s.network;b.console=s.errors;try{b.violations=await s.page.evaluate(()=>lab.violations);}catch{}}}
  finally {await browser.close();}
  return b;
}
try {
  for(const [name,path] of Object.entries(paths)) {
    result.browsers[name]=await testBrowser(name,path);
    const b=result.browsers[name];
    console.log(name,b.status,b.error??'',JSON.stringify(Object.fromEntries(Object.entries(b.cases??{}).map(([k,v])=>[k,[v.status,v.actual.reason??v.actual.status]]))));
    await writeFile(process.env.MODULE_CHECK?'evidence/module-integration.json':'evidence/browser-results.json',JSON.stringify(result,null,2));
  }
}finally{await new Promise(r=>server.close(r));}
if(Object.values(result.browsers).some(b=>b.status==='ERROR'))process.exitCode=1;
