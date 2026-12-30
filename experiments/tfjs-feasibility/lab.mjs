import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import {pathToFileURL} from 'node:url';

const wasm='node_modules/@tensorflow/tfjs-backend-wasm/dist/';
const routes={
  '/':'index.html','/app.mjs':'app.mjs','/photo.mjs':'../ai-feasibility/photo.mjs',
  '/algorithms.mjs':'../ai-feasibility/algorithms.ts',
  '/tf.js':'node_modules/@tensorflow/tfjs/dist/tf.es2017.min.js',
  '/wasm/backend.js':wasm+'tf-backend-wasm.es2017.min.js',
  '/face.js':'node_modules/@tensorflow-models/face-detection/dist/face-detection.min.js',
  '/mesh.js':'node_modules/@tensorflow-models/face-landmarks-detection/dist/face-landmarks-detection.min.js',
  ...Object.fromEntries(['','-simd','-threaded-simd'].map(s=>[`/wasm/tfjs-backend-wasm${s}.wasm`,wasm+`tfjs-backend-wasm${s}.wasm`])),
  ...Object.fromEntries(['detector','mesh'].flatMap(g=>['model.json','group1-shard1of1.bin'].map(f=>[`/assets/${g}/${f}`,`assets/${g}/${f}`]))),
};
const mime={html:'text/html; charset=utf-8',mjs:'text/javascript',js:'text/javascript',wasm:'application/wasm',json:'application/json',bin:'application/octet-stream'};
const policy="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const sha256=data=>createHash('sha256').update(data).digest('hex');
const read=(file,encoding)=>readFile(new URL(file,import.meta.url),encoding);

export async function serve({port=0,csp=true}={}) {
  const modelPins=new Map(JSON.parse(await read('evidence/model-inventory.json','utf8')).map(x=>[x.path.replaceAll('\\','/'),x.sha256]));
  const assets=new Map(await Promise.all(Object.entries(routes).map(async ([url,file])=>{
    let raw=await read(file);
    if(file.startsWith('assets/')&&sha256(raw)!==modelPins.get(file)) throw Error(`Model digest mismatch: ${file}`);
    if(file.endsWith('.ts'))raw=Buffer.from(stripTypeScriptTypes(raw.toString()));
    return [url,{raw,gzip:gzipSync(raw),type:mime[(url==='/'?file:url).split('.').at(-1)]}];
  })));
  const server=createServer((req,res)=>{
    if(csp)res.setHeader('Content-Security-Policy',policy);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end();
    const asset=assets.get(req.url==='/?audit'?'/':req.url);
    if(!asset)return res.writeHead(404).end();
    const compressed=/\bgzip\b/.test(req.headers['accept-encoding']??'');
    const body=compressed?asset.gzip:asset.raw;
    res.writeHead(200,{'Content-Type':asset.type,'Content-Length':body.length,Vary:'Accept-Encoding',...(compressed?{'Content-Encoding':'gzip'}:{})});
    res.end(req.method==='HEAD'?undefined:body);
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  return {server,origin:`http://127.0.0.1:${server.address().port}`,inventory:Object.fromEntries([...assets].map(([url,a])=>[url,{raw:a.raw.length,gzip:a.gzip.length,sha256:sha256(a.raw)}]))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)console.log((await serve({port:8766})).origin);
