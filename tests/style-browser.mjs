import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash,randomUUID } from 'node:crypto';
import { mkdir,mkdtemp,readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { visoraConfig } from '../vite.config.ts';
import { buildPlan,imageBrief } from '../src/style-plan.ts';
import { pages } from '../src/profile.ts';
import { gateway,visionModel } from '../backend/provider.ts';
import { imageModel } from '../backend/image-provider.ts';
const sha=data=>createHash('sha256').update(data).digest('hex');
const fixture=await readFile('artifacts/visora-mvp33/benchmark-01/input.png');
const atlas=await readFile('public/design-baseline/sample-atlas.webp');
assert.equal(sha(atlas),'bfbec21c58c16fa9a0ad0892d431bad4ab373605db44007ce95fbefd2286064a');
assert.equal(sha(fixture),'846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4');
const archive='artifacts/visora-main-live/runs/a5e5c2d5-e0b9-44fb-9633-147a65528865';
const data=await readFile(`${archive}/capture/manifest.json`);
assert.equal(sha(data),'2de3d911b814d431a0bbc5d95746831440f30ae1170b22c9ae119c51ce8099f5');
const outputs={};
for (const slot of ['hair','glasses','outfit','future10','future20']) {
  const png=await readFile(`${archive}/image-${slot}.png`);
  assert.equal(sha(png),JSON.parse(data).slots[slot].outputSha256);outputs[slot]=png.toString('base64');
}
const studio=await readFile('public/studio-models.webp');
assert.equal(sha(studio),'d902f9d9074b4543a500d11fdc7eedb7880635751d68f0e3ecf2a989ff1cb231');
const dir=`artifacts/studio-v2/replay-${randomUUID()}`;
await mkdir(dir,{recursive:true});console.log(dir);
const profiles={
  T03:{gender:['Pria'],head:['Rambut terlihat'],goals:['Rambut','Outfit'],hair:['Comma hair'],target:['Pendek'],time:['<5 menit'],styles:['Formal'],fit:['Slim'],occasion:['Kantor']},
  T04:{gender:['Wanita'],head:['Rambut terlihat'],goals:['Warna','Rambut'],expression:['Feminin'],length:['Panjang'],hair:['Layer lembut'],styles:['Elegan'],palette:['Pastel']},
  T08:{gender:['Wanita'],head:['Hijab'],goals:['Hijab','Outfit','Kacamata'],veil:['Pashmina'],fabric:['Katun'],drape:['Menutup dada'],glasses:['Harian'],frame:['Persegi lembut'],frameColor:['Grafit'],styles:['Modest'],palette:['Pastel'],top:['Blus'],bottom:['Celana lebar'],fit:['Loose'],size:['XL']},
  T11:{expression:['Netral'],goals:['Gaya personal'],glasses:['Tidak']},
};
const variant={line:'structured',contrast:'distinct',focus:'neckline'};
let active,slot,failure='',calls=0;
const mock=async (url,init)=>{
  calls++;
  const payload=JSON.parse(init.body);
  if(String(url)===`${gateway}/chat/completions`){
    assert.equal(payload.model,visionModel);
    const {profile}=JSON.parse(payload.messages[1].content[0].text);
    assert.deepEqual(profile,active);
    assert.ok(!('gender' in profile || 'size' in profile));
    reference=payload.messages[1].content[1].image_url.url;
    if(failure==='timeout') return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(Error('cancelled'))));
    if(failure==='invalid') return Response.json({});
    return Response.json({model:visionModel,choices:[{finish_reason:'stop',message:{content:JSON.stringify(variant)}}]});
  }
  assert.equal(String(url),`${gateway}/images/generations`);assert.equal(payload.model,imageModel);
  assert.equal(payload.image,reference);
  if(failure==='image') return new Response(null,{status:503});
  assert.ok(payload.prompt.includes(imageBrief(buildPlan(active,null,variant),slot)));
  const checks=Object.fromEntries(['subject','headCoverage','hairTexture','colors','eyewear','accessories','outfitCoverage','constraints'].map(k=>[k,k==='subject'?'mismatch':'not-visible']));
  const review={slot,request:new Headers(init.headers).get('x-visora-style-request'),reference:sha(Buffer.from(reference.split(',')[1],'base64')),brief:sha(payload.prompt),output:sha(Buffer.from(outputs[slot],'base64')),checks};
  return Response.json({model:imageModel,data:[{b64_json:outputs[slot]}]},{headers:{'x-visora-style-review':JSON.stringify(review)}});
};
let reference;
globalThis.fetch=()=>{throw Error('Unexpected server fetch');};
const cfg=visoraConfig(undefined,undefined,undefined,mock)({command:'serve',mode:'development',isPreview:false});
const server=await createServer({...cfg,configFile:false,server:{...cfg.server,host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','zod']}});
const native=process.argv.includes('--native-kiosk');
const args=['--disable-background-networking','--disable-component-update'];
let kiosk;
if(native){
  const tmp=await mkdtemp(resolve(process.env.VISORA_TEST_SCRATCH ?? 'artifacts/visora-local-mvp','visora-style-print-'));
  await mkdir(`${tmp}/Default`);
  await writeFile(`${tmp}/Default/Preferences`,JSON.stringify({savefile:{default_directory:resolve(dir)},printing:{print_preview_sticky_settings:{appState:JSON.stringify({version:2,recentDestinations:[{id:'Save as PDF',origin:'local',account:''}],selectedDestinationId:'Save as PDF',isHeaderFooterEnabled:false})}}}));
  kiosk=await chromium.launchPersistentContext(tmp,{channel:'chrome',headless:false,args:[...args,'--kiosk-printing'],serviceWorkers:'block',hasTouch:true,reducedMotion:'reduce'});
}
const browser=kiosk?.browser() ?? await chromium.launch({channel:'chrome',args});
try {
  await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  const ctx=kiosk ?? await browser.newContext({hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[],posts=[],summary=[];
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.route('**/*',r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin!==origin || (req.method()!=='GET' && url.pathname!=='/_visora/style')) {errors.push(url.pathname);return r.abort();}
    if(req.method()==='POST') posts.push(req.postDataJSON().action);
    return r.continue();
  });
  const page=await ctx.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  page.on('response',r=>{if(r.status()>=400) console.log(r.status(),new URL(r.url()).pathname);});
  await page.goto(origin+'/upload',{timeout:60000});
  const face=Buffer.from(await page.evaluate(async b64=>{
    const image=await createImageBitmap(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'image/png'}));
    const canvas=document.createElement('canvas');canvas.width=canvas.height=640;
    canvas.getContext('2d').drawImage(image,65,32,310,310,0,0,640,640); image.close();
    return canvas.toDataURL().split(',')[1];
  },fixture.toString('base64')),'base64');
  await page.locator('#photo-permission').check();await page.locator('#photo').setInputFiles({name:'test.png',mimeType:'image/png',buffer:face});
  await page.locator('.body-reference summary').click();await page.locator('.body-reference input[type=checkbox]').check();
  await page.locator('#body-photo').setInputFiles({name:'test.png',mimeType:'image/png',buffer:fixture});
  await page.getByText(/Foto seluruh tubuh terpilih/).waitFor();await page.locator('.body-reference input[type=checkbox]').uncheck();
  assert.equal(await page.locator('.body-preview').count(),0);
  const next=()=>page.locator('[data-next]').click();
  const set=async(key,val)=>{
    const field=page.locator(`[name="${key}"]`).first();const details=field.locator('xpath=ancestor::details');
    if(await details.count() && !await field.isVisible()) await details.locator('summary').click();
    if(key==='frameColor')await field.selectOption(val);else await page.locator(`input[name="${key}"][value="${val}"]`).check();
  };
  const report=page.locator('#report');
  for(const [id,p] of Object.entries(profiles)) {
    console.log(id);
    if(id!=='T03'){
      await button('Reset sesi').click();assert.equal(await report.count(),0);
      const portrait=await page.evaluate(async({data,covered,masked})=>{
        const img=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/webp'}));
        const c=document.createElement('canvas');c.width=c.height=836;
        const g=c.getContext('2d',{alpha:false});g.scale(2,2);g.translate(209,209);g.rotate((masked?-10:12)*Math.PI/180);g.translate(-209,-209);
        g.drawImage(img,masked||covered?836:418,masked?836:0,418,418,0,0,418,418);img.close();
        // Occlusion stress test, not a generated hijab or a quality reference.
        if(masked){g.beginPath();g.rect(0,0,418,418);g.ellipse(250,143,90,110,0,0,Math.PI*2);g.fillStyle='#474568';g.fill('evenodd');}
        return c.toDataURL().split(',')[1];
      },{data:(id==='T11'?atlas:studio).toString('base64'),covered:id==='T08',masked:id==='T11'});
      await page.locator('#photo-permission').check();await page.locator('#photo').setInputFiles({name:'atlas.png',mimeType:'image/png',buffer:Buffer.from(portrait,'base64')});
    }
    await button('Lanjut ke kuis').click();
    await page.setViewportSize({width:390,height:844});
    for(const [index,group] of pages(p).entries()){
      for(const key of group.keys){
        const selected=page.locator(`input[name="${key}"]:checked`);
        for(const value of await selected.evaluateAll(els=>els.map(el=>el.value))) {
          if(key==='goals' || !p[key]?.includes(value)) await page.locator(`input[name="${key}"][value="${value}"]`).click();
        }
        for(const val of p[key]??[]) await set(key,val);
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(id==='T08') await page.screenshot({path:`${dir}/quiz-${index}.png`,fullPage:true});await next();
    }
    await page.locator('.analysis-card .status[data-tone=error],#report').first().waitFor({timeout:45000});
    assert.equal(await page.locator('.analysis-card .status[data-tone=error]').count(),0,await page.locator('body').innerText());
    await report.waitFor();assert.equal(posts.length,0);
    const plan=buildPlan(p);assert.equal(await page.locator('#overview h1').innerText(),plan.cards[plan.primary].title);
    const shown=['outfit','profile','grooming',...plan.slots.filter(x=>x==='hair'||x==='glasses')];
    for(const k of shown)assert.equal(await page.locator(`#${k} :is(h1,h2)`).textContent(),plan.cards[k].title);
    for(const width of [390,1440]){
      await page.setViewportSize({width,height:width===390?844:900});await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:`${dir}/${id}-${width}.png`,fullPage:true,mask:[report.locator('canvas')],maskColor:'#dfe4f1'});
    }
    const file=`${dir}/Visora-${id}.pdf`;
    const pdf=await page.pdf({path:file,format:'A4',preferCSSPageSize:true,printBackground:true});
    const text=execFileSync('pdftotext',['-enc','UTF-8',file,'-'],{encoding:'utf8'});
    assert.doesNotMatch(pdf.toString('latin1'),/\/Subtype\s*\/Image\b/);
    assert.doesNotMatch(text,/Izinkan|Simpan PDF|Analisis ulang|UUID|landmark|hanya foto sintetis|persetujuan|server komputer/i);
    for(const k of shown)assert.ok(text.replace(/\s+/g,' ').includes(plan.cards[k].title),k);
    assert.match(pdf.toString('latin1'),/\/MediaBox\s*\[0 0 59[45][.\d]* 84[12][.\d]*\]/);
    const sections=text.trim().split('\f');assert.ok(sections.every(s=>s.trim().length>100));
    summary.push({id,pages:sections.length,primary:plan.primary,sha:sha(pdf)});
    if(native && id==='T08'){
      await page.evaluate(()=>{document.title='Visora Gaya Personal';});
      await button('Simpan PDF').evaluate(el=>{setTimeout(()=>el.click(),0);});
      const saved=`${dir}/Visora Gaya Personal.pdf`,end=Date.now()+30000;
      while(Date.now()<end && !(await readFile(saved).catch(()=>null))?.toString('latin1').includes('%%EOF'))await page.waitForTimeout(300);
      const content=execFileSync('pdftotext',['-enc','UTF-8',saved,'-'],{encoding:'utf8'});
      assert.match(content,/Pashmina/);assert.doesNotMatch(content,/Simpan PDF|Izinkan|Reset sesi|persetujuan|hanya foto sintetis/);
      assert.doesNotMatch((await readFile(saved)).toString('latin1'),/\/Subtype\s*\/Image\b/);
    }
  }
  const second=await ctx.newPage();await second.goto(origin+'/report');await second.locator('h1').waitFor();assert.equal(await second.locator('#report').count(),0);await second.close();
  await page.getByRole('link',{name:'Ubah preferensi'}).click();await set('head','Hijab');await set('goals','Hijab');await next();await next();await set('veil','Pashmina');await set('drape','Menutup dada');await set('glasses','Harian');await next();
  active={...profiles.T11,head:['Hijab'],goals:['Gaya personal','Hijab'],veil:['Pashmina'],drape:['Menutup dada'],glasses:['Harian']};
  const consent=page.getByRole('checkbox',{name:/Simulasikan persetujuan/}), grant=button('Izinkan satu analisis Vision');
  assert.equal(await grant.isDisabled(),true);await consent.check();await consent.uncheck();assert.equal(posts.length,0);
  failure='invalid';await consent.check();await grant.click();await page.locator('[role=alert]').waitFor();assert.equal(calls,1);
  failure='timeout';await consent.check();await grant.click();await button('Batalkan permintaan').click();await page.locator('[role=alert]').waitFor();
  failure='';await consent.check();await grant.click();await page.getByText(/Rekomendasi siap/).waitFor();
  const aiPlan=buildPlan(active,null,variant);
  assert.equal(await page.locator('#outfit h1').innerText(),aiPlan.cards.outfit.title);
  const simulated=await page.pdf({path:`${dir}/Visora-Simulasi.pdf`,format:'A4',preferCSSPageSize:true});
  const simulatedText=execFileSync('pdftotext',['-enc','UTF-8',`${dir}/Visora-Simulasi.pdf`,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
  assert.ok(simulatedText.includes(aiPlan.cards.outfit.title));assert.match(simulatedText,/Simulasi dengan panduan gaya/);
  assert.doesNotMatch(simulatedText,/Izinkan|Simpan PDF|hanya foto sintetis|persetujuan/i);
  assert.doesNotMatch(simulated.toString('latin1'),/\/Subtype\s*\/Image\b/);
  // A male archive cannot establish a match for this covered reference. Never display it.
  for(slot of ['hair','glasses','outfit','future10']){
    await button(({hair:'Hijab',glasses:'Kacamata',outfit:'Outfit',future10:'Future Look'})[slot]).click();
    const section=page.locator(`[data-slot="${slot}"]`);
    if(slot==='glasses'){
      failure='image';await section.locator('button').first().click();await page.locator('[role=alert]').waitFor();assert.equal(await report.locator('img').count(),0);failure='';
    }
    await section.locator('button').first().click();await section.getByText(/tidak sesuai dan disembunyikan/).waitFor();assert.equal(await section.locator('img').count(),0);
  }
  assert.equal(await page.locator('[data-slot=future20] button').count(),0);
  assert.equal(await page.locator('[data-slot] img').count(),0);
  await button('Reset sesi').click();assert.equal(await report.count(),0);assert.deepEqual(errors,[]);
  const pdfPage=await browser.newPage();
  for(const {id} of [...summary,{id:'Simulasi'}]){
    const opened=await pdfPage.goto(pathToFileURL(resolve(dir,`Visora-${id}.pdf`)).href);
    assert.equal(opened.status(),200);assert.equal(await pdfPage.evaluate(()=>document.contentType),'application/pdf');
  }
  if(native)assert.equal((await pdfPage.goto(pathToFileURL(resolve(dir,'Visora Gaya Personal.pdf')).href)).status(),200);
  // Separate feasibility specimen. Never source artwork from the app session.
  const specimen=await browser.newPage();
  await specimen.setContent(`<style>@page{size:A4;margin:18mm}body{font:14pt system-ui;color:#232329}img{width:88mm;height:88mm;object-fit:cover;object-position:0 0}article{break-inside:avoid}</style><article><h1>Visora · Studi cetak sintetis</h1><p>Uji tata letak saja. Bukan laporan atau rekomendasi personal.</p><img alt="Atlas ilustrasi fiktif" src="data:image/webp;base64,${atlas.toString('base64')}"><p>Contoh ilustrasi fiktif. Ekspor personal tidak memuat gambar.</p></article>`);
  const opt=await specimen.pdf({path:`${dir}/Studi-sintetis.pdf`,format:'A4',preferCSSPageSize:true});
  assert.match(opt.toString('latin1'),/\/Subtype\s*\/Image\b/);
  assert.equal((opt.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length,1);
  const result={browser:browser.version(),native,summary,posts,calls,errors,images:'archived negative control; rejected, not personalized'};
  await writeFile(`${dir}/results.json`,JSON.stringify(result,null,2));console.log(result);
} finally {await browser.close();await server.close();}
