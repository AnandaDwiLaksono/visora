import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'vite';
import { fixturePng } from '../backend/fixture.ts';
import { styleSession } from '../backend/style-session.ts';
import { visionModel } from '../backend/provider.ts';
import { imageModel } from '../backend/image-provider.ts';
import { sha256 } from '../backend/outfit-review.ts';
import { buildPlan, imageBrief } from '../src/style-plan.ts';

const profile={head:['Hijab'],veil:['Pashmina'],drape:['Menutup dada'],glasses:['Tidak'],palette:['Pastel']};
const png=fixturePng(320,()=>[233,200,100]).split(',')[1];
const variant={line:'structured',focus:'texture',contrast:'balanced'} as const;
test('style: consent, reference, binding, repeat, clear, isolation and no retries',async t=>{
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
      return Response.json({model:visionModel,choices:[{finish_reason:'stop',message:{content:JSON.stringify(variant)}}]});
    }
    assert.equal(body.model,imageModel);assert.equal(body.image,`data:image/png;base64,${png}`);
    assert.equal(body.prompt,imageBrief(buildPlan(profile,null,variant),'hair'));
    const bytes=Buffer.from(fixturePng(512,()=>[calls,130,80]).split(',')[1],'base64');
    if(mode==='corrupt') bytes[41]^=1;
    const generated=bytes.toString('base64');
    return Response.json({model:imageModel,data:[{b64_json:generated}]});
  };
  const server=await createServer({configFile:false,envDir:false,envPrefix:[],server:{host:'127.0.0.1',port:0,hmr:false,cors:false},plugins:[styleSession(mock)],optimizeDeps:{noDiscovery:true}});
  t.after(()=>server.close());await server.listen();const addr=server.httpServer!.address();assert.ok(addr && typeof addr!=='string');
  const origin=`http://127.0.0.1:${addr.port}`;
  const post=(payload:object,source=origin)=>fetch(`${origin}/_visora/style`,{method:'POST',headers:{'Content-Type':'application/json','x-visora-intent':'style-v1',Origin:source},body:JSON.stringify(payload)});
  const session=randomUUID(),input={session,action:'vision',consent:true,adultSelfPhoto:true,profile,shape:null,png};
  for(const invalid of [{consent:false},{adultSelfPhoto:false},{profile:{...profile,gender:['Pria']}},{profile:{...profile,hair:['Comma hair']}},{png:'invalid'},{shape:'unknown'}])assert.equal((await post({...input,...invalid})).ok,false);
  assert.equal((await post(input,'https://example.invalid')).status,403);assert.equal(calls,0);
  const first=await post(input);assert.equal(first.status,200);const result=await first.json();
  assert.equal(result.reference,sha256(Buffer.from(png,'base64')));assert.deepEqual(result.variant,variant);
  assert.equal((await post(input)).ok,false);
  const img={action:'image',consent:true,session,slot:'hair',reference:result.reference,recommendation:result.recommendation};
  for(const invalid of [{consent:false},{recommendation:randomUUID()},{reference:'a'.repeat(64)},{session:randomUUID()},{slot:'glasses'},{slot:'missing'}])assert.equal((await post({...img,...invalid})).ok,false);
  assert.equal(calls,1);
  const ok=await post(img);assert.equal(ok.status,200);const output=await ok.json();assert.equal(output.output,sha256(Buffer.from(output.png,'base64')));
  assert.equal((await post(img)).ok,false);assert.equal(calls,2);
  mode='corrupt';assert.equal((await post({...img,replace:output.output})).status,502);
  mode='ok';assert.equal((await post({...img,replace:output.output})).status,200);
  assert.equal((await post({action:'clear',session})).ok,true);assert.equal((await post(img)).ok,false);
  for(mode of ['offline','bad']){const failed=await post({...input,session:randomUUID()});assert.equal(failed.ok,false);assert.doesNotMatch(await failed.text(),/material|PNG|model/i);}
  assert.equal(calls,6);
});
