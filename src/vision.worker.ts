/// <reference lib="webworker" />
import { assessLighting, assessShape } from './vision-result.ts';
import type { VisionMessage } from './vision-result.ts';
type Point = { x: number; y: number; z: number };
type Detector = { reset(): void; estimateFaces(pixels: unknown, options: { staticImageMode: boolean }): Promise<{ keypoints: Point[] }[]> };
declare const tf: { setBackend(name: string): Promise<boolean>; getBackend(): string; ready(): Promise<void>; tidy<T>(run: () => T): T; browser: { fromPixels(c: ImageData): { toFloat(): { dispose(): void } } } };
declare const faceLandmarksDetection: { createDetector(model: string, options: object): Promise<Detector>; SupportedModels: { MediaPipeFaceMesh: string } };
const worker = self as unknown as DedicatedWorkerGlobalScope;
let detector: Detector | undefined;

async function detect(bitmap: ImageBitmap, scale: number): Promise<VisionMessage> {
  const { width: w, height: h } = bitmap;
  const canvas = new OffscreenCanvas(w,h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  try {
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(bitmap,0,0); bitmap.close();
    if (!detector) {
      worker.importScripts('/generated/vision/tf.js','/generated/vision/face.js','/generated/vision/mesh.js');
      if (!await tf.setBackend('cpu') || tf.getBackend() !== 'cpu') throw new Error('CPU unavailable');
      await tf.ready();
      detector = await faceLandmarksDetection.createDetector(faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh, {
        runtime: 'tfjs', maxFaces: 2, refineLandmarks: true,
        detectorModelUrl: new URL('/generated/models/detector/model.json', worker.location.origin).href,
        landmarkModelUrl: new URL('/generated/models/mesh/model.json', worker.location.origin).href,
      });
    }
    const pixels = tf.tidy(() => tf.browser.fromPixels(ctx.getImageData(0,0,w,h)).toFloat());
    let faces;
    try { detector.reset(); faces = await detector.estimateFaces(pixels, { staticImageMode: true }); }
    finally { pixels.dispose(); detector.reset(); }
    if (faces.length !== 1) return faces.length ? 'multiple' : 'no-face';
    const points = faces[0].keypoints;
    if (points.length !== 478 || points.some(p => ![p.x,p.y,p.z].every(Number.isFinite))) return 'unclear';
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
    if (Math.min(left/w,top/h,1-right/w,1-bottom/h) < .01) return 'cropped';
    const cw = right-left, ch = bottom-top;
    if (Math.min(cw,ch)/scale < 200) return 'small';
    const dx = points[263].x-points[33].x, dy = points[263].y-points[33].y;
    if (dx<=0 || Math.atan2(Math.abs(dy),dx)*180/Math.PI>8 || Math.abs(points[1].x-(points[263].x+points[33].x)/2)/dx>.24) return 'pose';
    const probe = new OffscreenCanvas(96,96), g = probe.getContext('2d',{ willReadFrequently: true })!;
    try {
      g.drawImage(canvas,left,top,cw,ch,0,0,96,96);
      const { data } = g.getImageData(0,0,96,96), y = new Float32Array(data.length/4);
      for (let i=0;i<y.length;i++) y[i]=.2126*data[4*i]+.7152*data[4*i+1]+.0722*data[4*i+2];
      let edges=0;
      for (let row=1;row<95;row++) for (let col=1;col<95;col++) {
        const i=row*96+col; edges+=(4*y[i]-y[i-1]-y[i+1]-y[i-96]-y[i+96])**2;
      }
      // ponytail: illustrative blur threshold only; no calibrated or automatic occlusion claim.
      if (edges/(94*94)<14) return 'blur';
      return assessShape(points.map(p => ({ x: p.x/w, y: p.y/h })), w, h, assessLighting(y));
    } finally { probe.width = probe.height = 0; }
  } finally { bitmap.close(); canvas.width = canvas.height = 0; }
}

worker.addEventListener('message', async ({ data }: MessageEvent<{ bitmap: ImageBitmap; scale: number }>) => {
  try { worker.postMessage(await detect(data.bitmap, data.scale)); }
  catch { worker.postMessage('runtime-error'); }
});
