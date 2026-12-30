import {decodePhoto, InvalidPhoto, quality, validateFace} from './photo.mjs';
const byId = id => document.getElementById(id);
const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const failures = {
  'unsupported-format':'Pilih JPEG atau PNG statis.', 'file-size':'Pilih file 1 B–10 MB.',
  'header-invalid':'File rusak. Simpan ulang sebagai JPEG atau PNG.', 'decode-failed':'Foto tidak dapat dibuka. Pilih file lain.',
  resolution:'Pilih foto dengan tiap sisi ≥320 px dan total ≤16 MP.', animated:'Pilih foto statis.', transparent:'Pilih foto dengan latar tidak transparan.',
  'too-dark':'Ambil ulang dengan cahaya merata.', overexposed:'Kurangi cahaya langsung, lalu ambil ulang.',
  'no-face':'Tidak ada wajah terdeteksi. Coba foto tajam dengan satu wajah utuh.',
  'multiple-faces':'Pilih foto dengan satu wajah.', 'face-too-small':'Dekatkan kamera atau ambil ulang.',
  'cropped-face':'Pastikan wajah utuh dan tidak di tepi foto.', 'non-frontal':'Hadapkan wajah ke kamera.',
  'landmarks-incomplete':'Wajah tidak dapat diukur. Ambil ulang.', blur:'Ambil ulang dengan fokus tajam.',
  'possible-occlusion':'Pastikan seluruh kontur wajah terlihat tanpa penutup.',
};
let model, activeDelegate, requestedDelegate, epoch=0, work=null;
const lab = {violations:[], longTasks:[]};
function requestSummary(value) {
  if (!value || value==='inline' || value==='eval' || value==='wasm-eval') return value;
  try { const u=new URL(value,location.href); return u.origin+u.pathname; } catch {return 'unparsed';}
}
addEventListener('securitypolicyviolation',e=>lab.violations.push({directive:e.effectiveDirective, destination:requestSummary(e.blockedURI),at:performance.now()}));
try {new PerformanceObserver(list=>lab.longTasks.push(...list.getEntries().map(e=>[e.startTime,e.duration]))).observe({type:'longtask',buffered:true});} catch {}
function closeModel() {
  try {model?.close();} finally {model=undefined; activeDelegate=undefined; requestedDelegate=undefined;}
}
async function init(delegate, {forceGpuFailure=false, modelPath='/assets/face_landmarker.task'}={}) {
  if (model && requestedDelegate===delegate && !forceGpuFailure && modelPath==='/assets/face_landmarker.task') return {loadMs:0};
  closeModel();
  const started=performance.now();
  let fallback;
  const {FaceLandmarker, FilesetResolver}=await import('/sdk/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks('/sdk/wasm');
  const create = d=>FaceLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:modelPath, delegate:d},runningMode:'IMAGE',numFaces:2,
    outputFaceBlendshapes:false,outputFacialTransformationMatrixes:false,
  });
  try {
    if(delegate==='GPU' && forceGpuFailure) throw new Error('injected-gpu-failure');
    model=await create(delegate);
    activeDelegate=delegate;
  } catch (err) {
    if (delegate!=='GPU') throw err;
    fallback=forceGpuFailure?'injected-init-failure':'gpu-init-failure';
    model=await create('CPU'); activeDelegate='CPU';
  }
  requestedDelegate=delegate;
  return {loadMs:performance.now()-started,fallback};
}

async function analyze(file, opts={}) {
  const started=performance.now();
  let canvas;
  const out={};
  const finish=(status,reason)=>({...out,status,reason,totalMs:performance.now()-started});
  try {
    const decoded=await decodePhoto(file); canvas=decoded.canvas;
    out.width=canvas.width; out.height=canvas.height;
    const q=quality(canvas);
    out.preprocessMs=performance.now()-started;
    if(q) return finish('rejected',q);
    Object.assign(out,await init(opts.delegate ?? 'CPU',opts));
    out.delegate=activeDelegate;
    const before=performance.now();
    let interrupted=false;
    let faces;
    try {faces=model.detect(canvas).faceLandmarks;}
    catch (err) {
      if (activeDelegate!=='GPU') throw err;
      const restart=await init('CPU',opts);
      out.loadMs+=restart.loadMs; out.fallback='gpu-inference-failure';out.delegate=activeDelegate;
      interrupted=true;
      faces=model.detect(canvas).faceLandmarks;
    }
    out.inferenceMs=performance.now()-before;
    if(interrupted) out.inferenceIncludesRetry=true;
    out.faceCount=faces.length; out.landmarkCount=faces.map(x=>x.length);
    if (!faces.length) return finish('rejected','no-face');
    if (faces.length>1) return finish('rejected','multiple-faces');
    const checked=performance.now();
    const reason=validateFace(faces[0],canvas,decoded.scale);
    out.validationMs=performance.now()-checked;
    if (!reason && opts.auditAlgorithms) {
      const {estimateShape,sampleColor,recommend}=await import('/algorithms.mjs');
      // Fixture smoke check only. Quality gate has known false accepts, so do not
      // make a validated face claim or retain any per-person ratios/candidates.
      const shape=estimateShape(faces[0],canvas.width,canvas.height,{validated:false,faceCount:1,allowExploratoryCandidate:true});
      const color=sampleColor({illumination:{known:false},preferenceFallback:{preferredColors:['navy','teal']}});
      const recommendation=recommend({faceShape:shape,colorAnalysis:color,preferences:{preferredColors:['navy','teal']}});
      out.moduleAudit={shapeStatus:shape.status,shapeCandidateCount:shape.candidates.length,shapeValidated:shape.validatedInput,
        colorStatus:color.status,colorPhotoUsed:color.photoAnalysisUsed,colorFallback:color.fallback.label,
        recommendation:JSON.parse(JSON.stringify(recommendation))};
    }
    return reason?finish('rejected',reason):finish('accepted');
  } catch (err) {
    if (err instanceof InvalidPhoto) return finish('rejected',err.message);
    closeModel();
    return finish('error','runtime-failed');
  } finally {if(canvas) canvas.width=canvas.height=0;}
}

// PoC harness only: never return pixels, landmarks, EXIF or file names.
if (new URLSearchParams(location.search).has('audit')) Object.assign(window,{lab:{...lab,analyze,init,close:closeModel}});
byId('run').addEventListener('click',async()=>{
  if(work) return;
  const file=byId('photo').files[0], token=++epoch;
  if(!file){byId('status').textContent='Pilih foto uji dahulu.';return;}
  byId('result').textContent=''; byId('status').textContent='Memproses foto secara lokal…';
  const started=performance.now();
  byId('run').disabled=true;
  work=(async()=>{
    await frame();
    const feedbackMs=performance.now()-started;
    if (token!==epoch) return;
    const result=await analyze(file,{delegate:byId('delegate').value});
    if (token!==epoch) {closeModel();return;}
    byId('status').textContent=result.status==='accepted'?'Satu wajah lolos pemeriksaan PoC. Bukan hasil styling.':failures[result.reason]??'Runtime gagal. Coba lagi dengan CPU.';
    byId('result').textContent=JSON.stringify({...result,feedbackMs},null,2);
  })();
  try {await work;} finally {work=null; byId('run').disabled=false;}
});
function reset() {
  epoch++; byId('photo').value=''; byId('result').textContent='';
  byId('status').textContent='Sesi dikosongkan.';
  if(!work) closeModel();
}
byId('reset').addEventListener('click',reset);
addEventListener('pagehide',reset);
