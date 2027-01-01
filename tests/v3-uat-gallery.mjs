// Build a local comparison from verified captures. No browser, provider, or image model used.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const dir=resolve(process.argv[2]??'artifacts/studio-v3/uat-e3ba9e6-r1');
const manifests=Object.fromEntries(await Promise.all(['before','after'].map(async stage=>[stage,JSON.parse(await readFile(`${dir}/${stage}/manifest.json`,'utf8'))])));
const names={'landing':'Beranda','sample':'Contoh laporan','upload-empty':'Unggah · kosong','upload-ready':'Unggah · pratinjau','quiz-profile':'Kuis · profil','quiz-traits':'Kuis · karakteristik','quiz-routine':'Kuis · aktivitas','consent':'Izin AI','analysis':'Pemeriksaan foto','analysis-ai':'Analisis AI','report-glow':'Full Glow Up','report-summary':'Ringkasan','report-head':'Hairstyle / Hijab','report-face':'Wajah & Warna','report-eyewear':'Kacamata & Aksesori','report-outfit':'Outfit','report-grooming':'Grooming','report-future':'Future Look','report-plan':'Glow Up Plan','report-local':'Panduan lokal','report-loading':'Ilustrasi diproses','report-cancelled':'Ilustrasi dibatalkan','report-error':'Ilustrasi gagal'};
const widths=[1440,1024,768,390,320];
const stage=(side,width,name)=>manifests[side].shots.some(s=>s.width===width&&s.name===name);
let paired=0;
const section=await Promise.all(widths.map(async width=>{
  const entries=await Promise.all(Object.entries(names).filter(([name])=>stage('after',width,name)).map(async ([name,title])=>{
    const cells=await Promise.all(['before','after'].map(async (side,i)=>{
      if(!stage(side,width,name))return '<p>Belum ada tangkapan baseline untuk keadaan ini.</p>';
      const file=`${side}/${width}-${name}.png`, png=await readFile(`${dir}/${file}`);
      assert.equal(png.subarray(1,4).toString(),'PNG'); assert.equal(png.readUInt32BE(16),width);
      return `<figure><a href="${file}"><img src="${file}" loading="lazy" width="${width}" height="${png.readUInt32BE(20)}" alt="${title} ${i?'sesudah':'sebelum'}, ${width} px"></a><figcaption>${i?'Sesudah':'Sebelum'} · buka PNG ukuran asli</figcaption></figure>`;
    }));
    if(stage('before',width,name))paired++;
    return `<details${name==='landing'?' open':''}><summary>${title}</summary><div class="pair">${cells.join('')}</div></details>`;
  }));
  return `<section id="w${width}"><h2>${width} px</h2>${entries.join('')}</section>`;
}));
await writeFile(`${dir}/review.html`,`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visora Studio V3 — Galeri UAT</title><style>body{background:#f8f4ed;color:#172036;font:16px system-ui;margin:0 auto;max-width:1180px;padding:18px}h1,h2{font-family:Georgia,serif}section{border-top:1px solid #d0cabf;margin-top:32px}summary{padding:12px;cursor:pointer;font-weight:650}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:8px}figure{margin:0}img{width:100%;height:auto;border:1px solid #cbc5ba;border-radius:8px}figcaption{font-size:14px;margin:5px 0 12px}nav{display:flex;gap:14px;flex-wrap:wrap}a{color:#263876}@media(max-width:580px){.pair{grid-template-columns:1fr}}</style><h1>Visora Studio V3 — Galeri UAT</h1><p>Baseline <code>e3ba9e6</code> dibanding revisi UAT. Foto dan gambar pada mock adalah fixture sintetis, bukan transformasi yang dinilai akurat. Profil dapat berbeda untuk membuktikan cabang kuis.</p><p>${paired} pasangan; ${manifests.before.shots.length} sebelum dan ${manifests.after.shots.length} sesudah.</p><nav>${widths.map(w=>`<a href="#w${w}">${w} px</a>`).join('')}<a href="after/selected.pdf">PDF pilihan</a><a href="after/manifest.json">Bukti mock</a><a href="after/synthetic-face.png" download>Fixture wajah sintetis</a></nav>${section.join('')}</html>`);
console.log(`${dir}/review.html — ${paired} pairs`);
