import { estimateShape } from '../experiments/ai-feasibility/algorithms.ts';
import type { LandmarkPoint } from '../experiments/ai-feasibility/algorithms.ts';

export type Lighting = 'uneven' | 'clipped' | 'unverified';
export type Shape = 'oval' | 'round' | 'square' | 'oblong' | 'heart' | 'diamond';
export type VisionResult = {
  measurements: { method: 'tfjs-mesh-2d-v1'; ovalToCheek: number; jawToCheek: number } | null;
  estimates: { shape: Shape | null; lighting: Lighting };
};
export type VisionError = 'no-face' | 'multiple' | 'cropped' | 'small' | 'pose' | 'blur' | 'unclear' | 'runtime-error';
export type VisionMessage = VisionResult | VisionError;

export function assessLighting(luma: Float32Array): Lighting {
  let clipped = 0, left = 0, right = 0;
  for (let row = 24; row < 72; row++) for (let col = 16; col < 80; col++) {
    const value = luma[row * 96 + col];
    clipped += Number(value <= 8 || value >= 247);
    if (col < 48) left += value; else right += value;
  }
  if (clipped / (48 * 64) > .2) return 'clipped';
  if (Math.abs(left - right) / (left + right) > .18) return 'uneven';
  // ponytail: exposure screening cannot prove a neutral illuminant or reliable camera white balance.
  return 'unverified';
}

export function assessShape(points: LandmarkPoint[], width: number, height: number, lighting: Lighting): VisionResult {
  // Quality passed except visibility: a candidate remains local and withheld until optional confirmation.
  const shape = estimateShape(points, width, height, { validated: true, faceCount: 1 });
  const ratios = shape.ratios;
  return {
    measurements: ratios && [ratios.rawLengthToCheek, ratios.jawToCheek].every(x => Number.isFinite(x) && x > 0) ?
      { method: 'tfjs-mesh-2d-v1', ovalToCheek: ratios.rawLengthToCheek, jawToCheek: ratios.jawToCheek } : null,
    estimates: { lighting, shape: lighting !== 'clipped' && shape.status === 'available' && shape.confidenceBasis.perturbationStable &&
      shape.category !== 'mixed' && shape.category !== 'uncertain' ? shape.category : null },
  };
}
