import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const read=async path=>JSON.parse(await readFile(`evidence/${path}.json`));
const p=(data,q)=>data.toSorted((a,b)=>a-b)[Math.ceil(q*data.length)-1];
const stats=data=>[p(data,.5),p(data,.95),Math.max(...data)].map(x=>Number(x.toFixed(1)));
const timing=rows=>Object.fromEntries(['loadMs','preprocessMs','inferenceMs','totalMs','preprocessInferMs'].map(k=>[k,stats(rows.map(r=>k==='preprocessInferMs'?r.preprocessMs+r.inferenceMs:r[k]))]));
const d=await read('browser-results');
console.log({date:d.date,os:d.os,cpu:d.cpu,ramBytes:d.ramBytes,node:d.node});
for(const [name,b] of Object.entries(d.browsers)){
  assert.equal(b.status,'EXECUTED');
  assert.equal(b.cold.length,20);assert.equal(b.warm.length,20);
  assert.ok([...b.cold,...b.warm].every(r=>r.status==='accepted'&&r.landmarkCount[0]===478));
  const phases=Object.fromEntries([...new Set(b.network.map(r=>r.phase))].map(phase=>[phase,b.network.filter(r=>r.phase===phase&&r.event==='response').map(({path,bytes,status})=>({path,bytes,status}))]));
  assert.equal(b.network.filter(r=>r.path.startsWith('http')&&r.event==='response').length,0);
  assert.equal(b.network.filter(r=>r.hasBody===true&&r.event==='response').length,0);
  assert.ok(b.violations.some(v=>v.destination==='https://odml.pa.googleapis.com/v1/log'));
  for(const storage of [b.initialStorage,b.afterStorage,b.reloadStorage]) for(const k of ['local','session','cookieCount','dbs','caches','workers']) assert.equal(storage[k],0);
  assert.ok(b.resetClears);
  const body={name,browser:b.version,cold:timing(b.cold),warm:timing(b.warm),throttled:b.throttled&&timing(b.throttled),gpu:b.gpu,fallback:b.fallback,retry:b.retry,failLoad:b.loadFailure,offline:b.offline,ui:b.ui,heapBefore:b.memoryBefore,heapAfter:b.memoryAfter,longTasks:[b.longTasks.length,stats(b.longTasks.map(t=>t[1]))],violations:b.violations,viewports:b.viewports,storage:b.afterStorage,responses:{load:phases.load,cold:phases.cold},requestsWithBody:b.network.filter(r=>r.hasBody===true).length,cases:Object.fromEntries(Object.entries(b.cases).map(([k,v])=>[k,[v.status,v.actual.reason??v.actual.status,v.actual.faceCount??null]]))};
  console.log(JSON.stringify(body,null,2));
}
