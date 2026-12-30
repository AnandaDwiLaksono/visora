const SOF = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
const PNG = [137,80,78,71,13,10,26,10];
export class InvalidPhoto extends Error {}
const reject = reason => {throw new InvalidPhoto(reason);};
const chunkName = (a,i) => String.fromCharCode(...a.subarray(i,i+4));

function dimensions(a) {
  const d = new DataView(a.buffer, a.byteOffset, a.byteLength);
  if (a.length >= 33 && PNG.every((b,i) => a[i] === b)) {
    if (d.getUint32(8) !== 13 || chunkName(a,12) !== 'IHDR') reject('header-invalid');
    for (let i=8; i+12<=a.length;) {
      const size=d.getUint32(i), name=chunkName(a,i+4);
      if (i+size+12>a.length) reject('header-invalid');
      if (name==='acTL') reject('animated');
      if (name==='IEND') break;
      i+=size+12;
    }
    return [d.getUint32(16),d.getUint32(20),'image/png'];
  }
  if (a[0] !== 0xff || a[1] !== 0xd8) reject('unsupported-format');
  for(let i=2; i+4<=a.length;) {
    if (a[i++] !== 0xff) reject('header-invalid');
    while(a[i]===0xff) i++;
    const marker=a[i++];
    if (marker===0xd9 || marker===0xda || i+2>a.length) break;
    const size=d.getUint16(i);
    if (size<2 || i+size>a.length) reject('header-invalid');
    if (SOF.has(marker) && size>=8) return [d.getUint16(i+5),d.getUint16(i+3),'image/jpeg'];
    i+=size;
  }
  reject('header-invalid');
}

export async function decodePhoto(file) {
  if (!file.size || file.size > 10_000_000) reject('file-size');
  const [width,height,mime]=dimensions(new Uint8Array(await file.arrayBuffer()));
  if (file.type && file.type !== mime) reject('unsupported-format');
  if (Math.min(width,height)<320 || width*height>16_000_000) reject('resolution');
  let bitmap;
  try {bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});}
  catch {reject('decode-failed');}
  const canvas=document.createElement('canvas');
  try {
    const ratio=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.round(bitmap.width*ratio);
    canvas.height=Math.round(bitmap.height*ratio);
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return {canvas, scale:ratio};
  } finally {bitmap.close();}
}

const luma = (d,i) => 0.2126*d[i] + 0.7152*d[i+1] + 0.0722*d[i+2];
export function quality(canvas, crop=[0,0,canvas.width,canvas.height]) {
  const probe=document.createElement('canvas');
  probe.width=probe.height=96;
  try {
    const ctx=probe.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(canvas,...crop,0,0,96,96);
    const {data}=ctx.getImageData(0,0,96,96);
    const gray=new Float32Array(data.length/4);
    let black=0, white=0, sum=0, edges=0;
    for(let i=0;i<gray.length;i++) {
      if (data[4*i+3]!==255) return 'transparent';
      const y=gray[i]=luma(data,4*i); sum+=y;
      if(y<21) black++;
      if(y>247) white++;
    }
    if (black/gray.length>0.83 && sum/gray.length<27) return 'too-dark';
    if (white/gray.length>0.83) return 'overexposed';
    if (!crop || crop[2]===canvas.width && crop[3]===canvas.height) return;
    for(let y=1;y<95;y++) for(let x=1;x<95;x++) {
      const i=y*96+x;
      edges+=(4*gray[i]-gray[i-1]-gray[i+1]-gray[i-96]-gray[i+96])**2;
    }
    // ponytail: fixture-only thresholds; validate per capture/lighting before product use.
    if(edges/(94*94)<14) return 'blur';
    for(let y=16;y<=64;y+=8) for(let x=20;x<=60;x+=8) {
      let lo=256,hi=-1;
      for(let j=0;j<16;j++) for(let i=0;i<16;i++) {
        const v=gray[(y+j)*96+x+i]; lo=Math.min(lo,v); hi=Math.max(hi,v);
      }
      if (hi-lo<0.35) return 'possible-occlusion';
    }
  } finally {probe.width=probe.height=0;}
}

export function validateFace(points, canvas, scale) {
  if (points.length!==478 || points.some(p=>![p.x,p.y,p.z].every(Number.isFinite))) return 'landmarks-incomplete';
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
  const x=Math.min(...xs), y=Math.min(...ys), r=Math.max(...xs), b=Math.max(...ys);
  if (Math.min(x,y,1-r,1-b)<0.01) return 'cropped-face';
  const w=(r-x)*canvas.width, h=(b-y)*canvas.height;
  if (Math.min(w,h)/scale<200) return 'face-too-small';
  const eyeDx=(points[263].x-points[33].x)*canvas.width;
  const eyeDy=(points[263].y-points[33].y)*canvas.height;
  if (Math.atan2(Math.abs(eyeDy),Math.abs(eyeDx))*180/Math.PI>8) return 'non-frontal';
  // ponytail: nose/eye screen ratio is not a calibrated 3D yaw/pitch estimator.
  const nose=(points[1].x-(points[263].x+points[33].x)/2)*canvas.width;
  if (Math.abs(nose)/Math.abs(eyeDx)>0.24) return 'non-frontal';
  return quality(canvas,[x*canvas.width,y*canvas.height,w,h]);
}
