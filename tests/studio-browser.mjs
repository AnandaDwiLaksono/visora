import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {visoraConfig} from '../vite.config.ts';
import {pages} from '../src/profile.ts';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=`artifacts/studio-v2/${randomUUID()}`;
await mkdir(dir,{recursive:true}); console.log(dir);
const cfg=visoraConfig()({command:'serve',mode:'development',isPreview:false});
const server=await createServer({...cfg,configFile:false,envFile:false,server:{...cfg.server,host:'127.0.0.1',port:0,hmr:false},
 optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','zod']}});
await server.listen();const url=server.resolvedUrls.local[0];
const browser=await chromium.launch({channel:'chrome'});
const profiles={
 A:{head:['Rambut terlihat'],goals:['Rambut','Outfit'],gender:['Pria'],occasion:['Kantor'],time:['5–10 menit'],styles:['Elegan','Minimalis'],favorite:['Navy'],length:['Pendek'],hair:['Belahan 60:40'],texture:['Bergelombang'],hairAvoid:['Poni'],glasses:['Harian']},
 B:{head:['Rambut terlihat'],goals:['Rambut'],gender:['Wanita'],cut:['Tidak mau potong'],length:['Sebahu'],tie:['Bisa diikat'],layer:['Tanpa luaran']},
 C:{head:['Hijab'],goals:['Hijab'],occasion:['Olahraga'],drape:['Menutup dada'],coverage:['Menutup pinggul'],glasses:['Harian']},
 D:{time:['<5 menit'],glasses:['Tidak']},empty:{}
};
const metrics=[],errors=[];
try {
for(const [id,width] of Object.entries({A:1440,B:390,C:768,D:320,empty:1024})){
 const p=await browser.newPage({viewport:{width,height:width<500?844:900},hasTouch:width<800,reducedMotion:'reduce'});
 p.setDefaultTimeout(6500);
 p.setDefaultNavigationTimeout(60000);
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,100));});
 await p.route('**/*',r=>{const q=r.request();if(!q.url().startsWith(url)||q.method()!=='GET'){errors.push(q.method()+' blocked');return r.abort();}return r.continue();});
 const click=async l=>width<800?l.tap():l.click();
 const button=name=>p.getByRole('button',{name,exact:true});
 async function snap(stage){
   await p.evaluate(()=>document.fonts.ready);
   const dims=await p.evaluate(()=>({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}));
   metrics.push({id,width,stage,...{content:dims.width,height:dims.height}});
   await p.screenshot({path:`${dir}/${width}-${stage}.png`,fullPage:true});
   assert.ok(dims.width<=width,`${stage} ${width} overflow ${dims.width}`);
 }
 await p.goto(url);await p.locator('.opening').waitFor();await snap('home');
 await click(p.locator('.triptych button').nth(2));await click(button('Outfit'));await click(p.locator('.enlarge'));await p.keyboard.press('Escape');await snap('sample');
 await click(p.locator('.opening a'));await snap('photo');
 assert.ok(await p.locator('#photo').isDisabled());await p.locator('#photo-permission').focus();await p.keyboard.press('Space');
 const data=await p.evaluate(async id=>{
   const img=new Image();img.src='/studio-models.webp';await img.decode();
   if(id==='A'){
    const c=document.createElement('canvas');c.width=c.height=640;
    const g=c.getContext('2d',{alpha:false});g.translate(320,320);g.rotate(-4*Math.PI/180);g.translate(-320,-320);
    g.drawImage(img,-16*640/386,-16*640/386,img.width*640/386,img.height*640/386);
    return c.toDataURL().split(',')[1];
   }
   const c=document.createElement('canvas');c.width=c.height=836;
   const g=c.getContext('2d',{alpha:false});g.scale(2,2);g.fillStyle='#eeeae4';g.fillRect(0,0,418,418);
   g.translate(209,209);g.rotate(12*Math.PI/180);g.translate(-209,-209);
   g.drawImage(img,id==='C'?836:418,0,418,418,0,0,418,418);
   return c.toDataURL().split(',')[1];
 },id);
 const file={name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};
 if(id==='A'){
   await p.locator('#photo').setInputFiles({...file,buffer:Buffer.from('invalid')});await p.locator('[data-tone=error]').waitFor();await snap('error');
 }
 await p.locator('#photo').setInputFiles(file);await p.locator('.preview').waitFor();await snap('ready');
 if(id==='empty')await click(button('Analisis tanpa kuis'));
 else {
  await click(p.getByRole('button',{name:/Lanjut ke kuis/}));
  const profile=profiles[id];let n=0;
  for(const group of pages(profile)){
   await p.getByText(group.title,{exact:true}).waitFor();await snap('quiz'+(++n));
   if(id==='A' && n===2){
    await click(button('Kembali'));assert.ok(await p.locator('input[name=head][value="Rambut terlihat"]').isChecked());
    await click(button('Lanjut'));await p.waitForFunction(()=>document.activeElement?.id==='quiz-title');
   }
   for(const k of group.keys)for(const value of profile[k]??[]){
    const input=p.locator(k==='favorite'?`select[name=${k}]`:`input[name=${k}][value="${value}"]`);
    const details=input.locator('xpath=ancestor::details');if(await details.count() && !await input.isVisible())await click(details.locator('summary'));
    if(k==='favorite')await input.selectOption(value);else await click(input);
   }
   await click(p.locator('[data-next]'));
  }
 }
 if(await p.locator('.analysis-card').count()) await snap('analysis');
 await p.locator('#report,.analysis-card [data-tone=error]').waitFor({timeout:35000});assert.ok(await p.locator('#report').count(),(await p.locator('body').innerText()).slice(-550));
 await snap('report');const title=await p.locator('#report h1').innerText();console.log(id,width,title);
 if(id==='A'){
   assert.match(title,/60:40/);
   await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
   await click(button('Salin catatan'));assert.match(await p.evaluate(()=>window.copied),/low taper/);
 }
 if(id==='B')assert.match(title,/Ikat rendah/);
 if(id==='C')assert.match(title,/Menutup dada/);
 if(id==='D')assert.equal(await button('Kacamata').count(),0);
 await click(p.locator('.enlarge'));await p.locator('dialog canvas').waitFor();await p.keyboard.press('Escape');
 for(const tab of ['Outfit','Warna','Rutinitas']){await click(button(tab));await snap(tab);}
 await click(p.locator('#grooming input').first());assert.ok(await p.locator('#grooming input').first().isChecked());
 const pdf=`${dir}/${id}.pdf`;const bytes=await p.pdf({path:pdf,format:'A4',printBackground:true});
 assert.doesNotMatch(bytes.toString('latin1'),/\/Subtype\s*\/Image\b/);
 const viewer=await browser.newPage();const opened=await viewer.goto(pathToFileURL(resolve(pdf)).href);
 assert.equal(opened.status(),200);assert.equal(await viewer.evaluate(()=>document.contentType),'application/pdf');await viewer.close();
 const text=execFileSync('pdftotext',['-enc','UTF-8','-layout',pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
 assert.ok(text.includes(title.replace(/\s+/g,' ')));assert.match(text,/Rutinitas/);assert.match(text,/Warna/);assert.doesNotMatch(text,/Reset sesi|Ganti foto|Simpan PDF/);
 if(id==='B')assert.doesNotMatch(text,/salon|barber|potong|makeup|blazer/i);
 if(id==='A'){
  for(const time of ['<5 menit','>20 menit']){
   await click(p.getByText('Ubah preferensi'));await click(button('Lanjut'));await click(p.locator(`input[name=time][value="${time}"]`));await click(button('Bantu pilihkan'));
   const instruction=await p.locator('#hair .rule').innerText();assert.match(instruction,time.startsWith('<')?/kering alami/:/per bagian/);
   await snap(time.startsWith('<')?'fast':'slow');
  }
  await click(p.getByText('Ubah preferensi'));await click(p.locator('input[value=Hijab][name=head]'));await click(button('Bantu pilihkan'));await p.locator('#report').waitFor();assert.equal(await button('Rambut').count(),0);assert.equal(await button('Salin catatan').count(),0);
  await click(p.getByText('Ganti foto'));await p.locator('#photo').setInputFiles(file);await p.locator('.preview').waitFor();await click(p.getByRole('button',{name:/Lanjut ke kuis/}));assert.equal(await p.locator('input:checked').count(),0);
 }
 await click(button('Reset sesi'));assert.equal(await p.locator('canvas').count(),0);assert.ok(await p.locator('#photo').isDisabled());
 await p.goto(url+'report');await p.getByText('Mulai dengan foto.').waitFor();await p.close();
}
assert.deepEqual(errors,[]);console.log('PASS',metrics.length);
}finally{await writeFile(`${dir}/metrics.json`,JSON.stringify({metrics,errors},null,2));await browser.close();await server.close();}
