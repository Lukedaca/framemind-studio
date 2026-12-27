import type { SceneLight } from './utils/composite';

import type { InpaintContext } from './utils/inpaintMath';

export type Language = 'cs' | 'en';

export interface RawRecipe { ev:number; cameraWB:boolean; recover:boolean }
type RetouchPoint = { x:number; y:number };
/** Recorded stroke: enough to compute the patch again on another development of the same photo. */
/** Objekt vyříznutý z fotky a co o něm víme, aby šel zasadit jinam. */
export interface ObjectSprite {
  image: Blob;
  /** Stín objektu na zemi (krytí černé), pokud ve zdrojové fotce nějaký byl. */
  shadow?: Blob;
  width: number;
  height: number;
  sourceId: string;
  /** Šířka výřezu a jeho střed v pixelech zdrojové fotky. */
  sourceWidth: number;
  /** Rozměry celé zdrojové fotky. */
  photoWidth: number;
  photoHeight: number;
  /** Kde ve výřezu objekt leží (zbytek je místo pro stín). */
  box: { x: number; y: number; width: number; height: number };
  originX: number;
  originY: number;
  scene: SceneLight | null;
  surround: SceneLight | null;
  /** Neostrost obrysů objektu v pixelech výřezu. */
  blur: number | null;
}
export interface ObjectPlacement {
  /** Střed v pixelech cílové fotky. */
  x: number;
  y: number;
  scale: number;
  /** Radiány. */
  rotation: number;
  flip: boolean;
  /** 0–1: jak moc se objekt přizpůsobí světlu, ostrosti a zrnu místa. */
  match: number;
  /** −100…100 */
  brightness: number;
  /** 0–1,5: síla přeneseného stínu. */
  shadow: number;
}
export type RetouchOp = { mask:Blob; width:number; height:number; strength:number } & (
  | { tool:'fill'; hardness:number; context:InpaintContext; harmonize:boolean }
  | { tool:'sample'; stroke:{ source:RetouchPoint; target:RetouchPoint }; heal:boolean; perspective:number }
  | { tool:'insert'; sprite:ObjectSprite; place:ObjectPlacement }
);
/** Layers saved before 0.2.4 have pixels only (no op). */
export interface RetouchLayer { patch:Blob; x:number; y:number; opacity:number; op?:RetouchOp }

export interface UploadedFile {
  id: string;
  file: File;
  previewUrl: string;
  originalPreviewUrl: string;
  analysis?: AnalysisResult;
  isAnalyzing?: boolean;
  socialContent?: SocialMediaContent;
  generatedVideo?: GeneratedVideo;
  assessment?: QualityAssessment;
  culling?: CullingResult;
  originalFile?: File; // immutable imported original, also persisted locally
  baseFile?: File; // renderable import before retouch (JPEG preview for RAW)
  edits?: ManualEdits;
  retouchStack?: { base:File; layers:RetouchLayer[] };
  rawRecipe?: RawRecipe;
  cullingSource?: 'image' | 'embedded-jpeg-preview';
  category?: string;
}

export interface QualityAssessment {
    score: number; // 0-100
    isBestPick: boolean;
    flags: string[]; // ['Blurry', 'Closed Eyes', 'Bad Exposure', 'Great Composition']
}

// --- Local technical culling (FrameMind Solutions for Photo 1.0) ---

export type CullingDecision = 'keep' | 'review' | 'reject';

export type CullingVerdictSource = 'technical' | 'manual' | 'legacy';

export interface CullingExif {
  captureTimeMs?: number;
  exposureTime?: number; // seconds
  iso?: number;
  aperture?: number;
  focalLength?: number; // mm
}

export interface CullingSignature {
  averageHash: string; // 256 bits
  differenceHash: string; // 256 bits
  luma: number[]; // 32 x 32 area averages, 0-1
  color: number[]; // 16 x 16 RGB area averages, 0-1
  histogram: number[]; // 16 luminance bins, unit sum
  detail: number; // luminance standard deviation / 255
}

export interface CullingTechnicalMetrics {
  scaleConsistency?: number; // noise-corrected edge persistence across two spatial scales
  fineEdgeEnergy?: number;
  coarseEdgeEnergy?: number;
  width: number;
  height: number;
  medianLuma: number;
  p1: number;
  p5: number;
  p95: number;
  p99: number;
  /** Share of pixels at luma ≥ 48: a small lit object (the Moon, a stage light) in an otherwise black frame. */
  lightShare?: number;
  /** Share of pixels at luma ≤ 207: a small dark object (a bird) in an otherwise blown-out frame. */
  darkShare?: number;
  standardDeviation: number;
  entropy: number; // bits
  dynamicRange: number; // p95 - p5, luminance units
  redClip: number;
  greenClip: number;
  blueClip: number;
  redShadowClip: number;
  greenShadowClip: number;
  blueShadowClip: number;
  laplacianVariance: number; // denoised, noise-floor corrected
  tenengrad: number; // denoised Sobel mean squared magnitude
  edgeDensity: number;
  detailConfidence: number; // evidence of measurable structure, not probability
  noiseEstimate: number; // approximate luminance sigma, 0-255 scale
  noiseConfidence: number; // coverage of usable low-texture samples
  gradientAnisotropy: number;
  motionBlurEstimate: number; // weak directional cue, never a sole reject rule
  motionConfidence: number;
}

export interface CullingNativeMetrics {
  sourceWidth: number;
  sourceHeight: number;
  sampleSize: number;
  sampleCount: number;
  informativeSamples: number;
  maxSharpnessScore: number;
  maxLaplacianVariance: number;
  maxEdgeAcutance: number; // Laplacian/Sobel energy at 1:1, texture-normalized
  maxNoiseEstimate: number;
  // Fixed-grid evidence determines scores/references; extra detail can only veto rejection.
  fixedSampleCount?: number;
  fixedInformativeSamples?: number;
  fixedMaxSharpnessScore?: number;
  fixedMaxLaplacianVariance?: number;
}

export type CullingScorePart = 'sharpness' | 'exposure' | 'clipping' | 'noise' | 'contrast' | 'motion';
export type CullingScoreBreakdown = Record<CullingScorePart, { score: number; weight: number; contribution: number }>;

export type CullingGenre =
  | 'sport'
  | 'portrait'
  | 'wedding'
  | 'product'
  | 'landscape'
  | 'street'
  | 'wildlife'
  | 'event'
  | 'other';

/** Delivery size the blur is judged against: source pixels, an A4 print or a web gallery. */
export type CullingOutputTarget = 'full' | 'print' | 'web';

/** Resolved culling strictness level. */
export type CullingStrictnessLevel = 'conservative' | 'balanced' | 'strict';
/** User-facing strictness mode: automatic (batch-adaptive) or manual override. */
export type CullingStrictnessMode = 'auto' | CullingStrictnessLevel;

export interface CullingStrictnessRecommendation {
  level: CullingStrictnessLevel;
  reason: string;
  stats: {
    measured: number;
    opticalCoverage: number;
    sharpShare: number;
    seriesShare: number;
    medianNoise: number;
    baselineBlur?: number;
  };
}

/** Blur radius in source pixels, measured at edges on a bounded tile lattice. */
export interface CullingOptics {
  version: 1;
  sourceWidth: number;
  sourceHeight: number;
  tile: number; // tile side in source pixels
  planned: number; // tiles sampled; those without measurable edges are absent from the map
  map: number[]; // per measured tile: centre x, centre y (0-1), blur (px), share inside the salient mask
  subjectTiles: number;
  backgroundTiles: number;
  subjectBlur?: number; // three sharpest tiles inside the salient mask
  backgroundBlur?: number; // three sharpest tiles clearly outside it
  frameBlur?: number; // three sharpest tiles anywhere
  noise: number; // median luminance noise of measured tiles
  // Blur per gradient orientation (0°, 45°, 90°, 135°). Recorded evidence; not used for verdicts yet.
  subjectDirection?: number[];
  backgroundDirection?: number[];
  focus?: { x: number; y: number; subject: number }; // centre of the sharpest tile
}

/** Obrysy předmětů: neostrost hrany = neostrost toho, co je vepředu (utils/cullingDepth). */
export interface CullingDepth {
  version: 1;
  /** Změřené obrysy (jednoduchý skok jasu). */
  edges: number;
  /** Měkká hrana s ostrou strukturou vedle: ostré je za ní. */
  softFront: number;
  /** Ostrá hrana s měkkou strukturou vedle: ostrý předmět vepředu. */
  sharpFront: number;
  sharpEdges: number;
  softEdges: number;
}

/** Ostrost hlavního objektu nalezeného podle barvy (utils/cullingSubject). Rozmazání obrysů v px originálu. */
export interface CullingSubject {
  version: 1;
  /** Změřené obrysy hlavního objektu. */
  edges: number;
  /** Rozmazání, které nepřekročí nejostřejší čtvrtina obrysů. */
  blur?: number;
  /** Totéž pro okolí objektu. */
  aroundEdges: number;
  aroundBlur?: number;
}

/** Kritéria výběru (utils/cullingCriteria); jejich váhu určuje osobní profil fotografa. */
export interface CullingCriteriaValues {
  version: 1;
  values: Record<string, number>;
}

export interface CullingMetrics {
  /** MEASUREMENT_VERSION these numbers were measured with; missing in projects saved before it existed. */
  measured?: number;
  optics?: CullingOptics;
  depth?: CullingDepth;
  subject?: CullingSubject;
  criteria?: CullingCriteriaValues;
  automatic?: {
    /** 'pixels' = hlavní objekt nalezený z pixelů; 'u2netp-…' jen ve starých uložených projektech. */
    model: 'pixels' | 'u2netp-309c8469';
    status: 'measured' | 'no-region' | 'unavailable';
    coverage: number;
    samples: CullingFocusMeasurement[];
    summary?: CullingNativeMetrics;
  };
  focus?: { region: CullingFocusRegion; technical: CullingTechnicalMetrics; sharpnessScore: number };
  focusRegions?: CullingFocusMeasurement[];
  hash: string;
  meanLuma: number;
  sharpnessScore: number; // 0-1
  exposureScore: number; // 0-1
  highlightClipping: number; // 0-1, podíl přepálených pixelů
  shadowClipping: number; // 0-1
  contrastScore: number; // 0-1
  noiseScore: number; // 0-1, 1 = čistý
  compositionScore: number; // legacy/taste storage only, local culling sets 0
  // Legacy measurement, retained for existing stored projects; local 1.0 sets 0.
  nativeSharpness: number;
  subjectFound?: boolean; // legacy storage only
  // New diagnostics are optional only so pre-1.0 stored projects remain readable.
  // The 1.0 engine requires these before producing automatic technical verdicts.
  technical?: CullingTechnicalMetrics;
  signature?: CullingSignature;
  native?: CullingNativeMetrics; // bounded 1:1 samples; no subject detection
}

export interface CullingFocusRegion { x: number; y: number; width: number; height: number }
export interface CullingFocusMeasurement {
  region: CullingFocusRegion;
  technical: CullingTechnicalMetrics;
  sharpnessScore: number;
  sourceWidth: number;
  sourceHeight: number;
  signature?: CullingSignature;
}
export type CullingIntent = 'standard' | 'detail' | 'motion' | 'creative' | 'stack';

export interface CullingResult {
  focusRegion?: CullingFocusRegion;
  focusRegions?: CullingFocusRegion[];
  intent?: CullingIntent;
  target?: CullingOutputTarget;
  strictness?: CullingStrictnessLevel;
  /** Blur limit learned from the photographer's own shoots; overrides the strictness level. */
  blurLimit?: number;
  opticalSeriesBlur?: number;
  referenceOpticalBlur?: number;
  opticalSeriesRatio?: number;
  focusComparisonVerified?: boolean;
  relativeFocusSharpness?: number;
  referenceFocusSharpness?: number;
  rejectionKind?: 'technical' | 'redundant' | 'series';
  /** Repeats a moment another frame stands for. */
  seriesExtra?: boolean;
  /** The photo that stays instead of this one. */
  repeatOf?: string;
  /** Ve výběru podle osobního profilu fotografa: skóre a kritéria, která rozhodla. Nikdy nemění verdikt. */
  eyePick?: { score: number; why: string[] };
  duplicateVerified?: boolean;
  metrics: CullingMetrics;
  finalScore: number; // 0-100 (žánrově vážený)
  decision: CullingDecision;
  manualDecision?: CullingDecision;
  reasons: string[]; // translation keys derived from measured evidence
  risks: string[];
  aspectRatio: number;
  duplicateGroupId?: string;
  isBestInGroup?: boolean;
  groupRank?: number;
  genre?: CullingGenre;
  engineVersion?: string;
  analysisStatus?: 'done' | 'error';
  source?: 'image' | 'embedded-jpeg-preview';
  exif?: CullingExif;
  scoreBreakdown?: CullingScoreBreakdown;
  groupKind?: 'near-duplicate' | 'burst';
  similarityToBest?: number;
  relativeSharpness?: number;
  scoreGap?: number; // fractional difference from the best technical score
  referenceDetailConfidence?: number; // detail evidence of the technical series representative
  relativeNativeSharpness?: number; // same-resolution original samples only; not mixed with preview detail
  referenceNativeSharpness?: number; // absolute detail score of the original-resolution reference
}

export interface SocialMediaContent {
    captions: {
        tone: string;
        text: string;
    }[];
    hashtags: string[];
}

export interface GeneratedVideo {
    url: string;
    expiry: number;
}

export interface ProactiveSuggestion {
  text: string;
  action: 'remove-object' | 'auto-crop';
}

export interface AnalysisResult {
  description: string;
  suggestions: string[];
  technicalInfo: {
    ISO: string;
    Aperture: string;
    ShutterSpeed: string;
  };
  proactiveSuggestions?: ProactiveSuggestion[];
}

export interface WatermarkSettings {
    enabled: boolean;
    text: string;
    opacity: number; // 0-100
    size: number; // 10-100 (percentage of width mostly)
    position: 'center' | 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'tiled';
    color: string;
}

export interface ManualEdits {
  masks?: import('./utils/localMasks').LocalMask[];
  darkroom?: import('./utils/darkroom').Darkroom;
  brightness: number;
  contrast: number;
  saturation: number;
  vibrance: number;
  shadows: number;
  highlights: number;
  clarity: number;
  sharpness: number;
  noiseReduction: number;
  cropRect?: CropCoordinates;
  aspectRatio?: number;
  watermark?: WatermarkSettings;
}

export interface CropCoordinates {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type AutoCropComposition = 'centered' | 'rule-of-thirds' | 'golden-ratio';

export interface AutoCropSuggestion {
  aspectRatio: '1:1' | '4:3' | '3:2' | '16:9';
  rect: CropCoordinates;
  confidence: number;
}

export interface AutoCropResult {
  mainSubject: CropCoordinates;
  facesBoundingBox?: CropCoordinates | null;
  suggestedCrops: AutoCropSuggestion[];
  safeZone: CropCoordinates;
  composition: AutoCropComposition;
}

export type EnhancementMode =
  | 'auto'
  | 'portrait'
  | 'landscape'
  | 'product'
  | 'food'
  | 'real-estate'
  | 'social-media'
  | 'print'
  | 'cinematic'
  | 'your-style';

export interface GeneratedPreset {
  id: string;
  name: string;
  edits: Omit<ManualEdits, 'cropRect'>;
}

export interface AIAutopilotAnalysis {
  exposure: { value: number; suggestion: string };
  colors: { temperature: number; saturation: number; suggestion: string };
  composition: { score: number; suggestion: string };
  sharpness: { value: number; suggestion: string };
}

export interface AIAutopilotResult {
  enhancedImageBase64: string;
  enhancedFile?: File;
  appliedEdits: ManualEdits;
  analysis: AIAutopilotAnalysis;
  stylePresets: GeneratedPreset[];
  nextSuggestions: string[];
}

export type EditorAction = {
  action: string;
  timestamp: number;
} | null;

export type View =
  | 'dashboard'
  | 'upload'
  | 'culling'
  | 'editor'
  | 'projects'
  | 'project-detail'
  | 'clients'
  | 'client-detail'
  | 'gallery-preview';

export type JobTemplate = 'portrait' | 'event' | 'product' | 'social' | 'none';

export type WorkflowStep = 'import' | 'culling' | 'edit' | 'retouch' | 'export';

export type ProjectStatus = 'draft' | 'editing' | 'review' | 'delivered';

export interface Client {
  id: string;
  name: string;
  email: string;
  phone?: string;
  notes?: string;
  createdAt: string;
}

export interface GallerySettings {
  published: boolean;
  link?: string;
  selectedFileIds: string[];
  allowDownload: boolean;
  expiresAt?: string;
}

export interface ActivityEvent {
  id: string;
  type: 'created' | 'uploaded' | 'edited' | 'published' | 'viewed' | 'downloaded';
  timestamp: string;
  description: string;
}

export interface Project {
  id: string;
  name: string;
  clientId: string;
  type: JobTemplate;
  status: ProjectStatus;
  date: string;
  notes?: string;
  files: UploadedFile[];
  gallery: GallerySettings;
  activity: ActivityEvent[];
  createdAt: string;
  updatedAt: string;
  editorHistory?: History;
  editorActiveFileId?: string | null;
  unavailableFileCount?: number;
}

export interface HistoryEntry {
  state: UploadedFile[];
  actionName: string;
}

export interface History {
  past: HistoryEntry[];
  present: HistoryEntry;
  future: HistoryEntry[];
}

export interface EditorWorkspace {
  projectId: string | null;
  activeFileId: string | null;
  history: History;
}

export interface Preset {
  id: string;
  name: string;
  edits: Omit<ManualEdits, 'cropRect'>;
}

export type AIGalleryType = 'generate' | 'autopilot' | 'youtube-thumbnail';

export type YouTubeThumbnailTemplate =
  | 'shock-face'
  | 'authority-clean'
  | 'split-drama'
  | 'cinematic-poster';

export interface AIGalleryAsset {
  id: string;
  createdAt: string;
  type: AIGalleryType;
  prompt?: string;
  sourceFileId?: string;
  projectId?: string | null;
  fileName: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  tags?: string[];
  blob: Blob;
}

export interface AutopilotTendencies {
  brightness: number;
  contrast: number;
  saturation: number;
  vibrance: number;
  shadows: number;
  highlights: number;
  clarity: number;
  sharpness: number;
  noiseReduction: number;
}

export type Feedback = 'good' | 'bad';

export interface UserProfile {
  autopilotTendencies: AutopilotTendencies;
  feedbackHistory: Record<string, Feedback>;
  presets: Preset[];
  credits: number;
  hasSeenOnboarding: boolean;
  isAdmin: boolean;
}
