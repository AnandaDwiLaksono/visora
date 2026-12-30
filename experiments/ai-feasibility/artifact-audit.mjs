import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

const sdk='node_modules/@mediapipe/tasks-vision/';
const paths=['index.html','app.mjs','photo.mjs','assets/face_landmarker.task','fixtures/astronaut.png','licenses/model-card.md','licenses/mediapipe-apache-2.0.txt','package-lock.json',...['package.json','LICENSE','NOTICE','vision_bundle.mjs',...['internal','module_internal'].flatMap(v=>['js','wasm'].map(ext=>`wasm/vision_wasm_${v}.${ext}`))].map(p=>sdk+p),'node_modules/playwright-core/LICENSE','node_modules/playwright-core/NOTICE'];
const rows=[];
for(const path of paths){const bytes=await readFile(path);rows.push({path,bytes:bytes.length,gzipBytes:gzipSync(bytes).length,sha256:createHash('sha256').update(bytes).digest('hex')});}
assert.equal(rows.find(r=>r.path==='assets/face_landmarker.task').sha256,'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff');
const js=await readFile(sdk+'vision_bundle.mjs','utf8');
const telemetry={endpointInBundle:js.includes('https://odml.pa.googleapis.com/v1/log'),credentialHeaderMarker:/X-Goog-Api-Key/i.test(js),embeddedCredentialMarker:/AIza[0-9A-Za-z_-]{30,}/.test(js)};
const shell=rows.filter(r=>['index.html','app.mjs','photo.mjs'].includes(r.path));
const baseline=[...shell,...rows.filter(r=>r.path==='assets/face_landmarker.task'||r.path===sdk+'vision_bundle.mjs'||new RegExp('vision_wasm_internal\\.(js|wasm)$').test(r.path))];
const sum=(a,k)=>a.reduce((n,r)=>n+r[k],0);
const summary={telemetry,shellGzipBytes:sum(shell,'gzipBytes'),coldGzipBytes:sum(baseline,'gzipBytes'),coldRawBytes:sum(baseline,'bytes'),maxServedFileBytes:Math.max(...rows.filter(r=>r.path.endsWith('.wasm')).map(r=>r.bytes)),artifacts:rows};
await writeFile('evidence/artifact-audit.json',JSON.stringify(summary,null,2));
console.log(JSON.stringify({...summary,artifacts:undefined}));
