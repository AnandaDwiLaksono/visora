import {chromium} from '../ai-feasibility/node_modules/playwright-core/index.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {serve} from './lab.mjs';
const baseline=new URL('../ai-feasibility/',import.meta.url);
const fixture=readFileSync(new URL('fixtures/astronaut.png',baseline)).toString('base64');
// Reuse the exact frozen baseline fixture generator; no edits to baseline.
const source=readFileSync(new URL('browser-test.mjs',baseline),'utf8');
if(createHash('sha256').update(source).digest('hex')!=='64c3feaded9d55b415a1e315831ef12fdf0b0a27ea06216116037921b05320c7')throw Error('Baseline generator changed; review fixture parity');
const fixtures=Function('fixture',source.slice(source.indexOf('async function fixtures(page)'),source.indexOf('const run=(s,name'))+';return fixtures;')(fixture);
const cases={clear:'accepted',noFace:'rejected',multiple:'rejected',blur:'rejected',moderateBlur:'rejected',dark:'rejected',occluded:'rejected',texturedOcclusion:'rejected',lowResolution:'rejected',smallFace:'rejected',wrongFormat:'rejected',oversizeHeader:'rejected',transparent:'rejected',corrupt:'rejected',exif:'accepted'};
const {server,origin,inventory}=await serve();const permissive=await serve({csp:false});
const result={date:new Date().toISOString(),os:os.release(),node:process.version,cpu:os.cpus()[0].model,ram:os.totalmem(),inventory,browsers:{}};
const paths={Chrome:join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),Edge:join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe')};
const n=Number(process.env.SAMPLES||20), backendNames=['wasm','webgl','cpu'];
async function open(browser,base=origin){
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});const net=[],errors=[],violations=[];let phase='startup';
 await ctx.addInitScript(()=>{
   window.audit={urls:{created:0,revoked:0},api:[],violations:[],long:[]};
   for(const [name,key] of [['createObjectURL','created'],['revokeObjectURL','revoked']]){const old=URL[name];URL[name]=function(...a){audit.urls[key]++;return old.apply(this,a);};}
   const dest=x=>{try{const u=new URL(x?.url??x,location.href);return u.origin===location.origin?u.pathname:u.origin+u.pathname;}catch{return 'unknown';}};
   const f=fetch;window.fetch=function(u,...rest){audit.api.push(['fetch',dest(u)]);return f.call(this,u,...rest);};
   const x=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u,...a){audit.api.push(['xhr',m,dest(u)]);return x.call(this,m,u,...a);};
   const beacon=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,...a){audit.api.push(['beacon',dest(u)]);return beacon(u,...a);};
   addEventListener('securitypolicyviolation',e=>audit.violations.push([e.effectiveDirective,dest(e.blockedURI)]));
   try{new PerformanceObserver(l=>audit.long.push(...l.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});}catch{}
 });
 const describe=r=>{const u=new URL(r.url());return {phase,path:u.origin===base?u.pathname:u.origin+u.pathname,query:!!u.search,method:r.method(),body:!!r.postDataBuffer()};};
 await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin===base&&['GET','HEAD'].includes(req.method()))return r.continue();net.push({...describe(req),kind:'denied'});return r.abort('blockedbyclient');});
 await ctx.routeWebSocket('**/*',ws=>{net.push({phase,kind:'websocket-denied'});ws.close();});
 ctx.on('request',r=>net.push({...describe(r),kind:'request'}));ctx.on('response',r=>net.push({...describe(r.request()),kind:'response',status:r.status(),bytes:Number(r.headers()['content-length']||0)}));
 const page=await ctx.newPage();const sanitize=s=>s.replace(/https?:\/\/[^\s'"<>]+/g,'[URL]').slice(0,500);page.on('pageerror',e=>errors.push({phase,type:e.name,message:sanitize(e.stack??e.message)}));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push({phase,type:m.type(),message:sanitize(m.text())});});
 await page.goto(base+'/?audit');await page.waitForFunction(()=>window.lab?.analyze);await fixtures(page);
 await page.evaluate(async()=>{
   const base=await createImageBitmap(testFixtures.clear);const c=document.createElement('canvas');c.width=c.height=640;const g=c.getContext('2d');
   const save=async(name)=>{const b=await new Promise(r=>c.toBlob(r));testFixtures[name]=new File([b],name,{type:b.type});};
   for(const name of ['checkerEye','diagonalMouth','skinTonePatch','tilt','bright','warmCast','coolCast','syntheticFace']){
     g.resetTransform();g.clearRect(0,0,640,640);g.fillStyle='#bbb';g.fillRect(0,0,640,640);
     if(name==='syntheticFace'){g.fillStyle='#b98a68';g.beginPath();g.ellipse(320,320,170,230,0,0,Math.PI*2);g.fill();g.fillStyle='#222';g.fillRect(215,260,55,20);g.fillRect(370,260,55,20);g.fillRect(275,405,90,15);}
     else if(name==='tilt'){g.translate(320,320);g.rotate(.35);g.drawImage(base,-320,-320);g.resetTransform();}
     else if(name==='bright'){g.filter='brightness(4)';g.drawImage(base,0,0);g.filter='none';}
     else{g.drawImage(base,0,0);if(name==='checkerEye'){for(let y=180;y<300;y+=15)for(let x=140;x<500;x+=15){g.fillStyle=((x+y)/15|0)%2?'#222':'#bbb';g.fillRect(x,y,15,15);}}else if(name==='diagonalMouth'){g.fillStyle='#223344';g.fillRect(135,340,370,120);g.strokeStyle='#8296a2';g.lineWidth=7;for(let x=145;x<500;x+=20){g.beginPath();g.moveTo(x,342);g.lineTo(x+10,458);g.stroke();}}else if(name==='skinTonePatch'){g.fillStyle='#b98a68';g.fillRect(155,330,325,135);}else{g.fillStyle=name==='warmCast'?'rgba(255,100,0,.25)':'rgba(20,100,255,.25)';g.fillRect(0,0,640,640);}}
     await save(name);
   }base.close();c.width=c.height=0;
 });
 return {ctx,page,net,errors,phase:p=>phase=p};
}
const run=(s,name,opts={})=>s.page.evaluate(({name,opts})=>lab.analyze(testFixtures[name],opts),{name,opts});
const storage=s=>s.page.evaluate(async()=>({local:localStorage.length,session:sessionStorage.length,cookie:document.cookie?1:0,db:(await indexedDB.databases()).length,cache:(await caches.keys()).length,workers:(await navigator.serviceWorker.getRegistrations()).length,urls:audit.urls}));
const memory=s=>s.page.evaluate(()=>({heap:performance.memory?.usedJSHeapSize??null,tf:globalThis.tf?tf.memory():null}));
async function realPhotos(s){
 const records={};
 for(const id of ['portraitA','portraitB']){
   const bytes=readFileSync(new URL(`fixtures/${id}.jpg`,import.meta.url));
   await s.page.evaluate(async ({id,base64})=>{
     const source=new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],id,{type:'image/jpeg'});testFixtures[id]=source;
     const bmp=await createImageBitmap(source);const c=document.createElement('canvas');c.width=960;c.height=Math.round(960*bmp.height/bmp.width);const g=c.getContext('2d');
     for(const variant of ['warm','cool','underexposed','roll','textured']){
       g.resetTransform();g.filter='none';g.fillStyle='#bbb';g.fillRect(0,0,c.width,c.height);
       if(variant==='roll'){g.translate(c.width/2,c.height/2);g.rotate(.27);g.translate(-c.width/2,-c.height/2);}
       if(variant==='underexposed')g.filter='brightness(.3)';
       g.drawImage(bmp,0,0,c.width,c.height);
       if(variant==='warm'||variant==='cool'){g.fillStyle=variant==='warm'?'rgba(255,120,0,.24)':'rgba(25,95,255,.24)';g.fillRect(0,0,c.width,c.height);}
       // Fixed fractional band, not tuned to inference output. Verify physical coverage before using as part of a scored gate.
       if(variant==='textured'){const top=c.height*(id==='portraitA'?.44:.39);for(let x=300;x<650;x+=14){g.fillStyle=x%28?id==='portraitA'?'#212327':'#463726':'#92969b';g.fillRect(x,top,14,100);}}
       const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.94));testFixtures[id+variant]=new File([blob],variant,{type:blob.type});
     }bmp.close();c.width=c.height=0;
   },{id,base64:bytes.toString('base64')});
   records[id]={sha256:createHash('sha256').update(bytes).digest('hex'),variants:{}};
   for(const key of [id,...['warm','cool','underexposed','roll','textured'].map(x=>id+x)]){
     const raw=await run(s,key,{backend:'cpu',rawGate:true,auditModules:true});
     const {modules,...out}=raw;
     records[id].variants[key]={...out,shape:modules?.shapeStatus,colorFromPhoto:modules?.photoColorUsed,colorFallback:modules?.colorFallback,ruleDigest:modules?createHash('sha256').update(JSON.stringify(modules.recommendation)).digest('hex'):null};
   }
 }
 return records;
}
async function test(browser,name){const b={version:browser.version(),backends:{}};let s;
 try{
 for(const backend of backendNames){
   console.log(name,backend,'start');s=await open(browser);const x=b.backends[backend]={cold:[],warm:[],cases:{},additional:{}};
   s.phase('cold');x.cold.push(await run(s,'clear',{backend,rawGate:true}));console.log(name,backend,x.cold[0]);
   if(x.cold[0].status==='error'){x.errors=s.errors;x.network=s.net;await s.ctx.close();s=null;continue;}
   const samples=backend==='webgl'?Math.min(3,n):n;
   x.memoryBefore=await memory(s);s.phase('warm');for(let i=0;i<samples;i++)x.warm.push(await run(s,'clear',{backend,rawGate:true}));x.memoryAfter=await memory(s);
   if(backend==='cpu'){
     x.initialStorage=await storage(s);s.phase('baseline photo cases');for(const [id,expected] of Object.entries(cases)){const raw=await run(s,id,{backend,rawGate:true});const retest=await run(s,id,{backend,confirmed:['clear','exif'].includes(id)});x.cases[id]={expected,raw,retest};}
     s.phase('independent patterns');for(const id of ['checkerEye','diagonalMouth','skinTonePatch','tilt','bright','warmCast','coolCast','syntheticFace'])x.additional[id]={raw:await run(s,id,{backend,rawGate:true}),retest:await run(s,id,{backend})};
     s.phase('module checks');x.modules={clear:await run(s,'clear',{backend,rawGate:true,auditModules:true}),warm:await run(s,'warmCast',{backend,rawGate:true,auditModules:true}),cool:await run(s,'coolCast',{backend,rawGate:true,auditModules:true})};
     s.phase('offline');await s.ctx.setOffline(true);x.offline=await run(s,'clear',{backend,rawGate:true});await s.ctx.setOffline(false);
     s.phase('fallback');x.fallback=await run(s,'clear',{backend:'wasm',forceFailure:true,rawGate:true});
     s.phase('real photo smoke');x.realPhotos=await realPhotos(s);
     s.phase('UI');await s.page.locator('#backend').selectOption('cpu');await s.page.locator('#photo').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:await s.page.evaluate(async()=>Array.from(new Uint8Array(await testFixtures.clear.arrayBuffer()))).then(Buffer.from)});
     await s.page.locator('#run').click();await s.page.waitForFunction(()=>document.querySelector('#status').textContent.includes('tidak dapat dipastikan'));
     if(name==='Chrome'){x.viewports=[];for(const width of [1440,768,390,320]){await s.page.setViewportSize({width,height:900});x.viewports.push(await s.page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]));if(width===1440||width===320)await s.page.screenshot({path:`evidence/review-${width}.png`});}}
     await s.page.locator('#confirm').check();await s.page.locator('#run').click();await s.page.waitForFunction(()=>document.querySelector('#status').textContent.includes('selesai'));await s.page.locator('#reset').click();
     x.reset=await s.page.evaluate(()=>!document.querySelector('#photo').files.length&&!document.querySelector('#confirm').checked&&!document.querySelector('#result').textContent);
   }
   s.phase('dispose');await s.page.evaluate(()=>{lab.close();delete window.testFixtures;});x.memoryDisposed=await memory(s);x.afterStorage=await storage(s);x.audit=await s.page.evaluate(()=>audit);x.network=s.net;x.errors=s.errors;
   await s.ctx.close();s=null;
   for(let i=1;i<samples;i++){let fresh=await open(browser);try{x.cold.push(await run(fresh,'clear',{backend,rawGate:true}));}finally{await fresh.ctx.close();}}
   console.log(name,backend,'finished',x.cold.length,x.warm.length);await writeFile('evidence/partial-'+name+'.json',JSON.stringify(b,null,2));
 }
 // No CSP: route and websocket interception block before actual external transmission.
 s=await open(browser,permissive.origin);s.phase('guarded no-CSP synthetic');b.privacy={initial:await storage(s),synthetic:await run(s,'syntheticFace',{backend:'cpu',rawGate:true})};s.phase('guarded no-CSP public fixture');b.privacy.fixture=await run(s,'clear',{backend:'cpu',rawGate:true});s.phase('guarded no-CSP algorithms');b.privacy.modules=await run(s,'clear',{backend:'cpu',rawGate:true,auditModules:true});
 s.phase('idle');b.privacy.idleMs=process.env.QUICK?0:155000;if(b.privacy.idleMs)await s.page.waitForTimeout(b.privacy.idleMs);s.phase('dispose/reload');await s.page.evaluate(()=>{lab.close();delete window.testFixtures;});b.privacy.after=await storage(s);b.privacy.audit=await s.page.evaluate(()=>audit);await s.page.reload();b.privacy.reload=await storage(s);s.phase('close');await s.ctx.close();b.privacy.net=s.net;b.privacy.errors=s.errors;s=null;
 }catch(e){b.error=String(e.message).split('\n')[0];if(s){b.lastErrors=s.errors;b.lastNetwork=s.net;}}
 finally{if(s)await s.ctx.close();}return b;}
try{for(const [name,path]of Object.entries(paths)){if(!existsSync(path)){result.browsers[name]={status:'NOT RUN'};continue;}const browser=await chromium.launch({executablePath:path,headless:true,args:['--no-first-run','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--no-pings']});try{result.browsers[name]=await test(browser,name);}finally{await browser.close();}await writeFile('evidence/browser-results.json',JSON.stringify(result,null,2));}}finally{for(const s of [server,permissive.server])await new Promise(r=>s.close(r));}
if(Object.values(result.browsers).some(b=>b.error))process.exitCode=1;
