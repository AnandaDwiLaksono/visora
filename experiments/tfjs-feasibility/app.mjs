import {decodePhoto, InvalidPhoto, quality, validateFace} from '/photo.mjs';
const load=src=>new Promise((resolve,reject)=>{const script=document.createElement('script');script.onload=resolve;script.onerror=()=>reject(Error('script-load'));script.src=src;document.head.append(script);});
const $=id=>document.getElementById(id);
let model, requested, active, libraries, wasm, busy=false, epoch=0;
function close(){try{model?.dispose();}finally{model=requested=active=undefined;}}
async function init(backend, forceFailure=false){
  if(model&&backend===requested&&!forceFailure)return {loadMs:0,backend:active};
  close();const t=performance.now();
  libraries??=(async()=>{for(const path of ['/tf.js','/face.js','/mesh.js'])await load(path);})();
  await libraries;
  const choose=async name=>{
    if(name==='wasm') {
      wasm??=load('/wasm/backend.js').then(()=>{tf.wasm.setWasmPaths(location.origin+'/wasm/');});
      await wasm;
    }
    if(!await tf.setBackend(name)||tf.getBackend()!==name)throw Error('backend-unavailable');
    await tf.ready();
  };
  let fallback=false;
  try{if(forceFailure)throw Error('injected-backend-init');await choose(backend);active=backend;}
  catch(err){if(backend==='cpu')throw err;await choose('cpu');active='cpu';fallback=true;}
  model=await faceLandmarksDetection.createDetector(faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,{
    runtime:'tfjs',maxFaces:2,refineLandmarks:true,
    detectorModelUrl:location.origin+'/assets/detector/model.json',landmarkModelUrl:location.origin+'/assets/mesh/model.json',
  });
  requested=backend;
  return {loadMs:performance.now()-t,backend:active,fallback};
}
function geometry(points){
  const [forehead,chin,left,right,nose,mouth]=[10,152,33,263,1,13].map(i=>points[i]);
  return left.x<right.x && forehead.y<(left.y+right.y)/2 && nose.y<mouth.y && mouth.y<chin.y;
}
async function analyze(file,{backend='wasm',confirmed=false,rawGate=false,forceFailure=false,auditModules=false}={}){
  const t=performance.now();let canvas;
  const out={};const done=(status,reason)=>({...out,status,reason,totalMs:performance.now()-t});
  try{
    const decoded=await decodePhoto(file);canvas=decoded.canvas;
    const {width,height}=canvas;Object.assign(out,{width,height});
    const q=quality(canvas);out.preprocessMs=performance.now()-t;
    if(q)return done('rejected',q);
    Object.assign(out,await init(backend,forceFailure));
    const start=performance.now();
    const pixels=tf.tidy(()=>tf.browser.fromPixels(canvas).toFloat());
    let faces;
    try{model.reset();faces=await model.estimateFaces(pixels,{staticImageMode:true});}
    finally{pixels.dispose();model.reset();}
    out.inferenceMs=performance.now()-start;out.faceCount=faces.length;out.landmarkCount=faces.map(f=>f.keypoints.length);
    if(faces.length!==1)return done('rejected',faces.length?'multiple-faces':'no-face');
    const checked=performance.now(), raw=faces[0].keypoints;
    const points=raw.map(p=>({x:p.x/width,y:p.y/height,z:p.z/width}));
    const reason=validateFace(points,canvas,decoded.scale)||(!geometry(raw)?'geometry-inconsistent':undefined);
    out.validationMs=performance.now()-checked;
    out.visibilityFields=raw.filter(p=>Number.isFinite(p.visibility)).length;
    if(reason)return done('rejected',reason);
    // ponytail: manual review until a separately validated occlusion gate exists.
    if(!rawGate&&!confirmed)return done('review','visibility-unverified');
    if(auditModules){
      const {estimateShape,sampleColor,recommend}=await import('/algorithms.mjs');
      const preferences={preferredColors:['navy','teal']};
      const shape=estimateShape(points,width,height,{validated:false,faceCount:1,allowExploratoryCandidate:true});
      const color=sampleColor({illumination:{known:false},preferenceFallback:preferences});
      out.modules={shapeStatus:shape.status,photoColorUsed:color.photoAnalysisUsed,colorFallback:color.fallback.label,
        recommendation:recommend({faceShape:shape,colorAnalysis:color,preferences})};
    }
    return done('accepted');
  }catch(err){
    if(err instanceof InvalidPhoto)return done('rejected',err.message);
    console.error('lab runtime:',err.name,String(err.message).slice(0,250));
    close();return done('error','runtime-failed');
  }finally{if(canvas)canvas.width=canvas.height=0;}
}
if(location.search==='?audit')Object.assign(window,{lab:{analyze,close}});
$('run').onclick=async()=>{
  const file=$('photo').files[0];if(busy||!file){if(!file)$('status').textContent='Pilih foto uji.';return;}
  let current=++epoch;busy=true;$('run').disabled=true;$('status').textContent='Memproses secara lokal…';$('result').textContent='';
  try{
    const options={backend:$('backend').value,confirmed:$('confirm').checked};
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(current!==epoch)return;
    const data=await analyze(file,options);
    if(current!==epoch){close();return;}
    const messages={'review':'Visibilitas wajah tidak dapat dipastikan. Periksa seluruh wajah atau ambil ulang.',
      'accepted':'Pemeriksaan lab selesai. Ini bukan verifikasi bahwa wajah bebas penutup.',
      'rejected':'Foto tidak lolos pemeriksaan. Pilih JPEG/PNG tajam dengan satu wajah, utuh dan terang.',
      'error':'Runtime gagal. Coba ulang atau pilih backend lain.'};
    $('status').textContent=messages[data.status];$('result').textContent=JSON.stringify(data,null,2);
  }finally{busy=false;$('run').disabled=false;}
};
function reset(){epoch++;$('photo').value='';$('confirm').checked=false;$('result').textContent='';$('status').textContent='Sesi dikosongkan.';if(!busy)close();}
$('photo').onchange=()=>{$('confirm').checked=false;$('result').textContent='';$('status').textContent='';if(busy)epoch++;};
$('reset').onclick=reset;addEventListener('pagehide',reset);
