import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { build } from 'vite';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
const evidence=`artifacts/visora-local-mvp/quiz-${randomUUID()}`;
await mkdir(evidence); console.log(evidence);
const entry=`
  import React from 'react';
  import ReactDOM from 'react-dom/client';
  import '/src/experience.css';import '/src/baseline.css';import {StyleQuiz} from '/src/StyleQuiz.tsx';
  import {ReportNavigation,reportSections} from '/src/report-ui.tsx';
  function Check(){const [answers,onChange]=React.useState({});const [done,setDone]=React.useState(false);
    if(done)return React.createElement('div',null,React.createElement(ReportNavigation,{mobile:true,headLabel:'Gaya hijab'}),...reportSections.map(([id])=>React.createElement('section',{id,key:id,className:'r-section',style:{height:680}},id)));
    return React.createElement(StyleQuiz,{answers,onChange,onBack:()=>{},onFinish:()=>{document.body.dataset.finished=JSON.stringify(answers);setDone(true)}})}
  ReactDOM.createRoot(document.querySelector('#root')).render(React.createElement(Check));`;
const {output}=await build({configFile:false,envDir:false,envPrefix:[],plugins:[{name:'quiz-test',resolveId:id=>id==='quiz-check'?id:null,load:id=>id==='quiz-check'?entry:null}],build:{write:false,rollupOptions:{input:'quiz-check'}}});
const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
try {
 const origin='http://127.0.0.1';
 const page=await browser.newPage({hasTouch:true,reducedMotion:'reduce'});page.setDefaultTimeout(8000);
 await page.route('**/*',async r=>{
   const {pathname}=new URL(r.request().url());
   if(pathname==='/quiz-check')return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="id"><body class="baseline"><main class="flow-shell" id="root"></main></body></html>'});
   if(/^\/design-baseline\/font-\d.ttf$/.test(pathname))return r.fulfill({body:await readFile('public'+pathname),contentType:'font/ttf'});
   return r.abort();
 });
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 await page.goto(origin+'/quiz-check');
 await page.addStyleTag({content:output.find(x=>x.fileName.endsWith('.css')).source});
 await page.addScriptTag({type:'module',content:output.find(x=>x.isEntry).code});
 const select=(key,value)=>page.locator(`input[name="${key}"][value="${value}"]`);
 const next=()=>page.locator('[data-next]').tap();const back=()=>page.getByRole('button',{name:'Kembali'}).tap();
 const check=async name=>{
  for(const [width,height] of [[1440,900],[390,844],[320,568]]) {
   await page.setViewportSize({width,height});await page.evaluate(()=>document.fonts.ready);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.ok(await page.locator('[data-next]').evaluate(el=>el.offsetHeight>=44));
   await page.screenshot({path:`${evidence}/${name}-${width}.png`,fullPage:true});
  }
 };
 await page.locator('#quiz-title').waitFor();await page.keyboard.press('Tab');
 assert.ok(await page.locator('.style-options input:focus-visible').evaluate(el=>parseFloat(getComputedStyle(el.parentElement).outlineWidth)>=2));
 await page.keyboard.press('ArrowRight');assert.ok(await select('gender','Wanita').isChecked());
 await select('gender','Wanita').click();assert.equal(await page.locator('[name=gender]:checked').count(),0);
 await select('head','Rambut terlihat').check();await check('profile');await next();
 await select('goals','Rambut').check();await select('goals','Outfit').check();await next();await select('hair','Comma hair').check();
 await back();await back();await select('head','Hijab').check();await next();
 assert.equal(await select('goals','Rambut').count(),0);assert.ok(await select('goals','Outfit').isChecked());
 await select('goals','Hijab').check();await next();await select('veil','Pashmina').check();await select('drape','Menutup dada').check();await check('hijab');
 await next();await select('avoid','Blus').check();await next();await select('top','Blus').check();await page.locator('[data-review]').tap();
 await page.getByRole('alert').waitFor();assert.ok(await page.locator('[data-next]').isDisabled());await check('conflict');
 await page.getByRole('button',{name:'Ubah: Lengkapi kombinasi'}).tap();await select('top','Tunik').check();await next();
 await select('palette','Pastel').check();await check('colors');await next();await select('glasses','Harian').check();await select('frame','Bulat').check();await select('glasses','Tidak').check();
 await next();await next();await check('review');await next();
 const result=await page.evaluate(()=>JSON.parse(document.body.dataset.finished));
 assert.deepEqual(result,{head:['Hijab'],goals:['Outfit','Hijab'],veil:['Pashmina'],drape:['Menutup dada'],avoid:['Blus'],top:['Tunik'],palette:['Pastel'],glasses:['Tidak']});assert.deepEqual(errors,[]);
 await page.getByRole('link',{name:'Gaya hijab'}).tap();
 for(const id of ['hair','future','profile','plan']) {
   await page.locator(`#${id}`).evaluate(el=>el.scrollIntoView({behavior:'instant'}));
   const current=page.locator(`nav [href="#${id}"][aria-current=location]`);await current.waitFor();
   await page.waitForFunction(id=>{const link=document.querySelector('nav [href="#'+id+'"]'),box=link.getBoundingClientRect(),strip=link.parentElement.getBoundingClientRect();return box.left>=strip.left-1&&box.right<=strip.right+1},id);
 }
 console.log('PASS: adaptive navigation, branch pruning, conflict recovery, review, mobile touch, scroll tracking');
} finally {await browser.close();}
