import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {stripTypeScriptTypes} from 'node:module';

const sdk = 'node_modules/@mediapipe/tasks-vision/';
const files = new Map([
  ['/', 'index.html'], ['/app.mjs', 'app.mjs'], ['/photo.mjs', 'photo.mjs'], ['/algorithms.mjs','algorithms.ts'],
  ['/assets/face_landmarker.task', 'assets/face_landmarker.task'],
  ['/fixtures/astronaut.png', 'fixtures/astronaut.png'], ['/sdk/vision_bundle.mjs', sdk + 'vision_bundle.mjs'],
  ...['internal', 'module_internal'].flatMap(variant => ['js','wasm'].map(ext => {
    const file = `wasm/vision_wasm_${variant}.${ext}`;
    return ['/sdk/' + file, sdk + file];
  })),
]);
const mime = {html:'text/html; charset=utf-8', mjs:'text/javascript', js:'text/javascript', wasm:'application/wasm', png:'image/png', task:'application/octet-stream'};
const policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export async function serve(port = 0) {
  const assets = new Map(await Promise.all([...files].map(async ([url,file]) => {
    let raw = await readFile(new URL(file, import.meta.url));
    if(file==='algorithms.ts') raw=Buffer.from(stripTypeScriptTypes(raw.toString('utf8')));
    return [url, {raw, gzip: gzipSync(raw), type:mime[url.split('.').at(-1)] ?? mime[file.split('.').at(-1)]}];
  })));
  const server = createServer((req,res) => {
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end();
    const asset = assets.get(req.url === '/?audit' ? '/' : req.url);
    if (!asset) return res.writeHead(404).end();
    const compressed = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    const body = compressed ? asset.gzip : asset.raw;
    res.setHeader('Vary', 'Accept-Encoding');
    if (compressed) res.setHeader('Content-Encoding','gzip');
    res.writeHead(200, {'Content-Type':asset.type,'Content-Length':body.length});
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  await new Promise((resolve,reject) => server.once('error',reject).listen(port,'127.0.0.1',resolve));
  return {server,origin:`http://127.0.0.1:${server.address().port}`};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log((await serve(8765)).origin);
}
