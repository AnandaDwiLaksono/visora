/**
 * Visora AI Feasibility PoC — Isolated, dependency-free TypeScript algorithms.
 * Scope: Technical feasibility only inside experiments/ai-feasibility/.
 * No production, biometric identity, attractiveness, health, or demographic claims.
 */

export interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

export type FaceShapeCategory =
  | 'oval'
  | 'round'
  | 'square'
  | 'oblong'
  | 'heart'
  | 'diamond';

export type FaceShapeResultCategory = FaceShapeCategory | 'mixed' | 'uncertain';

export type ModuleStatus =
  | 'available'
  | 'insufficient_confidence'
  | 'unavailable'
  | 'cancelled'
  | 'not_requested';

export type ProvenanceSource = 'photo' | 'preference' | 'general' | 'none';

export interface EstimateShapeOptions {
  /** Parent photo quality gate verdict; if false, algorithm must not emit validated photo claims. */
  validated?: boolean;
  /** Detected face count from parent detector; must be 1 if provided. */
  faceCount?: number;
  /** If true and validated is false, return exploratory candidates labeled unvalidated rather than empty. */
  allowExploratoryCandidate?: boolean;
  /** Minimum normalized prototype distance margin to commit a single category. */
  minMargin?: number;
}

export interface FaceShapeCandidate {
  category: FaceShapeCategory;
  distance: number;
}

export interface FaceShapeRatios {
  rawLengthToCheek: number;
  proxyLengthToCheek: number;
  foreheadToCheek: number;
  jawToCheek: number;
  foreheadToJaw: number;
  chinTaper: number;
  rollDeg: number;
  yawAsymmetry: number;
}

export interface FaceShapeEstimate {
  schemaVersion: 'poc-0.1';
  exploratory: true;
  productionClaim: false;
  validatedInput: boolean;
  status: ModuleStatus;
  source: ProvenanceSource;
  category: FaceShapeResultCategory;
  candidates: FaceShapeCandidate[];
  ratios: FaceShapeRatios | null;
  foreheadProxy: {
    method: 'geometric_facial_thirds_bounded';
    rawOvalLengthPx: number;
    extensionPx: number;
    proxyFaceLengthPx: number;
    note: string;
  } | null;
  confidenceBasis: {
    basis: 'geometric_margin_and_perturbation_stability' | 'abstained';
    margin: number;
    perturbationStable: boolean;
    level: 'moderate' | 'low' | 'insufficient';
  };
  reasons: string[];
}

export type IlluminantKind =
  | 'daylight'
  | 'neutral_indoor'
  | 'warm_cast'
  | 'cool_cast'
  | 'mixed'
  | 'unknown';

export interface ColorRoiRect {
  label: string;
  /** Normalized [0..1] or pixel coordinates depending on normalized flag. */
  x: number;
  y: number;
  width: number;
  height: number;
  normalized?: boolean;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HsvColor {
  h: number;
  s: number;
  v: number;
}

export interface LabColor {
  L: number;
  a: number;
  b: number;
}

export interface NamedSwatch {
  name: string;
  hex: string;
  note: string;
}

export type ColorDirection = 'warm' | 'cool' | 'neutral' | 'uncertain';

export interface ColorPreferenceInput {
  preferredColors?: string[];
  avoidedColors?: string[];
  temperaturePreference?: 'warm' | 'cool' | 'neutral';
}

export interface SampleColorInput {
  rgba?: Uint8ClampedArray | Uint8Array | number[];
  width?: number;
  height?: number;
  landmarks?: LandmarkPoint[];
  rois?: ColorRoiRect[];
  illumination?: {
    known: boolean;
    illuminant?: IlluminantKind;
    whiteBalanceReliable?: boolean;
    referenceNeutralChecked?: boolean;
  };
  preferenceFallback?: ColorPreferenceInput;
  /** When true, also compute lighting perturbation stability diagnostics. */
  perturbationTest?: boolean;
}

export interface RoiColorStats {
  label: string;
  retainedPixels: number;
  rejectedHighlightPixels: number;
  rejectedShadowPixels: number;
  rgb: RgbColor;
  hsv: HsvColor;
  lab: LabColor;
}

export interface SampleColorResult {
  schemaVersion: 'poc-0.1';
  exploratory: true;
  productionClaim: false;
  photoAnalysisUsed: boolean;
  status: ModuleStatus;
  source: ProvenanceSource;
  direction: ColorDirection;
  swatches: NamedSwatch[];
  roiStats: RoiColorStats[];
  aggregate: {
    rgb: RgbColor;
    hsv: HsvColor;
    lab: LabColor;
    maxRoiDeltaE: number;
    warmCoolIndex: number;
    perturbationStable: boolean;
    perturbationDirections?: ColorDirection[];
  } | null;
  fallback: {
    used: boolean;
    source: 'preference' | 'general' | 'none';
    label: 'Preferensi' | 'Umum' | 'None';
    swatches: NamedSwatch[];
    reason: string;
  };
  reasons: string[];
  limitations: string[];
}

export interface UserPreferences {
  goals?: string[];
  context?: 'casual' | 'formal' | 'mixed' | 'skip';
  preferredColors?: string[];
  avoidedColors?: string[];
  maintenanceLevel?: 'low' | 'medium' | 'high' | 'skip';
  hairLength?: 'short' | 'medium' | 'long' | 'covered' | 'skip';
  hairTexture?: 'straight' | 'wavy' | 'curly' | 'coily' | 'skip';
  headwearOrCoverage?: 'none' | 'headscarf_hijab' | 'cap_hat' | 'modest_coverage' | 'skip';
  groomingPreference?: 'minimal' | 'standard' | 'none' | 'skip';
  budgetTier?: 'low' | 'medium' | 'flexible' | 'skip';
  [extraUnknownKey: string]: unknown;
}

export interface RecommendInput {
  faceShape?: FaceShapeEstimate | null;
  colorAnalysis?: SampleColorResult | null;
  preferences?: UserPreferences | null;
  cancelled?: boolean;
}

export interface RecommendationOption {
  id: string;
  title: string;
  effort: 'low' | 'medium' | 'high';
  source: 'photo' | 'preference' | 'general';
  rationale: string;
  limits: string;
  tryStep: string;
  colors?: NamedSwatch[];
  context?: 'casual' | 'formal' | 'mixed';
}

export interface RecommendationModuleResult {
  status: ModuleStatus;
  source: 'photo' | 'preference' | 'general';
  options: RecommendationOption[];
  note: string;
}

export interface RecommendResult {
  schemaVersion: 'poc-0.1';
  exploratory: true;
  productionClaim: false;
  moduleStatus: {
    faceShape: ModuleStatus;
    personalColor: ModuleStatus;
    hairstyle: ModuleStatus;
    outfit: ModuleStatus;
    grooming: ModuleStatus;
  };
  priorityActions: Array<{
    module: 'hairstyle' | 'outfit' | 'grooming';
    optionId: string;
    title: string;
    source: 'photo' | 'preference' | 'general';
    tryStep: string;
  }>;
  modules: {
    hairstyle: RecommendationModuleResult;
    outfit: RecommendationModuleResult;
    grooming: RecommendationModuleResult;
  };
  conflicts: string[];
  ignoredPreferences: string[];
  guardrails: {
    noSensitiveInference: true;
    noAttractivenessRating: true;
    noHealthOrSkinDiagnosis: true;
    noForcedPurchase: true;
    photoSignalUsedForShape: boolean;
    photoSignalUsedForColor: boolean;
  };
}

// Canonical MediaPipe Face Mesh / Face Landmarker indices verified against
// google-ai-edge/mediapipe face_landmarks_connections.ts & canonical_face_model.obj
const IDX = {
  FOREHEAD_OVAL_TOP: 10,
  GLABELLA: 9,
  SUBNASALE: 2,
  NOSE_TIP: 1,
  CHIN: 152,
  RIGHT_EYE_OUTER: 33,
  RIGHT_EYE_INNER: 133,
  LEFT_EYE_OUTER: 263,
  LEFT_EYE_INNER: 362,
  RIGHT_TEMPLE: 54,
  LEFT_TEMPLE: 284,
  RIGHT_UPPER_FOREHEAD: 103,
  LEFT_UPPER_FOREHEAD: 332,
  RIGHT_CHEEK: 234,
  LEFT_CHEEK: 454,
  RIGHT_JAW: 172,
  LEFT_JAW: 397,
  RIGHT_LOWER_CHIN: 149,
  LEFT_LOWER_CHIN: 378,
} as const;

const REQUIRED_SHAPE_INDICES = Object.values(IDX);

interface ShapePrototype {
  category: FaceShapeCategory;
  lengthToCheek: number;
  foreheadToCheek: number;
  jawToCheek: number;
  foreheadToJaw: number;
  chinTaper: number;
}

const SHAPE_PROTOTYPES: readonly ShapePrototype[] = [
  {
    category: 'oval',
    lengthToCheek: 1.40,
    foreheadToCheek: 0.89,
    jawToCheek: 0.78,
    foreheadToJaw: 1.14,
    chinTaper: 0.50,
  },
  {
    category: 'round',
    lengthToCheek: 1.14,
    foreheadToCheek: 0.88,
    jawToCheek: 0.84,
    foreheadToJaw: 1.05,
    chinTaper: 0.58,
  },
  {
    category: 'square',
    lengthToCheek: 1.18,
    foreheadToCheek: 0.94,
    jawToCheek: 0.92,
    foreheadToJaw: 1.02,
    chinTaper: 0.62,
  },
  {
    category: 'oblong',
    lengthToCheek: 1.62,
    foreheadToCheek: 0.90,
    jawToCheek: 0.85,
    foreheadToJaw: 1.06,
    chinTaper: 0.54,
  },
  {
    category: 'heart',
    lengthToCheek: 1.36,
    foreheadToCheek: 0.98,
    jawToCheek: 0.72,
    foreheadToJaw: 1.36,
    chinTaper: 0.42,
  },
  {
    category: 'diamond',
    lengthToCheek: 1.38,
    foreheadToCheek: 0.79,
    jawToCheek: 0.74,
    foreheadToJaw: 1.07,
    chinTaper: 0.45,
  },
];

const RATIO_SCALES = {
  lengthToCheek: 0.18,
  foreheadToCheek: 0.08,
  jawToCheek: 0.08,
  foreheadToJaw: 0.14,
  chinTaper: 0.08,
} as const;

interface Point2D {
  x: number;
  y: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function rotatePoint(p: Point2D, center: Point2D, cosA: number, sinA: number): Point2D {
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * cosA - dy * sinA,
    y: center.y + dx * sinA + dy * cosA,
  };
}

function scorePrototypes(ratios: {
  lengthToCheek: number;
  foreheadToCheek: number;
  jawToCheek: number;
  foreheadToJaw: number;
  chinTaper: number;
}): FaceShapeCandidate[] {
  return SHAPE_PROTOTYPES.map((proto) => {
    const dLen = (ratios.lengthToCheek - proto.lengthToCheek) / RATIO_SCALES.lengthToCheek;
    const dF2C = (ratios.foreheadToCheek - proto.foreheadToCheek) / RATIO_SCALES.foreheadToCheek;
    const dJ2C = (ratios.jawToCheek - proto.jawToCheek) / RATIO_SCALES.jawToCheek;
    const dF2J = (ratios.foreheadToJaw - proto.foreheadToJaw) / RATIO_SCALES.foreheadToJaw;
    const dChin = (ratios.chinTaper - proto.chinTaper) / RATIO_SCALES.chinTaper;
    const distance = Math.sqrt(
      dLen * dLen + dF2C * dF2C + dJ2C * dJ2C + dF2J * dF2J + dChin * dChin,
    );
    return { category: proto.category, distance: Number(distance.toFixed(4)) };
  }).sort((a, b) => a.distance - b.distance || a.category.localeCompare(b.category));
}

function computeRatiosFromAligned(aligned: Record<number, Point2D>): {
  ratios: FaceShapeRatios;
  rawOvalLengthPx: number;
  extensionPx: number;
  proxyFaceLengthPx: number;
} {
  const foreheadTop = aligned[IDX.FOREHEAD_OVAL_TOP];
  const glabella = aligned[IDX.GLABELLA];
  const subnasale = aligned[IDX.SUBNASALE];
  const chin = aligned[IDX.CHIN];

  // Width measurements in roll-normalized pixel space
  const templeWidth = Math.abs(aligned[IDX.LEFT_TEMPLE].x - aligned[IDX.RIGHT_TEMPLE].x);
  const upperForeheadWidth = Math.abs(
    aligned[IDX.LEFT_UPPER_FOREHEAD].x - aligned[IDX.RIGHT_UPPER_FOREHEAD].x,
  );
  // Temple width is primary; blend gently with upper forehead to keep contour stable
  const foreheadWidthPx = 0.75 * templeWidth + 0.25 * upperForeheadWidth * 1.12;
  const cheekWidthPx = Math.abs(aligned[IDX.LEFT_CHEEK].x - aligned[IDX.RIGHT_CHEEK].x);
  const jawWidthPx = Math.abs(aligned[IDX.LEFT_JAW].x - aligned[IDX.RIGHT_JAW].x);
  const chinWidthPx = Math.abs(aligned[IDX.LEFT_LOWER_CHIN].x - aligned[IDX.RIGHT_LOWER_CHIN].x);

  const rawOvalLengthPx = Math.max(1e-6, Math.abs(chin.y - foreheadTop.y));
  const visibleForeheadPx = Math.max(1e-6, Math.abs(glabella.y - foreheadTop.y));
  const midThirdPx = Math.max(1e-6, Math.abs(subnasale.y - glabella.y));
  const lowerThirdPx = Math.max(1e-6, Math.abs(chin.y - subnasale.y));
  const avgLowerTwoThirds = (midThirdPx + lowerThirdPx) / 2;

  // ponytail: geometric thirds proxy assumes neutral frontal pose and standard lower-two-thirds proportion;
  // replace with hairline-aware rubric or depth-calibrated landmarking when FT-03 data justifies it.
  const targetUpperThird = 0.85 * avgLowerTwoThirds;
  const rawExtension = Math.max(0, targetUpperThird - visibleForeheadPx);
  const extensionPx = Math.min(rawExtension, 0.45 * avgLowerTwoThirds);
  const proxyFaceLengthPx = rawOvalLengthPx + extensionPx;

  const safeCheek = Math.max(1e-6, cheekWidthPx);
  const safeJaw = Math.max(1e-6, jawWidthPx);

  return {
    rawOvalLengthPx: Number(rawOvalLengthPx.toFixed(2)),
    extensionPx: Number(extensionPx.toFixed(2)),
    proxyFaceLengthPx: Number(proxyFaceLengthPx.toFixed(2)),
    ratios: {
      rawLengthToCheek: Number((rawOvalLengthPx / safeCheek).toFixed(4)),
      proxyLengthToCheek: Number((proxyFaceLengthPx / safeCheek).toFixed(4)),
      foreheadToCheek: Number((foreheadWidthPx / safeCheek).toFixed(4)),
      jawToCheek: Number((jawWidthPx / safeCheek).toFixed(4)),
      foreheadToJaw: Number((foreheadWidthPx / safeJaw).toFixed(4)),
      chinTaper: Number((chinWidthPx / safeJaw).toFixed(4)),
      rollDeg: 0,
      yawAsymmetry: 0,
    },
  };
}

/**
 * Estimates geometric face-shape candidate from normalized MediaPipe landmarks (468 or 478 points).
 * Applies pixel aspect correction, inter-ocular roll alignment, bounded forehead proxy, and margin/perturbation checks.
 */
export function estimateShape(
  points: LandmarkPoint[],
  width: number,
  height: number,
  options?: EstimateShapeOptions,
): FaceShapeEstimate {
  const validatedInput = options?.validated === true;
  const minMargin = options?.minMargin ?? 0.28;

  const abstain = (
    status: ModuleStatus,
    reasons: string[],
    candidates: FaceShapeCandidate[] = [],
  ): FaceShapeEstimate => ({
    schemaVersion: 'poc-0.1',
    exploratory: true,
    productionClaim: false,
    validatedInput,
    status,
    source: status === 'available' ? 'photo' : 'none',
    category: 'uncertain',
    candidates,
    ratios: null,
    foreheadProxy: null,
    confidenceBasis: {
      basis: 'abstained',
      margin: 0,
      perturbationStable: false,
      level: 'insufficient',
    },
    reasons,
  });

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return abstain('unavailable', ['Invalid image dimensions (width/height must be positive finite numbers).']);
  }

  if (options?.faceCount !== undefined && options.faceCount !== 1) {
    return abstain('unavailable', [
      `Expected exactly 1 face for shape estimation; received faceCount=${options.faceCount}.`,
    ]);
  }

  if (!Array.isArray(points) || points.length < 468) {
    return abstain('unavailable', [
      `Expected at least 468 MediaPipe landmarks; received ${Array.isArray(points) ? points.length : 0}.`,
    ]);
  }

  for (const idx of REQUIRED_SHAPE_INDICES) {
    const p = points[idx];
    if (
      !p ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      (p.z !== undefined && !Number.isFinite(p.z))
    ) {
      return abstain('unavailable', [`Missing or non-finite landmark coordinate at index ${idx}.`]);
    }
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
      return abstain('insufficient_confidence', [
        `Key landmark index ${idx} lies outside normalized [0, 1] image bounds (partial/cropped face).`,
      ]);
    }
  }

  // Pixel-space conversion (corrects portrait/landscape aspect distortion)
  const pxPoints: Record<number, Point2D> = {};
  for (const idx of REQUIRED_SHAPE_INDICES) {
    pxPoints[idx] = {
      x: points[idx].x * width,
      y: points[idx].y * height,
    };
  }

  const rightEye = pxPoints[IDX.RIGHT_EYE_OUTER];
  const leftEye = pxPoints[IDX.LEFT_EYE_OUTER];
  const eyeDist = dist2D(rightEye, leftEye);
  if (eyeDist < 20) {
    return abstain('insufficient_confidence', [
      `Inter-ocular distance (${eyeDist.toFixed(1)} px) is too small for stable geometric ratios.`,
    ]);
  }

  // Roll normalization around eye midpoint
  const rollRad = Math.atan2(leftEye.y - rightEye.y, leftEye.x - rightEye.x);
  const rollDeg = (rollRad * 180) / Math.PI;
  if (Math.abs(rollDeg) > 8) {
    return abstain('insufficient_confidence', [
      `Head roll (${rollDeg.toFixed(1)} deg) exceeds 8 deg gate; retake with level head.`,
    ]);
  }

  const center: Point2D = {
    x: (rightEye.x + leftEye.x) / 2,
    y: (rightEye.y + leftEye.y) / 2,
  };
  const cosA = Math.cos(-rollRad);
  const sinA = Math.sin(-rollRad);

  const aligned: Record<number, Point2D> = {};
  for (const idx of REQUIRED_SHAPE_INDICES) {
    aligned[idx] = rotatePoint(pxPoints[idx], center, cosA, sinA);
  }

  // Yaw asymmetry check: nose tip horizontal offset relative to cheek edges
  const leftSpan = Math.abs(aligned[IDX.LEFT_CHEEK].x - aligned[IDX.NOSE_TIP].x);
  const rightSpan = Math.abs(aligned[IDX.NOSE_TIP].x - aligned[IDX.RIGHT_CHEEK].x);
  const totalSpan = leftSpan + rightSpan;
  if (totalSpan < 40) {
    return abstain('insufficient_confidence', ['Face horizontal span is too narrow for reliable contour ratios.']);
  }
  const yawAsymmetry = Math.abs(leftSpan - rightSpan) / totalSpan;
  if (yawAsymmetry > 0.16) {
    return abstain('insufficient_confidence', [
      `Horizontal yaw asymmetry (${(yawAsymmetry * 100).toFixed(1)}%) indicates off-angle pose; retake facing camera.`,
    ]);
  }

  const computed = computeRatiosFromAligned(aligned);
  computed.ratios.rollDeg = Number(rollDeg.toFixed(2));
  computed.ratios.yawAsymmetry = Number(yawAsymmetry.toFixed(4));

  const ranked = scorePrototypes({
    lengthToCheek: computed.ratios.proxyLengthToCheek,
    foreheadToCheek: computed.ratios.foreheadToCheek,
    jawToCheek: computed.ratios.jawToCheek,
    foreheadToJaw: computed.ratios.foreheadToJaw,
    chinTaper: computed.ratios.chinTaper,
  });

  const best = ranked[0];
  const second = ranked[1];
  const margin = Number((second.distance - best.distance).toFixed(4));

  if (!validatedInput) {
    const candidatePreview = options?.allowExploratoryCandidate ? ranked.slice(0, 2) : [];
    return {
      schemaVersion: 'poc-0.1',
      exploratory: true,
      productionClaim: false,
      validatedInput: false,
      status: 'insufficient_confidence',
      source: 'none',
      category: 'uncertain',
      candidates: candidatePreview,
      ratios: computed.ratios,
      foreheadProxy: {
        method: 'geometric_facial_thirds_bounded',
        rawOvalLengthPx: computed.rawOvalLengthPx,
        extensionPx: computed.extensionPx,
        proxyFaceLengthPx: computed.proxyFaceLengthPx,
        note: 'Unvalidated input: exploratory ratios only; photo quality gate not confirmed.',
      },
      confidenceBasis: {
        basis: 'abstained',
        margin,
        perturbationStable: false,
        level: 'insufficient',
      },
      reasons: ['Input was marked unvalidated by quality gate; abstaining from validated shape assignment.'],
    };
  }

  if (best.distance > 2.2) {
    return {
      schemaVersion: 'poc-0.1',
      exploratory: true,
      productionClaim: false,
      validatedInput: true,
      status: 'insufficient_confidence',
      source: 'none',
      category: 'uncertain',
      candidates: ranked.slice(0, 2),
      ratios: computed.ratios,
      foreheadProxy: {
        method: 'geometric_facial_thirds_bounded',
        rawOvalLengthPx: computed.rawOvalLengthPx,
        extensionPx: computed.extensionPx,
        proxyFaceLengthPx: computed.proxyFaceLengthPx,
        note: 'Landmark ratios fall outside exploratory prototype bounds.',
      },
      confidenceBasis: {
        basis: 'abstained',
        margin,
        perturbationStable: false,
        level: 'insufficient',
      },
      reasons: [`Nearest geometric prototype distance (${best.distance.toFixed(2)}) exceeds plausibility bound.`],
    };
  }

  // Deterministic jitter perturbation check (±1.5% of cheek width on key contour landmarks)
  const cheekWidthPx = Math.abs(aligned[IDX.LEFT_CHEEK].x - aligned[IDX.RIGHT_CHEEK].x);
  const delta = 0.015 * cheekWidthPx;
  const perturbations: Array<[number, number]> = [
    [delta, -delta],
    [-delta, delta],
  ];
  let perturbationStable = true;
  for (const [dx, dy] of perturbations) {
    const perturbed: Record<number, Point2D> = { ...aligned };
    perturbed[IDX.FOREHEAD_OVAL_TOP] = {
      x: aligned[IDX.FOREHEAD_OVAL_TOP].x,
      y: aligned[IDX.FOREHEAD_OVAL_TOP].y + dy,
    };
    perturbed[IDX.CHIN] = { x: aligned[IDX.CHIN].x, y: aligned[IDX.CHIN].y - dy };
    perturbed[IDX.LEFT_CHEEK] = { x: aligned[IDX.LEFT_CHEEK].x + dx, y: aligned[IDX.LEFT_CHEEK].y };
    perturbed[IDX.RIGHT_CHEEK] = { x: aligned[IDX.RIGHT_CHEEK].x - dx, y: aligned[IDX.RIGHT_CHEEK].y };
    perturbed[IDX.LEFT_JAW] = { x: aligned[IDX.LEFT_JAW].x - dx, y: aligned[IDX.LEFT_JAW].y };
    perturbed[IDX.RIGHT_JAW] = { x: aligned[IDX.RIGHT_JAW].x + dx, y: aligned[IDX.RIGHT_JAW].y };
    const pComputed = computeRatiosFromAligned(perturbed);
    const pRanked = scorePrototypes({
      lengthToCheek: pComputed.ratios.proxyLengthToCheek,
      foreheadToCheek: pComputed.ratios.foreheadToCheek,
      jawToCheek: pComputed.ratios.jawToCheek,
      foreheadToJaw: pComputed.ratios.foreheadToJaw,
      chinTaper: pComputed.ratios.chinTaper,
    });
    if (pRanked[0].category !== best.category) {
      perturbationStable = false;
      break;
    }
  }

  const isAmbiguous = margin < minMargin || (!perturbationStable && margin < minMargin * 1.6);
  const reasons: string[] = [];
  if (isAmbiguous) {
    if (margin < minMargin) {
      reasons.push(
        `Boundary overlap between '${best.category}' and '${second.category}' (margin ${margin.toFixed(3)} < ${minMargin}).`,
      );
    }
    if (!perturbationStable) {
      reasons.push('Small contour perturbations (±1.5% cheek width) shifted the top candidate.');
    }
  } else {
    reasons.push(
      `Clear geometric separation toward '${best.category}' over '${second.category}' (margin ${margin.toFixed(3)}).`,
    );
  }

  return {
    schemaVersion: 'poc-0.1',
    exploratory: true,
    productionClaim: false,
    validatedInput: true,
    status: 'available',
    source: 'photo',
    category: isAmbiguous ? 'mixed' : best.category,
    candidates: isAmbiguous ? [best, second] : [best],
    ratios: computed.ratios,
    foreheadProxy: {
      method: 'geometric_facial_thirds_bounded',
      rawOvalLengthPx: computed.rawOvalLengthPx,
      extensionPx: computed.extensionPx,
      proxyFaceLengthPx: computed.proxyFaceLengthPx,
      note: 'Landmark 10 reflects upper face oval, not anatomical hairline; bounded facial-thirds proxy applied.',
    },
    confidenceBasis: {
      basis: 'geometric_margin_and_perturbation_stability',
      margin,
      perturbationStable,
      level: isAmbiguous ? 'low' : 'moderate',
    },
    reasons,
  };
}

// ============================================================================
// Personal Color Sampling & Color Space Conversions
// ============================================================================

export function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-6) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
    if (h < 0) h += 360;
  }

  const s = max <= 1e-6 ? 0 : delta / max;
  return {
    h: Number(h.toFixed(2)),
    s: Number(s.toFixed(4)),
    v: Number(max.toFixed(4)),
  };
}

function srgbChannelToLinear(c8: number): number {
  const c = clamp(c8, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab(r: number, g: number, b: number): LabColor {
  const rl = srgbChannelToLinear(r);
  const gl = srgbChannelToLinear(g);
  const bl = srgbChannelToLinear(b);

  // sRGB D65 -> CIE XYZ (IEC 61966-2-1)
  const x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750;
  const z = rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041;

  // D65 reference white
  const Xn = 0.95047;
  const Yn = 1.0;
  const Zn = 1.08883;

  const f = (t: number): number =>
    t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;

  const fx = f(x / Xn);
  const fy = f(y / Yn);
  const fz = f(z / Zn);

  return {
    L: Number((116 * fy - 16).toFixed(2)),
    a: Number((500 * (fx - fy)).toFixed(2)),
    b: Number((200 * (fy - fz)).toFixed(2)),
  };
}

export function deltaE76(c1: LabColor, c2: LabColor): number {
  return Number(
    Math.hypot(c1.L - c2.L, c1.a - c2.a, c1.b - c2.b).toFixed(2),
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

const DIRECTION_SWATCHES: Record<Exclude<ColorDirection, 'uncertain'>, NamedSwatch[]> = {
  warm: [
    { name: 'Warm Terracotta', hex: '#B85D43', note: 'Earthy warm anchor for shirts or outerwear.' },
    { name: 'Soft Olive', hex: '#6E7A4B', note: 'Muted warm-neutral green to test near the face.' },
    { name: 'Warm Cream', hex: '#F3E5CF', note: 'Softer alternative to stark blue-white.' },
    { name: 'Camel Gold', hex: '#C69254', note: 'Mid-tone warm accent for layering.' },
  ],
  cool: [
    { name: 'Slate Blue', hex: '#526A85', note: 'Cool-muted blue to compare against warm greys.' },
    { name: 'Cool Berry', hex: '#8A3E5B', note: 'Rich cool accent for draping comparison.' },
    { name: 'Soft Pewter', hex: '#8C929C', note: 'Neutral-cool grey base layer.' },
    { name: 'Crisp Chalk', hex: '#F4F6FA', note: 'Clean light neutral with slight cool balance.' },
  ],
  neutral: [
    { name: 'Balanced Taupe', hex: '#8B7D74', note: 'Low-chroma neutral bridging warm and cool.' },
    { name: 'Soft Teal', hex: '#3F7A7D', note: 'Mid-temperature teal suitable for side-by-side draping.' },
    { name: 'Warm Navy', hex: '#283A52', note: 'Versatile dark anchor softer than stark black.' },
    { name: 'Oatmeal Stone', hex: '#DFD6C9', note: 'Balanced light base layer.' },
  ],
};

const PREFERENCE_SWATCH_MAP: Record<string, NamedSwatch> = {
  navy: { name: 'Warm Navy', hex: '#283A52', note: 'User-selected dark neutral base.' },
  olive: { name: 'Soft Olive', hex: '#6E7A4B', note: 'User-selected muted green.' },
  terracotta: { name: 'Warm Terracotta', hex: '#B85D43', note: 'User-selected warm earth tone.' },
  cream: { name: 'Warm Cream', hex: '#F3E5CF', note: 'User-selected soft light neutral.' },
  berry: { name: 'Cool Berry', hex: '#8A3E5B', note: 'User-selected cool accent.' },
  slate: { name: 'Slate Blue', hex: '#526A85', note: 'User-selected cool-muted blue.' },
  teal: { name: 'Soft Teal', hex: '#3F7A7D', note: 'User-selected balanced teal.' },
  charcoal: { name: 'Charcoal Grey', hex: '#3E434B', note: 'User-selected dark neutral.' },
  black: { name: 'Soft Charcoal', hex: '#26292E', note: 'User-selected dark wardrobe staple.' },
  white: { name: 'Soft Ivory', hex: '#F4F2EC', note: 'User-selected light wardrobe staple.' },
  emerald: { name: 'Deep Emerald', hex: '#256B5B', note: 'User-selected rich green.' },
  burgundy: { name: 'Deep Burgundy', hex: '#6D2E3A', note: 'User-selected deep red-plum.' },
};

function buildPreferenceSwatches(pref?: ColorPreferenceInput): {
  source: 'preference' | 'general';
  label: 'Preferensi' | 'Umum';
  swatches: NamedSwatch[];
} {
  const allowed = (swatch: NamedSwatch) => !colorMatchesUserPreference([swatch], pref?.avoidedColors ?? []);
  if (pref?.preferredColors && pref.preferredColors.length > 0) {
    const matched: NamedSwatch[] = [];
    for (const raw of pref.preferredColors) {
      const key = raw.trim().toLowerCase();
      if (!key) continue;
      if (Object.hasOwn(PREFERENCE_SWATCH_MAP,key) && allowed(PREFERENCE_SWATCH_MAP[key])) matched.push(PREFERENCE_SWATCH_MAP[key]);
    }
    if (matched.length > 0) {
      return { source: 'preference', label: 'Preferensi', swatches: matched.slice(0, 4) };
    }
  }

  if (pref?.temperaturePreference) {
    return {
      source: 'preference',
      label: 'Preferensi',
      swatches: DIRECTION_SWATCHES[pref.temperaturePreference].filter(allowed),
    };
  }

  return {
    source: 'general',
    label: 'Umum',
    swatches: DIRECTION_SWATCHES.neutral.filter(allowed),
  };
}

function classifyDirection(lab: LabColor): { direction: ColorDirection; warmCoolIndex: number } {
  // Heuristic chromatic balance in CIE Lab (NOT biological undertone truth):
  // Higher b* relative to a* leans warmer/yellow-golden; lower b* relative to a* leans cooler/rosy-blue.
  const warmCoolIndex = Number((lab.b - 0.65 * lab.a).toFixed(2));
  if (warmCoolIndex >= 8.5) {
    return { direction: 'warm', warmCoolIndex };
  }
  if (warmCoolIndex <= 3.0) {
    return { direction: 'cool', warmCoolIndex };
  }
  return { direction: 'neutral', warmCoolIndex };
}

function deriveRoisFromLandmarks(
  landmarks: LandmarkPoint[],
  width: number,
  height: number,
): ColorRoiRect[] {
  const nose = landmarks[IDX.NOSE_TIP];
  const rEye = landmarks[IDX.RIGHT_EYE_OUTER];
  const lEye = landmarks[IDX.LEFT_EYE_OUTER];
  const rCheek = landmarks[IDX.RIGHT_CHEEK];
  const lCheek = landmarks[IDX.LEFT_CHEEK];
  const glabella = landmarks[IDX.GLABELLA];
  const fTop = landmarks[IDX.FOREHEAD_OVAL_TOP];

  const boxW = Math.max(6, Math.round(Math.abs(lEye.x - rEye.x) * width * 0.22));
  const boxH = Math.max(6, Math.round(boxW * 0.75));

  const foreheadCx = glabella.x * width;
  const foreheadCy = ((glabella.y + fTop.y) / 2) * height;

  const rCheekCx = (0.45 * rCheek.x + 0.55 * rEye.x) * width;
  const rCheekCy = (0.62 * nose.y + 0.38 * rEye.y) * height;

  const lCheekCx = (0.45 * lCheek.x + 0.55 * lEye.x) * width;
  const lCheekCy = (0.62 * nose.y + 0.38 * lEye.y) * height;

  return [
    {
      label: 'forehead',
      x: Math.round(foreheadCx - boxW / 2),
      y: Math.round(foreheadCy - boxH / 2),
      width: boxW,
      height: boxH,
      normalized: false,
    },
    {
      label: 'right_cheek',
      x: Math.round(rCheekCx - boxW / 2),
      y: Math.round(rCheekCy - boxH / 2),
      width: boxW,
      height: boxH,
      normalized: false,
    },
    {
      label: 'left_cheek',
      x: Math.round(lCheekCx - boxW / 2),
      y: Math.round(lCheekCy - boxH / 2),
      width: boxW,
      height: boxH,
      normalized: false,
    },
  ];
}

const STANDARD_LIMITATIONS = [
  'Single RGB photo cannot measure true biological skin undertone.',
  'Camera auto-white-balance, ambient illuminant, and display gamma shift sampled values.',
  'Swatches are tentative draping candidates, not 12/16-season typing.',
];

/**
 * Samples facial ROIs from an RGBA buffer under known illumination conditions.
 * Abstains whenever illumination is unknown/unreliable, lighting cast is severe, or ROIs disagree,
 * and returns a clearly labeled preference or general fallback.
 */
export function sampleColor(input: SampleColorInput): SampleColorResult {
  const prefFallback = buildPreferenceSwatches(input.preferenceFallback);

  const abstain = (
    status: ModuleStatus,
    reasons: string[],
    roiStats: RoiColorStats[] = [],
    aggregate: SampleColorResult['aggregate'] = null,
  ): SampleColorResult => ({
    schemaVersion: 'poc-0.1',
    exploratory: true,
    productionClaim: false,
    photoAnalysisUsed: false,
    status,
    source: prefFallback.source,
    direction: 'uncertain',
    swatches: [],
    roiStats,
    aggregate,
    fallback: {
      used: true,
      source: prefFallback.source,
      label: prefFallback.label,
      swatches: prefFallback.swatches,
      reason: 'Photo color signal withheld; serving clearly labeled non-photo fallback.',
    },
    reasons,
    limitations: STANDARD_LIMITATIONS,
  });

  // Strict illumination gate: never estimate palette from photo without known reliable illumination
  const illum = input.illumination;
  if (!illum || illum.known !== true || illum.illuminant === 'unknown') {
    return abstain('insufficient_confidence', [
      'Illumination is unknown or not declared; abstaining from photo color sampling.',
    ]);
  }
  if (illum.whiteBalanceReliable !== true) {
    return abstain('insufficient_confidence', [
      'White balance marked unreliable; abstaining from photo color sampling.',
    ]);
  }
  if (
    illum.illuminant === 'warm_cast' ||
    illum.illuminant === 'cool_cast' ||
    illum.illuminant === 'mixed'
  ) {
    return abstain('insufficient_confidence', [
      `Ambient illuminant ('${illum.illuminant}') introduces uncontrolled color cast; retake in neutral daylight.`,
    ]);
  }

  const width = input.width ?? 0;
  const height = input.height ?? 0;
  const rgba = input.rgba;
  if (!rgba || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return abstain('unavailable', ['Missing or invalid RGBA pixel buffer or image dimensions.']);
  }
  if (rgba.length < width * height * 4) {
    return abstain('unavailable', ['RGBA buffer length is smaller than width * height * 4.']);
  }

  let rois: ColorRoiRect[] = input.rois ?? [];
  if (rois.length === 0 && input.landmarks && input.landmarks.length >= 468) {
    rois = deriveRoisFromLandmarks(input.landmarks, width, height);
  }
  if (rois.length < 2) {
    return abstain('unavailable', [
      'At least 2 unoccluded facial ROIs (or valid landmarks) are required for consistency checking.',
    ]);
  }

  const roiStats: RoiColorStats[] = [];
  for (const roi of rois) {
    const rx = Math.max(0, Math.floor(roi.normalized ? roi.x * width : roi.x));
    const ry = Math.max(0, Math.floor(roi.normalized ? roi.y * height : roi.y));
    const rw = Math.max(1, Math.floor(roi.normalized ? roi.width * width : roi.width));
    const rh = Math.max(1, Math.floor(roi.normalized ? roi.height * height : roi.height));
    const xEnd = Math.min(width, rx + rw);
    const yEnd = Math.min(height, ry + rh);

    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    let rejectedHighlightPixels = 0;
    let rejectedShadowPixels = 0;

    for (let y = ry; y < yEnd; y++) {
      for (let x = rx; x < xEnd; x++) {
        const offset = (y * width + x) * 4;
        const r = rgba[offset];
        const g = rgba[offset + 1];
        const b = rgba[offset + 2];
        const a = rgba[offset + 3];
        if (a < 200) continue;

        if (r >= 250 || g >= 250 || b >= 250) {
          rejectedHighlightPixels++;
          continue;
        }
        if (Math.max(r, g, b) <= 18) {
          rejectedShadowPixels++;
          continue;
        }
        rs.push(r);
        gs.push(g);
        bs.push(b);
      }
    }

    if (rs.length < 9) {
      return abstain(
        'insufficient_confidence',
        [`ROI '${roi.label}' has too few valid non-clipped pixels (${rs.length} < 9).`],
        roiStats,
      );
    }

    const medRgb: RgbColor = {
      r: Math.round(median(rs)),
      g: Math.round(median(gs)),
      b: Math.round(median(bs)),
    };
    const medLab = rgbToLab(medRgb.r, medRgb.g, medRgb.b);
    if (medLab.L >= 94 || medLab.L <= 12) {
      return abstain(
        'insufficient_confidence',
        [`ROI '${roi.label}' median lightness (L*=${medLab.L}) indicates clipping or severe underexposure.`],
        roiStats,
      );
    }

    roiStats.push({
      label: roi.label,
      retainedPixels: rs.length,
      rejectedHighlightPixels,
      rejectedShadowPixels,
      rgb: medRgb,
      hsv: rgbToHsv(medRgb.r, medRgb.g, medRgb.b),
      lab: medLab,
    });
  }

  // Inter-ROI consistency check (catches directional shadows, makeup contrast, or partial occlusion)
  let maxRoiDeltaE = 0;
  for (let i = 0; i < roiStats.length; i++) {
    for (let j = i + 1; j < roiStats.length; j++) {
      const de = deltaE76(roiStats[i].lab, roiStats[j].lab);
      if (de > maxRoiDeltaE) maxRoiDeltaE = de;
    }
  }

  const aggRgb: RgbColor = {
    r: Math.round(median(roiStats.map((s) => s.rgb.r))),
    g: Math.round(median(roiStats.map((s) => s.rgb.g))),
    b: Math.round(median(roiStats.map((s) => s.rgb.b))),
  };
  const aggLab = rgbToLab(aggRgb.r, aggRgb.g, aggRgb.b);
  const aggHsv = rgbToHsv(aggRgb.r, aggRgb.g, aggRgb.b);
  const baseClass = classifyDirection(aggLab);

  // Lighting perturbation sensitivity test (±5% white balance R/B drift, ±6% gain)
  const perturbations: Array<[number, number, number]> = [
    [1.05, 1.0, 0.95],
    [0.95, 1.0, 1.05],
    [1.06, 1.06, 1.06],
    [0.94, 0.94, 0.94],
  ];
  const perturbationDirections = perturbations.map(([kr, kg, kb]) => {
    const pLab = rgbToLab(
      clamp(Math.round(aggRgb.r * kr), 0, 255),
      clamp(Math.round(aggRgb.g * kg), 0, 255),
      clamp(Math.round(aggRgb.b * kb), 0, 255),
    );
    return classifyDirection(pLab).direction;
  });
  const perturbationStable = perturbationDirections.every((d) => d === baseClass.direction);

  const aggregate: SampleColorResult['aggregate'] = {
    rgb: aggRgb,
    hsv: aggHsv,
    lab: aggLab,
    maxRoiDeltaE,
    warmCoolIndex: baseClass.warmCoolIndex,
    perturbationStable,
    ...(input.perturbationTest ? { perturbationDirections } : {}),
  };

  if (maxRoiDeltaE > 14) {
    return abstain(
      'insufficient_confidence',
      [
        `Inter-ROI color spread (max DeltaE=${maxRoiDeltaE.toFixed(1)} > 14.0) indicates uneven lighting or shadow.`,
      ],
      roiStats,
      aggregate,
    );
  }

  // Detect severe uncompensated chromatic cast (green/magenta/extreme tint)
  if (aggLab.a < -5 || aggLab.a > 28 || Math.abs(aggLab.b) > 36) {
    return abstain(
      'insufficient_confidence',
      [
        `Sampled chromatic coordinates (a*=${aggLab.a}, b*=${aggLab.b}) show strong color cast; retake in neutral lighting.`,
      ],
      roiStats,
      aggregate,
    );
  }

  if (!perturbationStable) {
    return abstain(
      'insufficient_confidence',
      [
        `Borderline signal (warmCoolIndex=${baseClass.warmCoolIndex}) flips under ±5% white-balance perturbation; withholding photo direction.`,
      ],
      roiStats,
      aggregate,
    );
  }

  const direction = baseClass.direction as Exclude<ColorDirection, 'uncertain'>;
  return {
    schemaVersion: 'poc-0.1',
    exploratory: true,
    productionClaim: false,
    photoAnalysisUsed: true,
    status: 'available',
    source: 'photo',
    direction,
    swatches: DIRECTION_SWATCHES[direction],
    roiStats,
    aggregate,
    fallback: {
      used: false,
      source: 'none',
      label: 'None',
      swatches: [],
      reason: 'Photo signal passed illumination, ROI consistency, and perturbation checks.',
    },
    reasons: [
      `Tentative '${direction}' direction (warmCoolIndex=${baseClass.warmCoolIndex}, maxRoiDeltaE=${maxRoiDeltaE.toFixed(1)}, perturbationStable=true).`,
    ],
    limitations: STANDARD_LIMITATIONS,
  };
}

// ============================================================================
// Deterministic Rule-Based Recommendation Engine
// ============================================================================

const KNOWN_PREF_KEYS = new Set([
  'goals',
  'context',
  'preferredColors',
  'avoidedColors',
  'maintenanceLevel',
  'hairLength',
  'hairTexture',
  'headwearOrCoverage',
  'groomingPreference',
  'budgetTier',
]);

interface HairstyleRuleItem {
  id: string;
  title: string;
  effort: 'low' | 'medium' | 'high';
  coveredCompatible: boolean;
  shapes: ReadonlyArray<FaceShapeResultCategory>;
  lengths: ReadonlyArray<'short' | 'medium' | 'long' | 'covered'>;
  rationaleShape: string;
  rationaleGeneral: string;
  tryStep: string;
}

const HAIRSTYLE_CATALOG: readonly HairstyleRuleItem[] = [
  {
    id: 'hs-soft-layer-frame',
    title: 'Soft Face-Framing Layers',
    effort: 'medium',
    coveredCompatible: false,
    shapes: ['square', 'round', 'diamond', 'mixed'],
    lengths: ['medium', 'long'],
    rationaleShape: 'Soft diagonal layers around cheekbone/jaw soften sharp angles or add vertical line.',
    rationaleGeneral: 'Versatile framing option that adjusts volume without heavy daily styling.',
    tryStep: 'Ask stylist for subtle cheekbone-to-collarbone layering with minimal bulk removal.',
  },
  {
    id: 'hs-crown-volume-taper',
    title: 'Light Crown Volume with Tapered Sides',
    effort: 'low',
    coveredCompatible: false,
    shapes: ['round', 'square', 'oval'],
    lengths: ['short', 'medium'],
    rationaleShape: 'Modest top lift elongates compact vertical proportions while keeping sides neat.',
    rationaleGeneral: 'Low-maintenance silhouette that keeps sides tidy and adds balanced top height.',
    tryStep: 'Keep sides neatly tapered and towel-dry top slightly upward before air-drying.',
  },
  {
    id: 'hs-chin-soft-wave',
    title: 'Jaw-Level Texture or Soft Fringe',
    effort: 'medium',
    coveredCompatible: false,
    shapes: ['oblong', 'heart', 'diamond'],
    lengths: ['short', 'medium'],
    rationaleShape: 'Width near jaw/cheek or a light brow-skimming fringe balances elongated or top-wide proportions.',
    rationaleGeneral: 'Adds horizontal softness near the mid-face for balanced framing.',
    tryStep: 'Test a wispy side-swept section first before committing to a full fringe.',
  },
  {
    id: 'hs-clean-low-part',
    title: 'Natural Side Part (Low Effort)',
    effort: 'low',
    coveredCompatible: false,
    shapes: ['oval', 'round', 'square', 'oblong', 'heart', 'diamond', 'mixed'],
    lengths: ['short', 'medium', 'long'],
    rationaleShape: 'Asymmetric part breaks bilateral symmetry gently across diverse facial proportions.',
    rationaleGeneral: 'Simple, reversible parting change requiring zero heat tools.',
    tryStep: 'Shift your natural part ~1–2 cm off-center after washing while hair is damp.',
  },
  {
    id: 'hs-undercap-soft-drape',
    title: 'Breathable Undercap & Soft Cheek-Line Draping',
    effort: 'low',
    coveredCompatible: true,
    shapes: ['oval', 'round', 'square', 'oblong', 'heart', 'diamond', 'mixed'],
    lengths: ['covered', 'short', 'medium', 'long'],
    rationaleShape: 'Adjustable side folds allow subtle vertical or horizontal framing around the jaw and temple.',
    rationaleGeneral: 'Prioritizes secure comfort, breathable fabric, and easy daily draping.',
    tryStep: 'Pair a matte cotton undercap with a soft fold positioned just past the outer cheekbone.',
  },
  {
    id: 'hs-layered-wrap-volume',
    title: 'Balanced Crown Fold & Neckline Tuck',
    effort: 'low',
    coveredCompatible: true,
    shapes: ['round', 'square', 'heart', 'diamond', 'mixed'],
    lengths: ['covered', 'medium', 'long'],
    rationaleShape: 'A neat diagonal fold near the temple adds balanced vertical flow without bulk at the jaw.',
    rationaleGeneral: 'Structured, stay-put wrap suitable for work or formal settings.',
    tryStep: 'Pin loosely at the temple rather than under the chin to keep the lower jaw line airy.',
  },
  {
    id: 'hs-loose-low-knot',
    title: 'Relaxed Low Tie with Soft Tendrils',
    effort: 'low',
    coveredCompatible: false,
    shapes: ['oval', 'heart', 'oblong', 'mixed'],
    lengths: ['medium', 'long'],
    rationaleShape: 'Keeps weight low near the nape while light front strands soften forehead-to-chin transition.',
    rationaleGeneral: 'Quick practical everyday tie with minimal tension.',
    tryStep: 'Use a fabric-covered band at nape height and leave two light strands loose if desired.',
  },
];

interface OutfitRuleItem {
  id: string;
  title: string;
  context: 'casual' | 'formal' | 'mixed';
  effort: 'low' | 'medium';
  direction: 'warm' | 'cool' | 'neutral';
  modestFriendly: boolean;
  colors: NamedSwatch[];
  rationale: string;
  tryStep: string;
}

const OUTFIT_CATALOG: readonly OutfitRuleItem[] = [
  {
    id: 'out-warm-earth-layer',
    title: 'Warm Cream Tee + Soft Olive Overshirt',
    context: 'casual',
    effort: 'low',
    direction: 'warm',
    modestFriendly: true,
    colors: [DIRECTION_SWATCHES.warm[2], DIRECTION_SWATCHES.warm[1]],
    rationale: 'Soft warm-neutral pairing avoids harsh high contrast and layers cleanly.',
    tryStep: 'Try a cream base layer with an unbuttoned olive overshirt in daylight near a mirror.',
  },
  {
    id: 'out-warm-terracotta-knit',
    title: 'Terracotta Top + Oatmeal Stone Trousers',
    context: 'mixed',
    effort: 'low',
    direction: 'warm',
    modestFriendly: true,
    colors: [DIRECTION_SWATCHES.warm[0], DIRECTION_SWATCHES.neutral[3]],
    rationale: 'Brings muted warmth near the collar while grounding the lower half in stone neutral.',
    tryStep: 'Hold a terracotta scarf or shirt collar under your chin in neutral daylight to check comfort.',
  },
  {
    id: 'out-cool-slate-monochrome',
    title: 'Slate Blue Shirt + Soft Pewter Trousers',
    context: 'formal',
    effort: 'low',
    direction: 'cool',
    modestFriendly: true,
    colors: [DIRECTION_SWATCHES.cool[0], DIRECTION_SWATCHES.cool[2]],
    rationale: 'Muted cool tonal pairing reads structured for office or formal contexts without harshness.',
    tryStep: 'Pair matte slate blue with mid-grey trousers and neutral shoes.',
  },
  {
    id: 'out-cool-berry-accent',
    title: 'Crisp Chalk Shirt + Cool Berry Layer',
    context: 'mixed',
    effort: 'medium',
    direction: 'cool',
    modestFriendly: true,
    colors: [DIRECTION_SWATCHES.cool[3], DIRECTION_SWATCHES.cool[1]],
    rationale: 'Clean light base next to a rich cool accent creates clear visual focus.',
    tryStep: 'Start with a chalk-white base layer and test berry as a cardigan or scarf accent.',
  },
  {
    id: 'out-neutral-navy-teal',
    title: 'Soft Teal Top + Warm Navy Outerwear',
    context: 'mixed',
    effort: 'low',
    direction: 'neutral',
    modestFriendly: true,
    colors: [DIRECTION_SWATCHES.neutral[1], DIRECTION_SWATCHES.neutral[2]],
    rationale: 'Mid-temperature teal and warm navy work reliably across most ambient lighting.',
    tryStep: 'Wear teal closest to the collar with a navy outer layer for an easy two-piece look.',
  },
  {
    id: 'out-neutral-taupe-oat',
    title: 'Oatmeal Stone Knit + Balanced Taupe Bottoms',
    context: 'casual',
    effort: 'low',
    direction: 'neutral',
    modestFriendly: true,
    colors: [DIRECTION_SWATCHES.neutral[3], DIRECTION_SWATCHES.neutral[0]],
    rationale: 'Low-saturation neutral palette simplifies mix-and-match across existing wardrobe items.',
    tryStep: 'Combine matte knit texture with structured straight-leg trousers or skirt.',
  },
];

interface GroomingRuleItem {
  id: string;
  title: string;
  effort: 'low' | 'medium';
  mode: 'none' | 'minimal' | 'standard';
  rationale: string;
  tryStep: string;
}

const GROOMING_CATALOG: readonly GroomingRuleItem[] = [
  {
    id: 'grm-clean-water-sun',
    title: 'Basic Cleanse & Everyday Sun Shield Habit',
    effort: 'low',
    mode: 'minimal',
    rationale: 'Keeps daily routine fast and practical without multi-step product clutter.',
    tryStep: 'Stick to one gentle wash and one comfortable daytime protector you already tolerate well.',
  },
  {
    id: 'grm-neat-brow-brush',
    title: 'Natural Brow & Hairline Tidy (Zero Product)',
    effort: 'low',
    mode: 'none',
    rationale: 'Uses mechanical brushing only—no cosmetics, skin assumptions, or purchases needed.',
    tryStep: 'Brush brows upward and outward with a clean spoolie or comb after washing your face.',
  },
  {
    id: 'grm-matte-blotting',
    title: 'Midday Shine Blotting Paper or Tissue',
    effort: 'low',
    mode: 'none',
    rationale: 'Simple comfort habit for humid days without adding leave-on products.',
    tryStep: 'Press a plain tissue lightly on the T-zone midday instead of rubbing.',
  },
  {
    id: 'grm-balanced-lip-balm',
    title: 'Unscented Lip Comfort Balm',
    effort: 'low',
    mode: 'minimal',
    rationale: 'Practical comfort staple suitable for air-conditioned or dry indoor environments.',
    tryStep: 'Keep a plain balm handy and apply lightly before heading outdoors.',
  },
  {
    id: 'grm-structured-trim-check',
    title: 'Consistent 3–4 Week Collar/Sideburn Tidy',
    effort: 'medium',
    mode: 'standard',
    rationale: 'Maintains clean silhouette around the neck and ears without changing overall length.',
    tryStep: 'Note your preferred neck/ear line after a good trim so maintenance stays repeatable.',
  },
];

function colorMatchesUserPreference(swatches: NamedSwatch[], colorTerms: string[]): boolean {
  const normalizedTerms = colorTerms.map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (normalizedTerms.length === 0) return false;
  return swatches.some((sw) => {
    const nameLower = sw.name.toLowerCase();
    return normalizedTerms.some((term) => nameLower.includes(term));
  });
}

function inferDirectionFromColorNames(colorNames: string[]): 'warm' | 'cool' | null {
  const lower = colorNames.map((c) => c.toLowerCase());
  const warmHits = lower.filter((c) =>
    ['terracotta', 'olive', 'cream', 'camel', 'gold', 'mustard', 'rust', 'coral', 'amber'].some(
      (k) => c.includes(k),
    ),
  ).length;
  const coolHits = lower.filter((c) =>
    ['slate', 'berry', 'pewter', 'chalk', 'cobalt', 'plum', 'emerald', 'burgundy', 'silver'].some(
      (k) => c.includes(k),
    ),
  ).length;
  if (warmHits > coolHits) return 'warm';
  if (coolHits > warmHits) return 'cool';
  return null;
}

/**
 * Deterministic rule-based recommendation engine.
 * Strictly separates validated photo signals, explicit user preferences, and general defaults.
 * Options can be empty after hard filters. No sensitive/health/attractiveness inference.
 */
export function recommend(input: RecommendInput): RecommendResult {
  if (input.cancelled) {
    const cancelledMod: RecommendationModuleResult = {
      status: 'cancelled',
      source: 'general',
      options: [],
      note: 'Session cancelled; no recommendations generated.',
    };
    return {
      schemaVersion: 'poc-0.1',
      exploratory: true,
      productionClaim: false,
      moduleStatus: {
        faceShape: 'cancelled',
        personalColor: 'cancelled',
        hairstyle: 'cancelled',
        outfit: 'cancelled',
        grooming: 'cancelled',
      },
      priorityActions: [],
      modules: {
        hairstyle: cancelledMod,
        outfit: cancelledMod,
        grooming: cancelledMod,
      },
      conflicts: [],
      ignoredPreferences: [],
      guardrails: {
        noSensitiveInference: true,
        noAttractivenessRating: true,
        noHealthOrSkinDiagnosis: true,
        noForcedPurchase: true,
        photoSignalUsedForShape: false,
        photoSignalUsedForColor: false,
      },
    };
  }

  const prefs: UserPreferences = input.preferences ?? {};
  const ignoredPreferences: string[] = [];
  for (const key of Object.keys(prefs)) {
    if (!KNOWN_PREF_KEYS.has(key)) {
      ignoredPreferences.push(`unrecognized_key:${key}`);
    }
  }

  const validContext =
    prefs.context === 'casual' || prefs.context === 'formal' || prefs.context === 'mixed'
      ? prefs.context
      : 'mixed';
  const validMaintenance =
    prefs.maintenanceLevel === 'low' ||
    prefs.maintenanceLevel === 'medium' ||
    prefs.maintenanceLevel === 'high'
      ? prefs.maintenanceLevel
      : undefined;
  const validHairLength =
    prefs.hairLength === 'short' ||
    prefs.hairLength === 'medium' ||
    prefs.hairLength === 'long' ||
    prefs.hairLength === 'covered'
      ? prefs.hairLength
      : undefined;
  const validCoverage =
    prefs.headwearOrCoverage === 'none' ||
    prefs.headwearOrCoverage === 'headscarf_hijab' ||
    prefs.headwearOrCoverage === 'cap_hat' ||
    prefs.headwearOrCoverage === 'modest_coverage'
      ? prefs.headwearOrCoverage
      : undefined;
  const validGrooming =
    prefs.groomingPreference === 'minimal' ||
    prefs.groomingPreference === 'standard' ||
    prefs.groomingPreference === 'none'
      ? prefs.groomingPreference
      : undefined;

  const preferredColors = Array.isArray(prefs.preferredColors)
    ? prefs.preferredColors.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];
  const avoidedColors = Array.isArray(prefs.avoidedColors)
    ? prefs.avoidedColors.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];

  const shapeValid = Boolean(
    input.faceShape &&
      input.faceShape.status === 'available' &&
      input.faceShape.validatedInput === true &&
      input.faceShape.source === 'photo' &&
      input.faceShape.category !== 'uncertain',
  );
  const activeShapeCategory: FaceShapeResultCategory = shapeValid
    ? input.faceShape!.category
    : 'uncertain';

  const colorValid = Boolean(
    input.colorAnalysis &&
      input.colorAnalysis.status === 'available' &&
      input.colorAnalysis.photoAnalysisUsed === true &&
      input.colorAnalysis.source === 'photo' &&
      input.colorAnalysis.direction !== 'uncertain',
  );
  const photoDirection: Exclude<ColorDirection, 'uncertain'> | null = colorValid
    ? (input.colorAnalysis!.direction as Exclude<ColorDirection, 'uncertain'>)
    : null;

  const conflicts: string[] = [];

  // --------------------------------------------------------------------------
  // 1. Hairstyle / Headwear-Framing Module
  // --------------------------------------------------------------------------
  const isCovered =
    validHairLength === 'covered' ||
    validCoverage === 'headscarf_hijab' ||
    validCoverage === 'modest_coverage';

  const hasHairPrefs = Boolean(validHairLength || validCoverage || validMaintenance || prefs.hairTexture);
  const hairstyleSource: 'photo' | 'preference' | 'general' = shapeValid
    ? 'photo'
    : hasHairPrefs
      ? 'preference'
      : 'general';

  const scoredHair = HAIRSTYLE_CATALOG.filter((item) => {
    if (isCovered && !item.coveredCompatible) return false;
    if (!isCovered && validCoverage !== 'cap_hat' && item.lengths.every((l) => l === 'covered')) {
      return false;
    }
    if (validMaintenance === 'low' && item.effort !== 'low') return false;
    if (!isCovered && validHairLength && !item.lengths.includes(validHairLength)) return false;
    return true;
  }).map((item) => {
    let score = 0;
    if (shapeValid && item.shapes.includes(activeShapeCategory)) score += 3;
    if (isCovered && item.coveredCompatible) score += 4;
    if (validMaintenance === 'low' && item.effort === 'low') score += 2;
    return { item, score };
  });

  // Fallback if overly strict filters left < 2 items
  let finalHair = scoredHair.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  if (finalHair.length < 2) {
    const fallbackPool = HAIRSTYLE_CATALOG.filter((item) =>
      isCovered ? item.coveredCompatible : !item.coveredCompatible || item.lengths.includes('short'),
    ).map((item) => ({ item, score: 0 }));
    const seen = new Set(finalHair.map((x) => x.item.id));
    for (const candidate of fallbackPool) {
      if (!seen.has(candidate.item.id)) {
        finalHair.push(candidate);
        seen.add(candidate.item.id);
      }
      if (finalHair.length >= 2) break;
    }
  }

  const hairstyleOptions: RecommendationOption[] = finalHair.slice(0, 3).map(({ item }) => {
    const itemSource: 'photo' | 'preference' | 'general' =
      shapeValid && item.shapes.includes(activeShapeCategory)
        ? 'photo'
        : hasHairPrefs
          ? 'preference'
          : 'general';
    return {
      id: item.id,
      title: item.title,
      effort: item.effort,
      source: itemSource,
      rationale: shapeValid ? item.rationaleShape : item.rationaleGeneral,
      limits: shapeValid
        ? 'Based on exploratory geometric proportion signals, not hair texture or density from photo.'
        : 'No validated photo shape signal used; relies on stated preferences/general balance.',
      tryStep: item.tryStep,
    };
  });

  // --------------------------------------------------------------------------
  // 2. Outfit Color & Layering Module
  // --------------------------------------------------------------------------
  const userDirPref = inferDirectionFromColorNames(preferredColors);
  const colorPrefDir =
    input.colorAnalysis?.fallback.used &&
    input.colorAnalysis.fallback.source === 'preference' &&
    !colorValid
      ? inferDirectionFromColorNames(input.colorAnalysis.fallback.swatches.map((s) => s.name))
      : null;

  if (photoDirection && userDirPref && userDirPref !== photoDirection) {
    conflicts.push(
      `User preferred colors (${preferredColors.join(', ')}) lean '${userDirPref}', contrasting with tentative photo direction '${photoDirection}'. User preference is honored first.`,
    );
  }

  const hasColorPrefs = preferredColors.length > 0 || avoidedColors.length > 0 || validContext !== 'mixed';
  const outfitSource: 'photo' | 'preference' | 'general' = colorValid
    ? 'photo'
    : hasColorPrefs
      ? 'preference'
      : 'general';

  const filteredOutfits = OUTFIT_CATALOG.filter((item) => {
    if (avoidedColors.length > 0 && colorMatchesUserPreference(item.colors, avoidedColors)) {
      return false;
    }
    if (validMaintenance === 'low' && item.effort !== 'low') return false;
    return true;
  }).map((item) => {
    let score = 0;
    const matchesPreferred =
      preferredColors.length > 0 && colorMatchesUserPreference(item.colors, preferredColors);
    if (matchesPreferred) score += 6; // Hard priority to user preference over photo palette
    if (userDirPref && item.direction === userDirPref) score += 4;
    if (!userDirPref && photoDirection && item.direction === photoDirection) score += 3;
    if (!userDirPref && !photoDirection && colorPrefDir && item.direction === colorPrefDir) score += 3;
    if (validContext !== 'mixed' && (item.context === validContext || item.context === 'mixed')) {
      score += 2;
    }
    return { item, score, matchesPreferred };
  });

  filteredOutfits.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  const selectedOutfits = filteredOutfits.slice(0, 3);

  // If user specified custom color not in catalog, synthesize a preference-first option
  const outfitOptions: RecommendationOption[] = selectedOutfits.map(({ item, matchesPreferred }) => {
    const itemSource: 'photo' | 'preference' | 'general' =
      matchesPreferred || (userDirPref && item.direction === userDirPref)
        ? 'preference'
        : photoDirection && item.direction === photoDirection
          ? 'photo'
          : hasColorPrefs
            ? 'preference'
            : 'general';
    return {
      id: item.id,
      title: item.title,
      effort: item.effort,
      source: itemSource,
      context: item.context,
      colors: item.colors,
      rationale: matchesPreferred
        ? `Honors your stated color preference (${preferredColors.join(', ')}). ${item.rationale}`
        : item.rationale,
      limits:
        itemSource === 'photo'
          ? 'Uses tentative RGB draping direction only; compare physically in natural daylight.'
          : 'Preference/general color suggestion without photo palette analysis.',
      tryStep: item.tryStep,
    };
  });

  const prefPalette=buildPreferenceSwatches({preferredColors,avoidedColors});
  const prefSwatches=prefPalette.swatches.slice(0,2);
  if (prefPalette.source==='preference' && prefSwatches.length && !selectedOutfits.some((s) => s.matchesPreferred)) {
    outfitOptions.unshift({
      id: 'out-custom-user-preference',
      title: `Preference-First Base with ${prefSwatches[0].name}`,
      effort: 'low',
      source: 'preference',
      context: validContext,
      colors: prefSwatches,
      rationale: 'Uses a supported preference swatch paired with a neutral.',
      limits: 'Sourced strictly from your explicit preference; no photo undertone claim.',
      tryStep: `Pair ${prefSwatches[0].name} near the top with a neutral you like in natural daylight.`,
    });
    if (outfitOptions.length > 3) outfitOptions.pop();
  }

  // --------------------------------------------------------------------------
  // 3. Practical Grooming Habits Module (never medical/diagnostic/product-push)
  // --------------------------------------------------------------------------
  const groomingSource: 'preference' | 'general' = validGrooming ? 'preference' : 'general';
  const filteredGrooming = GROOMING_CATALOG.filter((item) => {
    if (validGrooming === 'none') return item.mode === 'none';
    if (validMaintenance === 'low' && item.effort !== 'low') return false;
    return true;
  }).map((item) => {
    let score = 0;
    if (validGrooming && item.mode === validGrooming) score += 4;
    if (validMaintenance === 'low' && item.effort === 'low') score += 2;
    return { item, score };
  });

  filteredGrooming.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  const groomingOptions: RecommendationOption[] = filteredGrooming.slice(0, 3).map(({ item }) => ({
    id: item.id,
    title: item.title,
    effort: item.effort,
    source: groomingSource,
    rationale: item.rationale,
    limits: 'General comfort habit only; non-medical everyday routine with no required purchases.',
    tryStep: item.tryStep,
  }));

  const priorityActions: RecommendResult['priorityActions'] = [];
  if (hairstyleOptions[0]) {
    priorityActions.push({
      module: 'hairstyle',
      optionId: hairstyleOptions[0].id,
      title: hairstyleOptions[0].title,
      source: hairstyleOptions[0].source,
      tryStep: hairstyleOptions[0].tryStep,
    });
  }
  if (outfitOptions[0]) {
    priorityActions.push({
      module: 'outfit',
      optionId: outfitOptions[0].id,
      title: outfitOptions[0].title,
      source: outfitOptions[0].source,
      tryStep: outfitOptions[0].tryStep,
    });
  }
  if (groomingOptions[0]) {
    priorityActions.push({
      module: 'grooming',
      optionId: groomingOptions[0].id,
      title: groomingOptions[0].title,
      source: groomingOptions[0].source,
      tryStep: groomingOptions[0].tryStep,
    });
  }

  return {
    schemaVersion: 'poc-0.1',
    exploratory: true,
    productionClaim: false,
    moduleStatus: {
      faceShape: input.faceShape?.status ?? 'not_requested',
      personalColor: input.colorAnalysis?.status ?? 'not_requested',
      hairstyle: 'available',
      outfit: outfitOptions.length ? 'available' : 'unavailable',
      grooming: 'available',
    },
    priorityActions,
    modules: {
      hairstyle: {
        status: 'available',
        source: hairstyleSource,
        options: hairstyleOptions,
        note: shapeValid
          ? `Incorporates exploratory '${activeShapeCategory}' proportion signals alongside explicit hair/coverage preferences.`
          : 'Photo shape signal unavailable or abstained; options rely on explicit preferences or general balance.',
      },
      outfit: {
        status: outfitOptions.length ? 'available' : 'unavailable',
        source: outfitOptions[0]?.source ?? outfitSource,
        options: outfitOptions,
        note: outfitOptions.length === 0 ? 'No outfit option satisfies the stated constraints.' : colorValid
          ? `Incorporates tentative '${photoDirection}' daylight draping direction; explicit user color preferences always take priority.`
          : 'No photo color signal used; suggestions come from stated preferences or general versatile neutrals.',
      },
      grooming: {
        status: 'available',
        source: groomingSource,
        options: groomingOptions,
        note:
          validGrooming === 'none'
            ? 'Zero-product mechanical comfort habits selected per preference.'
            : 'General practical comfort options without clinical claims or forced purchases.',
      },
    },
    conflicts,
    ignoredPreferences,
    guardrails: {
      noSensitiveInference: true,
      noAttractivenessRating: true,
      noHealthOrSkinDiagnosis: true,
      noForcedPurchase: true,
      photoSignalUsedForShape: shapeValid,
      photoSignalUsedForColor: colorValid,
    },
  };
}
