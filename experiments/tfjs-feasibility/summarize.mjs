import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const current=read('evidence/browser-results.json');
const base=read('../ai-feasibility/evidence/browser-results.json');
const modules=read('../ai-feasibility/evidence/module-integration.json');
const pct=(values,p)=>values.length?Number([...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1].toFixed(1)):null;
const stats=xs=>({n:xs.length,p50:pct(xs,.5),p95:pct(xs,.95)});
const time=(samples,key='totalMs')=>stats(samples.map(x=>x[key]).filter(Number.isFinite));
const statuses=xs=>xs.reduce((counts,x)=>(counts[x.status]=(counts[x.status]??0)+1,counts),{});
const pair=(path,v)=>[path,v.gzip];
const inventory=current.inventory;
const manifest=Object.fromEntries(Object.entries(inventory).map(([k,v])=>pair(k,v)));
const paths=Object.keys(manifest);
const sum=keys=>keys.reduce((s,k)=>s+manifest[k],0);
let total=0,matchRaw=0,matchRetest=0,review=0;
const summary={shell:sum(['/','/app.mjs','/photo.mjs']),cpuAssets:sum(paths.filter(p=>!p.startsWith('/wasm/')&&p!=='/algorithms.mjs')),wasmAssets:sum(paths.filter(p=>!p.startsWith('/wasm/')&&p!=='/algorithms.mjs'))+sum(['/wasm/backend.js','/wasm/tfjs-backend-wasm-simd.wasm']),allAssets:sum(paths),algorithms:manifest['/algorithms.mjs'],browsers:{}};
const audit=net=>{
 const requests=net.filter(r=>r.kind==='request');
 return {requests:requests.length,paths:[...new Set(requests.map(r=>r.path))],unexpected:net.filter(r=>r.kind==='denied'||r.kind==='websocket-denied'||r.kind==='request'&&(!Object.hasOwn(inventory,r.path)||r.body||r.method!=='GET'||r.query&&r.path!=='/')).length,
 phases:Object.fromEntries([...new Set(requests.map(r=>r.phase))].map(p=>[p,requests.filter(r=>r.phase===p).length]))};
};
for(const [name,b] of Object.entries(current.browsers)){
  assert(!b.error,`${name}: ${b.error}`);const mp=base.browsers[name],cpu=b.backends.cpu;
  assert.equal(b.version,mp.version);assert.equal(current.cpu,base.cpu);assert.equal(current.os,base.os);assert.equal(current.ram,base.ramBytes);
  assert.equal(cpu.cold.length,20);assert.equal(cpu.warm.length,20);
  assert(cpu.cold.concat(cpu.warm).every(x=>x.backend==='cpu'&&x.status==='accepted'&&x.landmarkCount[0]===478));
  assert.deepEqual(Object.keys(cpu.cases),Object.keys(mp.cases));
  const photo=Object.fromEntries(Object.entries(cpu.cases).map(([key,x])=>{
    assert.equal(x.expected,mp.cases[key].expected);total++;matchRaw+=Number(x.raw.status===x.expected);matchRetest+=Number(x.retest.status===x.expected);review+=Number(x.retest.status==='review');return [key,[x.raw.status,x.raw.reason??'',x.retest.status]];
  }));
  const recommendation=cpu.modules.clear.modules.recommendation;
  const privacy=b.privacy;
  assert.equal(privacy.idleMs,155000);assert.equal(privacy.fixture.status,'accepted');assert.equal(cpu.afterStorage.urls.created,0);
  for(const stor of [cpu.initialStorage,cpu.afterStorage,privacy.initial,privacy.after,privacy.reload])assert(Object.entries(stor).every(([k,v])=>k==='urls'?v.created===v.revoked&&v.created===0:v===0));
  assert.equal(cpu.offline.status,'accepted');assert.equal(cpu.fallback.backend,'cpu');assert.equal(cpu.fallback.fallback,true);assert.equal(cpu.reset,true);
  const noCsp=audit(privacy.net),csp=audit(cpu.network);assert.equal(noCsp.unexpected+csp.unexpected,0);assert.equal(privacy.audit.api.filter(x=>x[0]==='beacon').length,0);assert.equal(cpu.audit.violations.length,0);
  summary.browsers[name]={version:b.version,cpu:{cold:time(cpu.cold),warm:time(cpu.warm),load:time(cpu.cold,'loadMs'),memory:[cpu.memoryBefore,cpu.memoryAfter,cpu.memoryDisposed],long:{count:cpu.audit.long.length,max:Math.max(0,...cpu.audit.long)},photo,extra:Object.fromEntries(Object.entries(cpu.additional).map(([k,x])=>[k,[x.raw.status,x.raw.reason??'',x.retest.status]])),real:cpu.realPhotos,recommendations:{sameAsBaseline:isDeepStrictEqual(recommendation,modules.browsers[name].moduleIntegration.valid.moduleAudit.recommendation),castDigestsMatch:[cpu.modules.warm,cpu.modules.cool].map(x=>x.modules?isDeepStrictEqual(x.modules.recommendation,recommendation):null)},viewports:cpu.viewports},webgl:{cold:time(b.backends.webgl.cold),warm:time(b.backends.webgl.warm),load:time(b.backends.webgl.cold,'loadMs'),coldStatus:statuses(b.backends.webgl.cold),warmStatus:statuses(b.backends.webgl.warm),long:b.backends.webgl.audit?.long, memory:[b.backends.webgl.memoryBefore,b.backends.webgl.memoryAfter,b.backends.webgl.memoryDisposed]},wasm:{probe:b.backends.wasm.cold[0],errors:b.backends.wasm.errors},mediaPipe:{cold:time(mp.cold),warm:time(mp.warm),load:time(mp.cold,'loadMs'),memory:[mp.memoryBefore,mp.memoryAfter],long:mp.longTasks},privacy:{noCsp,csp,synthetic:privacy.synthetic.status,beacons:privacy.audit.api.filter(x=>x[0]==='beacon').length}};
}
assert.equal(total,30);
summary.photo={total,matchRaw,matchRetest,review};
writeFileSync(new URL('evidence/summary.json',import.meta.url),JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary,null,2));
