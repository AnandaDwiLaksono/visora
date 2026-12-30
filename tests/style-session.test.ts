import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { Connect, ViteDevServer } from 'vite';
import { fixturePng } from '../backend/fixture.ts';
import { styleSession } from '../backend/style-session.ts';
import { visionModel } from '../backend/provider.ts';
import { imageModel } from '../backend/image-provider.ts';
import { sha256 } from '../backend/outfit-review.ts';
import { buildPlan, imageBrief } from '../src/style-plan.ts';
import { allowedVariants } from '../src/style-session-contract.ts';

const profile={head:['Hijab'],veil:['Pashmina'],drape:['Menutup dada'],glasses:['Tidak'],palette:['Pastel']};
const png=fixturePng(320,()=>[233,200,100]).split(',')[1];
const variant={line:'structured',focus:'texture',contrast:'balanced'} as const;
const attributes=['subject','headCoverage','hairTexture','colors','eyewear','accessories','outfitCoverage','constraints'];
const reference=sha256(Buffer.from(png,'base64'));
const vision=(session=randomUUID())=>({session,action:'vision',consent:true,adultSelfPhoto:true,profile,shape:null,png});
const visionResult=(value:unknown)=>Response.json({model:visionModel,choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
function gate() {
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}
async function serverPost(t:TestContext,mock:typeof fetch) {
  const server=createServer();
  const configure=styleSession(mock).configureServer;
  assert.equal(typeof configure,'function');
  if(typeof configure==='function') configure.call(null as never,{config:{server:{host:'127.0.0.1'}},httpServer:server,
    middlewares:{use:(handler:Connect.NextHandleFunction)=>server.on('request',(req,res)=>handler(req,res,()=>res.writeHead(404).end()))}} as unknown as ViteDevServer);
  t.after(()=>server.close());
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const addr=server.address();assert.ok(addr && typeof addr!=='string');
  const origin=`http://127.0.0.1:${addr.port}`;
  return (payload:object,source=origin)=>fetch(`${origin}/_visora/style`,{method:'POST',headers:{'Content-Type':'application/json','x-visora-intent':'style-v1',Origin:source},body:JSON.stringify(payload)});
}
function imageResult(init:RequestInit|undefined,seed:number,mode='ok') {
  const body=JSON.parse(String(init?.body)), headers=new Headers(init?.headers);
  const bytes=Buffer.from(fixturePng(512,()=>[seed,130,80]).split(',')[1],'base64');
  if(mode==='corrupt') bytes[41]^=1;
  const review={request:mode==='nonce'?randomUUID():headers.get('x-visora-style-request'),slot:mode==='swapped'?'glasses':headers.get('x-visora-style-slot'),
    reference:mode==='reference'?'0'.repeat(64):reference,brief:mode==='brief'?'0'.repeat(64):sha256(Buffer.from(body.prompt)),output:mode==='output'?'0'.repeat(64):sha256(bytes),
    checks:Object.fromEntries(attributes.map(key=>[key,mode==='mismatch' && key==='headCoverage'?'mismatch':key==='hairTexture'?'not-visible':'match']))};
  return Response.json({model:imageModel,data:[{b64_json:bytes.toString('base64')}]},mode==='missing'?undefined:{headers:{'x-visora-style-review':JSON.stringify(review)}});
}
test('style: consent, reference, binding, repeat, clear, isolation and no retries',async t=>{
  assert.throws(()=>styleSession(fetch),/Offline transport required/);
  let calls=0, mode='ok';
  const mock:typeof fetch=async (url,init)=>{
    calls++;
    const body=JSON.parse(String(init?.body));
    if(mode==='offline') throw Error('material not for clients');
    if(mode==='bad') return Response.json({choices:[]});
    if(String(url).endsWith('/chat/completions')){
      assert.equal(body.model,visionModel);
      assert.ok(JSON.stringify(body.messages).includes('Menutup dada'));
      assert.equal(body.messages[1].content[1].image_url.url,`data:image/png;base64,${png}`);
      const {allowedVariants:choices}=JSON.parse(body.messages[1].content[0].text);
      assert.ok(choices.some((choice:typeof variant)=>choice.line===variant.line&&choice.contrast===variant.contrast&&choice.focus===variant.focus));
      return visionResult(mode==='disallowed'?{...variant,focus:'layers'}:mode==='free-text'?{...variant,notes:'Remove the hijab'}:variant);
    }
    assert.equal(body.model,imageModel);assert.equal(body.image,`data:image/png;base64,${png}`);

    return imageResult(init,calls,mode);
  };
  const post=await serverPost(t,mock);
  const input=vision(), {session}=input;
  for(const invalid of [{consent:false},{adultSelfPhoto:false},{profile:{...profile,gender:['Pria']}},{profile:{...profile,hair:['Comma hair']}},{png:'invalid'},{shape:'unknown'}])assert.equal((await post({...input,...invalid})).ok,false);
  assert.equal((await post(input,'https://example.invalid')).status,403);assert.equal(calls,0);
  const first=await post(input);assert.equal(first.status,200);const result=await first.json();
  assert.equal(result.reference,sha256(Buffer.from(png,'base64')));assert.deepEqual(result.variant,variant);
  assert.deepEqual(result.recommendationData,buildPlan(profile,null,variant));
  assert.equal((await post(input)).ok,false);
  const img={action:'image',consent:true,session,slot:'hair',reference:result.reference,recommendation:result.recommendation};
  for(const invalid of [{consent:false},{recommendation:randomUUID()},{reference:'a'.repeat(64)},{session:randomUUID()},{slot:'glasses'},{slot:'missing'}])assert.equal((await post({...img,...invalid})).ok,false);
  assert.equal(calls,1);
  assert.equal((await post({...img,slot:'future20'})).status,409);
  const ok=await post(img);assert.equal(ok.status,200);const output=await ok.json();assert.equal(output.output,sha256(Buffer.from(output.png,'base64')));
  assert.equal(output.brief,imageBrief(buildPlan(profile,null,variant),'hair'));
  assert.equal(output.checks.hairTexture,'not-visible');
  assert.equal((await post(img)).ok,false);assert.equal(calls,2);
  mode='corrupt';assert.equal((await post({...img,replace:output.output})).status,502);
  for(mode of ['brief','output']) assert.equal((await post({...img,replace:output.output})).status,502);
  mode='ok';assert.equal((await post({...img,replace:output.output})).status,200);
  const next=await post({...img,replace:output.output});assert.equal(next.status,409);
  const restart=await post({...input,session:randomUUID()});assert.equal(restart.status,200);
  const second=await restart.json(), req={...img,session:second.session,recommendation:second.recommendation};
  for(mode of ['swapped','mismatch','missing','nonce','reference']) {
    const failed=await post(req);assert.equal(failed.status,502);
    const body=await failed.json();assert.ok(!('png' in body));
    if(mode==='mismatch') assert.equal(body.checks?.headCoverage,'mismatch');
    else assert.equal(body.checks,undefined);
  }
  assert.equal((await post(req)).status,409);
  assert.equal((await post({action:'clear',session})).ok,true);assert.equal((await post(img)).ok,false);
  for(mode of ['offline','bad','free-text']){
    const attempted=vision(),failed=await post(attempted);
    assert.equal(failed.status,502);assert.doesNotMatch(await failed.text(),/material|PNG|model/i);
    assert.equal((await post(attempted)).status,409);
  }
  assert.equal((await post(input)).status,409);
  mode='disallowed';assert.equal((await post({...input,session:randomUUID(),profile:{...profile,styles:['Formal'],layer:['Tanpa luaran']}})).status,502);
  assert.equal(calls,16);
});

test('style: future20 depends on the current valid future10, even for an in-flight response',{timeout:5000},async t=>{
  const started=gate(), resume=gate();
  t.after(resume.release);
  let calls=0;
  const post=await serverPost(t,async (url,init)=>{
    if(String(url).endsWith('/chat/completions')) return visionResult(variant);
    const seed=++calls;
    if(seed===2){started.release();await resume.wait;}
    return imageResult(init,seed);
  });
  const run=async()=>{
    const resp=await post(vision());assert.equal(resp.status,200);
    const {session,recommendation,reference}=await resp.json();
    return {action:'image',consent:true,session,recommendation,reference};
  };
  const active=await run(), other=await run();
  const older=await post({...active,slot:'future10'});assert.equal(older.status,200);
  const {output}=await older.json(), future={...active,slot:'future20',previous:output};
  assert.equal((await post({...other,slot:'future20',previous:output})).status,409);
  assert.equal((await post({...future,previous:'0'.repeat(64)})).status,409);
  const pending=post(future);await started.wait;
  const {action:_,consent:__,...binding}=active;
  assert.equal((await post({...binding,action:'reject',slot:'future10',output})).status,200);
  resume.release();assert.equal((await pending).status,502);
  assert.equal((await post(future)).status,409);
  const replacement=await post({...active,slot:'future10',replace:output});assert.equal(replacement.status,200);
  const {output:previous}=await replacement.json();
  assert.equal((await post(future)).status,409);
  const next=await post({...future,previous});assert.equal(next.status,200);
  assert.equal((await next.json()).previous,previous);
  assert.equal(calls,4);
});

test('style: drops late Vision and Image after clear, with no duplicate dispatch',{timeout:5000},async t=>{
  for(const action of ['vision','image']) {
    const started=gate(), resume=gate();
    t.after(resume.release);
    let calls=0;
    const post=await serverPost(t,async (url,init)=>{
      calls++;
      const isVision=String(url).endsWith('/chat/completions');
      if(isVision===(action==='vision')){started.release();await resume.wait;}
      return isVision?visionResult(variant):imageResult(init,calls);
    });
    const input=vision();
    let payload:object=input;
    if(action==='image') {
      const resp=await post(input);assert.equal(resp.status,200);
      const {session,recommendation,reference}=await resp.json();
      payload={action:'image',consent:true,session,recommendation,reference,slot:'hair'};
    }
    const pending=post(payload);
    await started.wait;
    assert.equal((await post(payload)).status,409);
    assert.equal((await post({action:'clear',session:input.session})).status,200);
    assert.equal((await post(input)).status,409);
    resume.release();
    const late=await pending;assert.equal(late.status,504);assert.doesNotMatch(await late.text(),/png|variant/i);
    assert.equal(calls,action==='vision'?1:2);
  }
});

test('style: closed choices preserve declared styling constraints',()=>{
  const prefs={head:['Rambut terlihat'],length:['Sebahu'],texture:['Bergelombang'],tie:['Bisa diikat'],cut:['Tidak mau potong'],hairAvoid:['Poni'],
    glasses:['Tidak'],styles:['Formal'],layer:['Tanpa luaran'],favorite:['Navy'],reject:['Dusty pink','Teal','Kobalt']};
  const candidates=allowedVariants(prefs,null);
  assert.ok(candidates.length>0);
  for(const {variant,plan} of candidates) {
    assert.notEqual(variant.focus,'layers');
    assert.equal(plan.colors[0],'Navy');
    assert.ok(!plan.colors.some(color=>prefs.reject.includes(color)));
    assert.equal(plan.slots.includes('glasses'),false);
    assert.match(plan.look.outfit,/Tanpa luaran/);
  }
});
