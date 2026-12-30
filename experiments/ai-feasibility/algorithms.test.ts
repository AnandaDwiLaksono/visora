import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  deltaE76,
  estimateShape,
  recommend,
  rgbToHsv,
  rgbToLab,
  sampleColor,
  type FaceShapeCategory,
  type LandmarkPoint,
  type RecommendInput,
} from './algorithms.ts';

/**
 * Builds a deterministic synthetic 478-point MediaPipe landmark array in normalized [0..1] space
 * matching exact pixel-space geometric ratios after the bounded facial-thirds forehead proxy.
 * NOTE: Synthetic geometry only — NOT real human accuracy or FT-03 clinical validation.
 */
function makeSyntheticFaceLandmarks(opts: {
  width: number;
  height: number;
  cheekWidthPx: number;
  proxyLengthToCheek: number;
  foreheadToCheek: number;
  jawToCheek: number;
  chinTaper: number;
  rollDeg?: number;
  yawShiftPx?: number;
  centerXNorm?: number;
  centerYNorm?: number;
}): { points: LandmarkPoint[]; syntheticGroundTruth: Record<string, number> } {
  const {
    width,
    height,
    cheekWidthPx,
    proxyLengthToCheek,
    foreheadToCheek,
    jawToCheek,
    chinTaper,
    rollDeg = 0,
    yawShiftPx = 0,
    centerXNorm = 0.5,
    centerYNorm = 0.5,
  } = opts;

  // Facial thirds setup matching MediaPipe canonical mesh (~0.50 visible upper third, 1.0 mid, 1.0 lower)
  // Proxy computes targetUpperThird = 0.85 * third, so proxyTotalLength = 2.85 * third
  const thirdPx = (proxyLengthToCheek * cheekWidthPx) / 2.85;
  const visibleForeheadPx = 0.5 * thirdPx;
  const midThirdPx = thirdPx;
  const lowerThirdPx = thirdPx;

  const foreheadWidthPx = foreheadToCheek * cheekWidthPx;
  const jawWidthPx = jawToCheek * cheekWidthPx;
  const chinWidthPx = chinTaper * jawWidthPx;
  const eyeSpanPx = 0.62 * cheekWidthPx;

  // Coordinates relative to eye-line center (0, 0) before rotation & translation
  const rel: Record<number, { x: number; y: number }> = {
    // Midline (glabella = 0, eye line ~ +0.18*thirdPx below glabella)
    9: { x: 0, y: -0.15 * thirdPx },
    10: { x: 0, y: -0.15 * thirdPx - visibleForeheadPx },
    2: { x: yawShiftPx * 0.6, y: -0.15 * thirdPx + midThirdPx },
    1: { x: yawShiftPx, y: -0.15 * thirdPx + midThirdPx * 0.72 },
    152: { x: 0, y: -0.15 * thirdPx + midThirdPx + lowerThirdPx },

    // Eyes (horizontal reference at y = 0)
    33: { x: -eyeSpanPx / 2, y: 0 },
    133: { x: -eyeSpanPx * 0.22, y: 0 },
    263: { x: eyeSpanPx / 2, y: 0 },
    362: { x: eyeSpanPx * 0.22, y: 0 },

    // Forehead / temples (y aligned above glabella)
    54: { x: -foreheadWidthPx / 2, y: -0.45 * thirdPx },
    284: { x: foreheadWidthPx / 2, y: -0.45 * thirdPx },
    103: { x: -(foreheadWidthPx / 1.12) / 2, y: -0.58 * thirdPx },
    332: { x: (foreheadWidthPx / 1.12) / 2, y: -0.58 * thirdPx },

    // Cheekbones
    234: { x: -cheekWidthPx / 2, y: 0.35 * thirdPx },
    454: { x: cheekWidthPx / 2, y: 0.35 * thirdPx },

    // Jaw angles
    172: { x: -jawWidthPx / 2, y: 1.15 * thirdPx },
    397: { x: jawWidthPx / 2, y: 1.15 * thirdPx },

    // Lower chin contour
    149: { x: -chinWidthPx / 2, y: 1.65 * thirdPx },
    378: { x: chinWidthPx / 2, y: 1.65 * thirdPx },
  };

  const rad = (rollDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const cx = centerXNorm * width;
  const cy = centerYNorm * height;

  const points: LandmarkPoint[] = Array.from({ length: 478 }, () => ({
    x: centerXNorm,
    y: centerYNorm,
    z: 0,
  }));

  for (const [idxStr, pt] of Object.entries(rel)) {
    const idx = Number(idxStr);
    const rx = pt.x * cosA - pt.y * sinA;
    const ry = pt.x * sinA + pt.y * cosA;
    points[idx] = {
      x: (cx + rx) / width,
      y: (cy + ry) / height,
      z: 0,
    };
  }

  return {
    points,
    syntheticGroundTruth: {
      proxyLengthToCheek,
      foreheadToCheek,
      jawToCheek,
      foreheadToJaw: Number((foreheadToCheek / jawToCheek).toFixed(4)),
      chinTaper,
    },
  };
}

function makeSolidRgbaWithRois(
  width: number,
  height: number,
  roiColors: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
    g: number;
    b: number;
    injectHighlight?: boolean;
  }>,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  // Neutral background
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 128;
    buf[i + 1] = 128;
    buf[i + 2] = 128;
    buf[i + 3] = 255;
  }
  for (const roi of roiColors) {
    for (let y = roi.y; y < roi.y + roi.h; y++) {
      for (let x = roi.x; x < roi.x + roi.w; x++) {
        const idx = (y * width + x) * 4;
        if (roi.injectHighlight && x === roi.x && y === roi.y) {
          buf[idx] = 255;
          buf[idx + 1] = 255;
          buf[idx + 2] = 255;
          buf[idx + 3] = 255;
        } else {
          buf[idx] = roi.r;
          buf[idx + 1] = roi.g;
          buf[idx + 2] = roi.b;
          buf[idx + 3] = 255;
        }
      }
    }
  }
  return buf;
}

describe('Face Shape Geometry PoC (estimateShape)', () => {
  const syntheticCases: Array<{
    expected: FaceShapeCategory;
    proxyLengthToCheek: number;
    foreheadToCheek: number;
    jawToCheek: number;
    chinTaper: number;
  }> = [
    { expected: 'oval', proxyLengthToCheek: 1.40, foreheadToCheek: 0.89, jawToCheek: 0.78, chinTaper: 0.50 },
    { expected: 'round', proxyLengthToCheek: 1.14, foreheadToCheek: 0.88, jawToCheek: 0.84, chinTaper: 0.58 },
    { expected: 'square', proxyLengthToCheek: 1.18, foreheadToCheek: 0.94, jawToCheek: 0.92, chinTaper: 0.62 },
    { expected: 'oblong', proxyLengthToCheek: 1.62, foreheadToCheek: 0.90, jawToCheek: 0.85, chinTaper: 0.54 },
    { expected: 'heart', proxyLengthToCheek: 1.36, foreheadToCheek: 0.98, jawToCheek: 0.72, chinTaper: 0.42 },
    { expected: 'diamond', proxyLengthToCheek: 1.38, foreheadToCheek: 0.79, jawToCheek: 0.74, chinTaper: 0.45 },
  ];

  for (const tc of syntheticCases) {
    it(`classifies synthetic '${tc.expected}' geometry with explicit ground-truth ratios`, () => {
      const { points, syntheticGroundTruth } = makeSyntheticFaceLandmarks({
        width: 720,
        height: 1280,
        cheekWidthPx: 260,
        proxyLengthToCheek: tc.proxyLengthToCheek,
        foreheadToCheek: tc.foreheadToCheek,
        jawToCheek: tc.jawToCheek,
        chinTaper: tc.chinTaper,
      });

      const res = estimateShape(points, 720, 1280, { validated: true });
      assert.equal(res.status, 'available');
      assert.equal(res.source, 'photo');
      assert.equal(res.exploratory, true);
      assert.equal(res.productionClaim, false);
      assert.equal(res.category, tc.expected);
      assert.ok(res.ratios !== null);
      assert.ok(res.foreheadProxy !== null && res.foreheadProxy.extensionPx > 0);
      assert.ok(
        Math.abs(res.ratios.proxyLengthToCheek - syntheticGroundTruth.proxyLengthToCheek) < 0.01,
      );
      assert.ok(res.ratios.rawLengthToCheek < res.ratios.proxyLengthToCheek);
    });
  }

  it('preserves geometric ratios across portrait (9:16) vs landscape (16:9) pixel aspect ratios', () => {
    const portrait = makeSyntheticFaceLandmarks({
      width: 720,
      height: 1280,
      cheekWidthPx: 260,
      proxyLengthToCheek: 1.18,
      foreheadToCheek: 0.94,
      jawToCheek: 0.92,
      chinTaper: 0.62,
    });
    const landscape = makeSyntheticFaceLandmarks({
      width: 1280,
      height: 720,
      cheekWidthPx: 260,
      proxyLengthToCheek: 1.18,
      foreheadToCheek: 0.94,
      jawToCheek: 0.92,
      chinTaper: 0.62,
    });

    const resP = estimateShape(portrait.points, 720, 1280, { validated: true });
    const resL = estimateShape(landscape.points, 1280, 720, { validated: true });
    assert.equal(resP.category, 'square');
    assert.equal(resL.category, 'square');
    assert.ok(
      Math.abs(resP.ratios!.proxyLengthToCheek - resL.ratios!.proxyLengthToCheek) < 0.01,
    );
  });

  it('accepts mild roll (5 deg) and abstains when roll (> 8 deg) or yaw (> 16%) fails gate', () => {
    const mildRoll = makeSyntheticFaceLandmarks({
      width: 800,
      height: 1000,
      cheekWidthPx: 250,
      proxyLengthToCheek: 1.40,
      foreheadToCheek: 0.89,
      jawToCheek: 0.78,
      chinTaper: 0.50,
      rollDeg: 5,
    });
    const resMild = estimateShape(mildRoll.points, 800, 1000, { validated: true });
    assert.equal(resMild.status, 'available');
    assert.equal(resMild.category, 'oval');

    const steepRoll = makeSyntheticFaceLandmarks({
      width: 800,
      height: 1000,
      cheekWidthPx: 250,
      proxyLengthToCheek: 1.40,
      foreheadToCheek: 0.89,
      jawToCheek: 0.78,
      chinTaper: 0.50,
      rollDeg: 12,
    });
    const resSteep = estimateShape(steepRoll.points, 800, 1000, { validated: true });
    assert.equal(resSteep.status, 'insufficient_confidence');
    assert.equal(resSteep.category, 'uncertain');

    const offAngleYaw = makeSyntheticFaceLandmarks({
      width: 800,
      height: 1000,
      cheekWidthPx: 250,
      proxyLengthToCheek: 1.40,
      foreheadToCheek: 0.89,
      jawToCheek: 0.78,
      chinTaper: 0.50,
      yawShiftPx: 60,
    });
    const resYaw = estimateShape(offAngleYaw.points, 800, 1000, { validated: true });
    assert.equal(resYaw.status, 'insufficient_confidence');
    assert.equal(resYaw.category, 'uncertain');
  });

  it('flags boundary ambiguity as mixed with two candidates instead of forcing a single label', () => {
    // Midpoint between oval and round
    const boundary = makeSyntheticFaceLandmarks({
      width: 800,
      height: 1000,
      cheekWidthPx: 260,
      proxyLengthToCheek: 1.27,
      foreheadToCheek: 0.885,
      jawToCheek: 0.81,
      chinTaper: 0.54,
    });
    const res = estimateShape(boundary.points, 800, 1000, { validated: true });
    assert.equal(res.status, 'available');
    assert.equal(res.category, 'mixed');
    assert.equal(res.candidates.length, 2);
    const cats = res.candidates.map((c) => c.category).sort();
    assert.deepEqual(cats, ['oval', 'round']);
  });

  it('abstains on unvalidated input, multi-face, zero-face, or invalid landmarks', () => {
    const { points } = makeSyntheticFaceLandmarks({
      width: 800,
      height: 1000,
      cheekWidthPx: 250,
      proxyLengthToCheek: 1.40,
      foreheadToCheek: 0.89,
      jawToCheek: 0.78,
      chinTaper: 0.50,
    });

    const unvalidated = estimateShape(points, 800, 1000, {
      validated: false,
      allowExploratoryCandidate: true,
    });
    assert.equal(unvalidated.status, 'insufficient_confidence');
    assert.equal(unvalidated.validatedInput, false);
    assert.equal(unvalidated.category, 'uncertain');
    assert.ok(unvalidated.candidates.length > 0);
    assert.equal(estimateShape(points, 800, 1000).status, 'insufficient_confidence');

    const multiFace = estimateShape(points, 800, 1000, { faceCount: 2 });
    assert.equal(multiFace.status, 'unavailable');
    assert.equal(multiFace.category, 'uncertain');

    const badPoints = points.slice(0, 100);
    assert.equal(estimateShape(badPoints, 800, 1000).status, 'unavailable');
  });
});

describe('Personal Color Sampling PoC (sampleColor & color conversions)', () => {
  it('computes accurate sRGB -> HSV and CIE Lab D65 conversions', () => {
    const whiteHsv = rgbToHsv(255, 255, 255);
    assert.deepEqual(whiteHsv, { h: 0, s: 0, v: 1 });

    const whiteLab = rgbToLab(255, 255, 255);
    assert.ok(Math.abs(whiteLab.L - 100) < 0.05);
    assert.ok(Math.abs(whiteLab.a) < 0.05);
    assert.ok(Math.abs(whiteLab.b) < 0.05);

    const blackLab = rgbToLab(0, 0, 0);
    assert.deepEqual(blackLab, { L: 0, a: 0, b: 0 });
    assert.ok(deltaE76(whiteLab, blackLab) > 99.9);
  });

  it('abstains without known reliable illumination and marks preference/general fallback clearly', () => {
    const rgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 205, g: 165, b: 132 },
      { x: 50, y: 50, w: 10, h: 10, r: 204, g: 164, b: 131 },
    ]);
    const rois = [
      { label: 'forehead', x: 10, y: 10, width: 10, height: 10 },
      { label: 'cheek', x: 50, y: 50, width: 10, height: 10 },
    ];

    const unknownIllum = sampleColor({
      rgba,
      width: 120,
      height: 120,
      rois,
      preferenceFallback: { preferredColors: ['Navy', 'Teal'] },
    });
    assert.equal(unknownIllum.photoAnalysisUsed, false);
    assert.equal(unknownIllum.status, 'insufficient_confidence');
    assert.equal(unknownIllum.direction, 'uncertain');
    assert.equal(unknownIllum.fallback.used, true);
    assert.equal(unknownIllum.fallback.source, 'preference');
    assert.equal(unknownIllum.fallback.label, 'Preferensi');
    assert.equal(unknownIllum.fallback.swatches.length, 2);

    const badWb = sampleColor({
      rgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: false },
    });
    assert.equal(badWb.photoAnalysisUsed, false);
    assert.equal(badWb.fallback.source, 'general');
    assert.equal(badWb.fallback.label, 'Umum');
  });

  it('rejects declared color casts, strong RGB tints, and uneven inter-ROI shadows', () => {
    const rois = [
      { label: 'forehead', x: 10, y: 10, width: 10, height: 10 },
      { label: 'left_cheek', x: 50, y: 50, width: 10, height: 10 },
      { label: 'right_cheek', x: 80, y: 50, width: 10, height: 10 },
    ];

    const cleanRgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 205, g: 165, b: 132 },
      { x: 50, y: 50, w: 10, h: 10, r: 204, g: 164, b: 131 },
      { x: 80, y: 50, w: 10, h: 10, r: 206, g: 166, b: 133 },
    ]);
    const warmCast = sampleColor({
      rgba: cleanRgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'warm_cast', whiteBalanceReliable: true },
    });
    assert.equal(warmCast.photoAnalysisUsed, false);
    assert.equal(warmCast.status, 'insufficient_confidence');

    // Greenish ambient cast under claimed daylight
    const greenCastRgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 140, g: 190, b: 135 },
      { x: 50, y: 50, w: 10, h: 10, r: 138, g: 188, b: 134 },
      { x: 80, y: 50, w: 10, h: 10, r: 141, g: 191, b: 136 },
    ]);
    const greenRes = sampleColor({
      rgba: greenCastRgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
    });
    assert.equal(greenRes.photoAnalysisUsed, false);
    assert.equal(greenRes.status, 'insufficient_confidence');

    // Heavy shadow on one cheek (high inter-ROI DeltaE)
    const shadowRgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 205, g: 165, b: 132 },
      { x: 50, y: 50, w: 10, h: 10, r: 204, g: 164, b: 131 },
      { x: 80, y: 50, w: 10, h: 10, r: 115, g: 90, b: 72 },
    ]);
    const shadowRes = sampleColor({
      rgba: shadowRgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
    });
    assert.equal(shadowRes.photoAnalysisUsed, false);
    assert.ok(shadowRes.aggregate !== null && shadowRes.aggregate.maxRoiDeltaE > 14);
  });

  it('produces tentative warm/cool direction under daylight and abstains when perturbation flips direction', () => {
    const rois = [
      { label: 'forehead', x: 10, y: 10, width: 10, height: 10 },
      { label: 'left_cheek', x: 50, y: 50, width: 10, height: 10 },
      { label: 'right_cheek', x: 80, y: 50, width: 10, height: 10 },
    ];

    // Warm golden-olive balanced patch + specular highlight pixel filtered out
    const warmRgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 208, g: 170, b: 125, injectHighlight: true },
      { x: 50, y: 50, w: 10, h: 10, r: 206, g: 168, b: 124 },
      { x: 80, y: 50, w: 10, h: 10, r: 207, g: 169, b: 126 },
    ]);
    const warmRes = sampleColor({
      rgba: warmRgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
      perturbationTest: true,
    });
    assert.equal(warmRes.photoAnalysisUsed, true);
    assert.equal(warmRes.status, 'available');
    assert.equal(warmRes.direction, 'warm');
    assert.equal(warmRes.roiStats[0].rejectedHighlightPixels, 1);
    assert.equal(warmRes.aggregate?.perturbationStable, true);
    assert.ok(warmRes.swatches.length >= 3);

    // Cool rosy-slate patch
    const coolRgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 196, g: 162, b: 164 },
      { x: 50, y: 50, w: 10, h: 10, r: 195, g: 161, b: 163 },
      { x: 80, y: 50, w: 10, h: 10, r: 197, g: 163, b: 165 },
    ]);
    const coolRes = sampleColor({
      rgba: coolRgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
      perturbationTest: true,
    });
    assert.equal(coolRes.photoAnalysisUsed, true);
    assert.equal(coolRes.direction, 'cool');
    assert.equal(coolRes.aggregate?.perturbationStable, true);

    // Landmark-derived ROI sampling on RGBA canvas
    const { points: facePts } = makeSyntheticFaceLandmarks({
      width: 200,
      height: 200,
      cheekWidthPx: 100,
      proxyLengthToCheek: 1.40,
      foreheadToCheek: 0.89,
      jawToCheek: 0.78,
      chinTaper: 0.50,
    });
    const fullCanvas = new Uint8ClampedArray(200 * 200 * 4);
    for (let i = 0; i < fullCanvas.length; i += 4) {
      fullCanvas[i] = 207;
      fullCanvas[i + 1] = 169;
      fullCanvas[i + 2] = 126;
      fullCanvas[i + 3] = 255;
    }
    const landmarkColor = sampleColor({
      rgba: fullCanvas,
      width: 200,
      height: 200,
      landmarks: facePts,
      illumination: { known: true, illuminant: 'neutral_indoor', whiteBalanceReliable: true },
    });
    assert.equal(landmarkColor.photoAnalysisUsed, true);
    assert.equal(landmarkColor.roiStats.length, 3);
    assert.equal(landmarkColor.direction, 'warm');

    // Borderline patch whose direction flips under ±5% WB shift
    const borderlineRgba = makeSolidRgbaWithRois(120, 120, [
      { x: 10, y: 10, w: 10, h: 10, r: 198, g: 168, b: 152 },
      { x: 50, y: 50, w: 10, h: 10, r: 197, g: 167, b: 151 },
      { x: 80, y: 50, w: 10, h: 10, r: 199, g: 169, b: 153 },
    ]);
    const borderlineRes = sampleColor({
      rgba: borderlineRgba,
      width: 120,
      height: 120,
      rois,
      illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
      perturbationTest: true,
    });
    assert.equal(borderlineRes.photoAnalysisUsed, false);
    assert.equal(borderlineRes.status, 'insufficient_confidence');
    assert.equal(borderlineRes.aggregate?.perturbationStable, false);
  });
});

describe('Deterministic Recommendation Engine (recommend)', () => {
  const { points: ovalPoints } = makeSyntheticFaceLandmarks({
    width: 720,
    height: 1280,
    cheekWidthPx: 260,
    proxyLengthToCheek: 1.40,
    foreheadToCheek: 0.89,
    jawToCheek: 0.78,
    chinTaper: 0.50,
  });
  const validShape = estimateShape(ovalPoints, 720, 1280, { validated: true });

  const coolRgba = makeSolidRgbaWithRois(120, 120, [
    { x: 10, y: 10, w: 10, h: 10, r: 196, g: 162, b: 164 },
    { x: 50, y: 50, w: 10, h: 10, r: 195, g: 161, b: 163 },
  ]);
  const validCoolColor = sampleColor({
    rgba: coolRgba,
    width: 120,
    height: 120,
    rois: [
      { label: 'forehead', x: 10, y: 10, width: 10, height: 10 },
      { label: 'cheek', x: 50, y: 50, width: 10, height: 10 },
    ],
    illumination: { known: true, illuminant: 'daylight', whiteBalanceReliable: true },
  });

  const abstainedColor = sampleColor({
    preferenceFallback: { preferredColors: ['Olive'] },
  });

  it('produces identical deterministic JSON across repeated runs', () => {
    const input: RecommendInput = {
      faceShape: validShape,
      colorAnalysis: validCoolColor,
      preferences: { context: 'formal', maintenanceLevel: 'low', hairLength: 'medium' },
    };
    const first = JSON.stringify(recommend(input));
    for (let i = 0; i < 5; i++) {
      assert.equal(JSON.stringify(recommend(input)), first);
    }
  });

  it('handles full skip preferences without photo signals using general defaults', () => {
    const res = recommend({ faceShape: null, colorAnalysis: null, preferences: {} });
    assert.equal(res.guardrails.photoSignalUsedForShape, false);
    assert.equal(res.guardrails.photoSignalUsedForColor, false);
    assert.equal(res.modules.hairstyle.source, 'general');
    assert.equal(res.modules.outfit.source, 'general');
    assert.equal(res.modules.grooming.source, 'general');
    assert.ok(res.modules.hairstyle.options.length >= 2);
    assert.ok(res.modules.outfit.options.length >= 2);
    assert.ok(res.modules.grooming.options.length >= 2);
    assert.equal(res.priorityActions.length, 3);
  });

  it('honors explicit color preference over conflicting photo palette and enforces avoidedColors', () => {
    const res = recommend({
      faceShape: validShape,
      colorAnalysis: validCoolColor,
      preferences: {
        preferredColors: ['Terracotta', 'Olive'],
        avoidedColors: ['Berry', 'Slate'],
      },
    });
    assert.ok(res.conflicts.length > 0);
    assert.equal(res.modules.outfit.options[0].source, 'preference');
    for (const opt of res.modules.outfit.options) {
      for (const sw of opt.colors ?? []) {
        assert.ok(!sw.name.toLowerCase().includes('berry'));
        assert.ok(!sw.name.toLowerCase().includes('slate'));
      }
    }
  });

  it('never leaks photo claims when color analysis abstained', () => {
    const res = recommend({
      faceShape: validShape,
      colorAnalysis: abstainedColor,
      preferences: { context: 'casual' },
    });
    assert.equal(res.guardrails.photoSignalUsedForShape, true);
    assert.equal(res.guardrails.photoSignalUsedForColor, false);
    assert.notEqual(res.modules.outfit.source, 'photo');
    for (const opt of res.modules.outfit.options) {
      assert.notEqual(opt.source, 'photo');
    }
  });

  it('does not reintroduce a blocked or unknown swatch through the preference fallback', () => {
    const preferences={preferredColors:['olive','unknown-color','constructor'],avoidedColors:['olive']};
    const color=sampleColor({preferenceFallback:preferences});
    assert.ok(color.fallback.swatches.every(s=>!['olive','unknown-color','constructor'].some(n=>s.name.toLowerCase().includes(n))));
    const result=recommend({preferences});
    assert.ok(!result.modules.outfit.options.some(o=>o.id==='out-custom-user-preference'));
    assert.ok(result.modules.outfit.options.every(o=>o.colors?.every(s=>!s.name.toLowerCase().includes('olive'))));
  });

  it('supports coverage/headwear, zero-product grooming, unknown keys, and cancellation without sensitive inference', () => {
    const res = recommend({
      faceShape: validShape,
      colorAnalysis: validCoolColor,
      preferences: {
        headwearOrCoverage: 'headscarf_hijab',
        maintenanceLevel: 'low',
        groomingPreference: 'none',
        unknownAttr: 'ignored_value',
      },
    });
    assert.ok(res.ignoredPreferences.includes('unrecognized_key:unknownAttr'));
    assert.ok(
      res.modules.hairstyle.options.every((o) => o.effort === 'low'),
    );
    assert.ok(
      res.modules.hairstyle.options.some((o) => o.title.toLowerCase().includes('undercap') || o.title.toLowerCase().includes('wrap')),
    );
    assert.ok(res.modules.grooming.options.length >= 2);
    assert.ok(
      res.modules.grooming.options.every((o) => o.effort === 'low'),
    );

    const userVisibleJsonLower = JSON.stringify({
      priorityActions: res.priorityActions,
      modules: res.modules,
      conflicts: res.conflicts,
    }).toLowerCase();
    for (const forbidden of [
      'attractiveness',
      'ugly',
      'flaw',
      'ethnicity',
      'religion',
      'skin disease',
      'acne',
      'buy now',
      'diagnosis',
    ]) {
      assert.ok(
        !userVisibleJsonLower.includes(forbidden),
        `Forbidden term '${forbidden}' found in user-visible output`,
      );
    }

    const cancelled = recommend({ cancelled: true });
    assert.equal(cancelled.moduleStatus.outfit, 'cancelled');
    assert.equal(cancelled.modules.outfit.options.length, 0);
  });
});
