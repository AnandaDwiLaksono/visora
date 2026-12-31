import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {examples} from '../src/studio-examples.ts';
import {localGuide} from '../src/local-guide.ts';

const url=process.argv[2]??'http://127.0.0.1:4313';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.equal(createHash('sha256').update(await readFile('public/studio-models.webp')).digest('hex'),'d902f9d9074b4543a500d11fdc7eedb7880635751d68f0e3ecf2a989ff1cb231');
const dir=`artifacts/studio-v3/review-${randomUUID()}`;
await mkdir(dir,{recursive:true});console.log(dir);
const browser=await chromium.launch({channel:'chrome'});
const shots=[],issues=[],reports=[];
const widths=[1440,1024,768,390,320];
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
try{
for(const [i,[id,profile]] of Object.entries(examples).entries()){
 const width=widths[i%widths.length],touch=width<=768;
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:touch,isMobile:touch});
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>issues.push(e.message));
 await page.route('**/*',route=>{
   const req=route.request();
   if(req.url().startsWith(url+'/')&&req.method()==='GET')return route.continue();
   issues.push(req.method()+' unexpected request');return route.abort();
 });
 const click=loc=>touch?loc.tap():loc.click();
 const btn=name=>page.getByRole('button',{name,exact:true});
 const snap=async label=>{
  await page.evaluate(()=>document.fonts.ready);
  const stats=await page.evaluate(()=>({width:document.documentElement.scrollWidth,clipped:[...document.querySelectorAll('button,h1,h2,h3,label')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3).map(el=>el.innerText)}));
  const file=`${id}-${width}-${label}.png`;
  await page.screenshot({path:`${dir}/${file}`,fullPage:true});shots.push({file,...stats});
  assert.ok(stats.width<=width&&stats.clipped.length===0,`${file} ${JSON.stringify(stats)}`);
 };
 await page.goto(`${url}/sample-report?profile=${id}`);await page.locator('#report').waitFor();
 const sample=localGuide(profile,{shape:null,lighting:'unverified'});
 assert.equal(await page.locator('#summary .lead').innerText(),sample.summary);
 await snap('demo');
 await page.goto(url+'/upload');assert.ok(await page.locator('#photo').isDisabled());
 await page.locator('#photo-permission').focus();await page.keyboard.press('Space');
 const kind=profile.hijab==='Ya'?'veil':profile.gender==='Wanita'?'woman':profile.gender==='Pria'?'man':'neutral';
 const png=await page.evaluate(async ({kind,id})=>{
   const atlas=['B','G','H'].includes(id);
   const img=new Image();img.src=atlas?'/design-baseline/sample-atlas.webp':'/studio-models.webp';await img.decode();
   const c=document.createElement('canvas');const g=c.getContext('2d',{alpha:false});
   if(atlas){
     c.width=c.height=836;g.drawImage(img,id==='B'?0:418,0,418,418,0,0,836,836);
   }else if(kind==='man'){
     c.width=c.height=640;g.translate(320,320);g.rotate(-4*Math.PI/180);g.translate(-320,-320);
     g.drawImage(img,-16*640/386,-16*640/386,img.width*640/386,img.height*640/386);
   }else{
     c.width=c.height=836;g.scale(2,2);g.fillStyle='#eeeae4';g.fillRect(0,0,418,418);
     g.translate(209,209);g.rotate(12*Math.PI/180);g.translate(-209,-209);
     g.drawImage(img,kind==='veil'?836:418,0,418,418,0,0,418,418);
   }
   return c.toDataURL().split(',')[1];
 },{kind,id});
 const input=page.locator('#photo'),file={name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
 if(id==='A'){
   await input.setInputFiles({...file,buffer:Buffer.from('invalid')});await page.locator('[data-tone=error]').waitFor();await snap('error');
 }
 await input.setInputFiles(file);await page.locator('.preview').waitFor();await snap('upload');
 await click(page.getByRole('button',{name:/Lanjut ke kuis/}));
 async function answer(key){
   const value=profile[key];if(value===undefined)return;
   const input=page.locator(`[name="${key}"]`);await input.first().waitFor({state:'attached'});
   const tag=await input.first().evaluate(el=>el.type);
   if(tag==='radio')await click(page.locator(`[name="${key}"][value="${value}"]`).locator('..'));
   else if(tag==='select-one')await input.selectOption(value);
   else await input.fill(String(value));
 }
 const next=()=>click(page.locator('main .primary').last());
 for(const key of ['gender','hijab','age','height','weight'])await answer(key);
 await snap('profile');await next();
 for(const key of ['length','texture','density','coverage','glasses','beard','makeup'])await answer(key);
 if(kind==='veil')assert.equal(await page.locator('[name=texture]').count(),0);
 await snap('traits');await next();
 for(const key of ['job','environment','dress','activity','time','limits'])await answer(key);
 await snap('routine');await next();await page.locator('#report').waitFor({timeout:42000});
 assert.match(await page.locator('#report .kicker').innerText(),/lokal/i);
 if(await page.locator('#confirm-contour').count()){
   await page.locator('#confirm-contour').check();assert.match(await page.locator('#face').textContent(),/Perkiraan bentuk wajah/);
 }
 await snap('summary');
 const report={id,width,kind,profile,summary:await page.locator('.lead').innerText(),sections:{}};
 for(const tab of await page.locator('.report-menu button').all()){
   await click(tab);const active=page.locator('.guide-section:visible');
   const key=await active.getAttribute('id');report.sections[key]=await active.innerText();
   if(key!=='summary')await snap(key);
   if(key==='head'){
     const variants=active.locator('.variations button');assert.equal(await variants.count(),3);
     const title=await active.locator('h3').innerText();await click(variants.nth(1));assert.notEqual(await active.locator('h3').innerText(),title);await click(variants.first());
     await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.copied=s;}}}));
     await click(active.locator('button.text-action'));assert.ok((await page.evaluate(()=>window.copied)).length>5);
   }
 }
 assert.equal(Boolean(report.sections.eyewear),profile.glasses==='Setiap hari'||profile.glasses==='Sesekali');
 if(kind==='veil')assert.doesNotMatch(JSON.stringify(report.sections),/rambut|barber/i);
 await click(page.locator('aside .enlarge'));await page.locator('dialog[open]').waitFor();await page.keyboard.press('Escape');
 const pdf=`${dir}/${id}.pdf`;const bytes=await page.pdf({path:pdf,format:'A4',printBackground:true});
 assert.doesNotMatch(bytes.toString('latin1'),/\/Subtype\s*\/Image\b/);
 const viewer=await browser.newPage();const opened=await viewer.goto(pathToFileURL(resolve(pdf)).href);
 assert.equal(opened.status(),200);assert.equal(await viewer.evaluate(()=>document.contentType),'application/pdf');await viewer.close();
 const text=execFileSync('pdftotext',['-enc','UTF-8','-layout',pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
 for(const title of ['Ringkasan','Your Glow Up Look','Wajah & warna','Outfit','30 hari'])assert.ok(text.includes(title),title);
 assert.doesNotMatch(text,/Reset sesi|Ganti foto|Simpan PDF|Perbesar foto/);
 reports.push(report);
 if(id==='A'){
   await click(btn('Analisis ulang'));await page.locator('#report').waitFor({timeout:42000});
   await click(page.getByText('Ubah preferensi'));assert.equal(await page.locator('[name=age]').inputValue(),String(profile.age));
 }
 await click(btn('Reset sesi'));assert.ok(await page.locator('#photo').isDisabled());assert.equal(await page.locator('canvas').count(),0);
 await page.goto(url+'/report');await page.getByText('Mulai dengan foto.').waitFor();await page.close();console.log(id,width,'OK');
}
assert.deepEqual(issues,[]);assert.equal(reports.length,8);
const html=`<!DOCTYPE html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visora · Ulasan V3</title><style>body{margin:auto;max-width:1300px;padding:4vw;font:16px/1.55 system-ui;color:#12182b;background:#faf9f6}h1,h2{font:400 clamp(32px,4vw,56px) Georgia}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:24px}article{border-top:1px solid #999;padding:12px}img{display:block;width:100%;height:260px;object-fit:contain;background:white}a{color:#324e8a;margin-right:12px;display:inline-block;padding:6px 0}details{white-space:pre-line}summary{cursor:pointer;font-weight:bold;margin-top:14px}</style><h1>Visora · Delapan keseharian</h1><p>Profil dewasa sintetis. Analisis TF.js di browser, panduan lokal, tanpa inferensi eksternal. Foto uji dipakai ulang untuk jalur teknis, bukan bukti kecocokan setiap ciri atau hasil sesudah. Tautan demo memakai konteks tanpa foto.</p><main>${reports.map(r=>{
 const first=`${r.id}-${r.width}-summary.png`;
 return `<article><h2>${r.id} · ${escape(r.profile.job??'Profil minimal')}</h2><p>${escape(Object.values(r.profile).join(' · '))}</p><a href="${first}"><img src="${first}" alt="Ringkasan ${r.id}"></a><p>${escape(r.summary)}</p><a href="${r.id}.pdf">PDF</a><a href="${url}/sample-report?profile=${r.id}">Demo interaktif</a>${Object.entries(r.sections).filter(([k])=>k!=='summary').map(([k,t])=>`<details><summary>${escape(t.split('\n')[0])}</summary>${escape(t)}</details>`).join('')}<details><summary>Galeri ${r.width} px</summary>${shots.filter(s=>s.file.startsWith(r.id+'-')).map(s=>`<a href="${s.file}">${s.file}</a>`).join('')}</details></article>`;
}).join('')}</main></html>`;
await writeFile(`${dir}/review.html`,html);console.log('PASS',reports.length,shots.length);
}finally{await writeFile(`${dir}/results.json`,JSON.stringify({reports,shots,issues},null,2));await browser.close();}
