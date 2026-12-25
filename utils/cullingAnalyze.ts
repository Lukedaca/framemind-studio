// Měření jedné fotky bez vazby na prohlížeč. Zdroj pixelů dodá worker
// (OffscreenCanvas nad dekódovaným originálem) nebo test (pole pixelů), takže
// se v testu ověřuje přesně ten kód, který běží v aplikaci.

import type { CullingFocusRegion, CullingMetrics } from '../types';
import { PREVIEW_MAX_SIDE, nativeSampleRects, readMetrics, summarizeNativeSamples } from './cullingMetrics';
import { validateFocusRegions } from './cullingRegions';
import type { CULLING_SUBJECT_SOURCE } from './cullingAutomatic';
import { measureDepth } from './cullingDepth';
import { locateSubject, summarizeSubject } from './cullingSubject';
import { CRITERIA_VERSION, measureCriteria } from './cullingCriteria';
import { MEASUREMENT_VERSION } from './cullingProtocol';
import { opticsPlan, summarizeOptics, tileBlur, tileLuma, type MeasuredTile } from './cullingOptics';

/** Výřez originálu zmenšený na `outWidth`×`outHeight` (RGBA). Nikdy nezvětšuje. */
export interface PixelSource {
  width: number;
  height: number;
  read(x: number, y: number, width: number, height: number, outWidth: number, outHeight: number): Uint8ClampedArray;
}

/** Kde je hlavní objekt: oblasti k měření a maska OPTICS_MASK_SIZE² pro optiku. */
export interface SubjectPlan {
  source: typeof CULLING_SUBJECT_SOURCE;
  regions: CullingFocusRegion[];
  mask: Uint8Array | null;
  coverage: number;
}

export interface AnalyzeOptions {
  /** Oblasti, které vybral fotograf. Mají přednost před automatikou. */
  focusRegions?: CullingFocusRegion[];
  /** Automatické hledání objektu; null = nehledat. */
  subject?: ((source: PixelSource) => SubjectPlan | null) | null;
  onWarning?: (message: string) => void;
}

/** Rozmazání v pixelech originálu na omezené mřížce; čte se dlaždice po dlaždici. */
function measureOptics(source: PixelSource, mask: Uint8Array | null) {
  const plan = opticsPlan(source.width, source.height, mask);
  if (!plan.tiles.length) return undefined;
  const n = plan.tile, measured: MeasuredTile[] = [];
  for (const tile of plan.tiles) {
    const blur = tileBlur(level => {
      const side = n * level;
      if (side > source.width || side > source.height) return null;
      // Hrubší úroveň rozšíří okolí kolem stejného středu a zprůměruje ho na n×n.
      const x = Math.max(0, Math.min(source.width - side, Math.round(tile.x + n / 2 - side / 2)));
      const y = Math.max(0, Math.min(source.height - side, Math.round(tile.y + n / 2 - side / 2)));
      return tileLuma(source.read(x, y, side, side, n, n), n);
    }, n);
    if (blur) measured.push({ ...tile, ...blur });
  }
  return summarizeOptics(measured, source.width, source.height, n, plan.tiles.length);
}

export function analyzePixels(source: PixelSource, options: AnalyzeOptions = {}): CullingMetrics {
  const { width: W, height: H } = source;
  const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(W, H));
  const width = Math.max(1, Math.round(W * scale)), height = Math.max(1, Math.round(H * scale));
  const previewData = source.read(0, 0, W, H, width, height);
  const preview = { data: previewData, width, height };
  const metrics: CullingMetrics = { ...readMetrics(previewData, width, height), measured: MEASUREMENT_VERSION };
  if (Math.max(W, H) > PREVIEW_MAX_SIDE) {
    const samples = nativeSampleRects(W, H, preview).map(rect =>
      readMetrics(source.read(rect.x, rect.y, rect.width, rect.height, rect.width, rect.height), rect.width, rect.height, false, false));
    metrics.native = summarizeNativeSamples(samples, W, H, nativeSampleRects(W, H).length);
  }
  const regions = options.focusRegions ?? [];
  validateFocusRegions(regions);
  const measureRegion = (region: CullingFocusRegion, withSignature: boolean) => {
    const w = Math.max(1, Math.min(384, W, Math.round(region.width * W)));
    const h = Math.max(1, Math.min(384, H, Math.round(region.height * H)));
    const x = Math.max(0, Math.min(W - w, Math.round(region.x * W)));
    const y = Math.max(0, Math.min(H - h, Math.round(region.y * H)));
    const focus = readMetrics(source.read(x, y, w, h, w, h), w, h, withSignature);
    return { metrics: focus, measurement: { region: { x: x / W, y: y / H, width: w / W, height: h / H },
      technical: focus.technical!, sharpnessScore: focus.sharpnessScore, signature: focus.signature,
      sourceWidth: W, sourceHeight: H } };
  };
  metrics.focusRegions = regions.map(region => measureRegion(region, true).measurement);
  const first = metrics.focusRegions[0];
  metrics.focus = first ? { region: first.region, technical: first.technical, sharpnessScore: first.sharpnessScore } : undefined;
  let mask: Uint8Array | null = null;
  if (!regions.length && options.subject) {
    const plan = options.subject(source);
    if (plan) {
      const measured = plan.regions.map(region => measureRegion(region, false));
      mask = plan.mask;
      metrics.automatic = { model: plan.source, status: measured.length ? 'measured' : 'no-region', coverage: plan.coverage,
        samples: measured.map(m => m.measurement),
        summary: measured.length ? { ...summarizeNativeSamples(measured.map(m => m.metrics), W, H), sampleSize: 128 } : undefined };
    }
  }
  // Chybějící optika jen ubere důkaz; ostatní měření rozhodují dál.
  try { metrics.optics = measureOptics(source, mask); }
  catch (error) { options.onWarning?.(`Optical blur measurement failed: ${error instanceof Error ? error.message : String(error)}`); }
  try { metrics.criteria = { version: CRITERIA_VERSION, values: measureCriteria(source, preview) }; }
  catch (error) { options.onWarning?.(`Selection criteria failed: ${error instanceof Error ? error.message : String(error)}`); }
  try {
    const outlines: { x: number; y: number; blur: number }[] = [];
    metrics.depth = measureDepth(source, edge => outlines.push({ x: edge.x / W, y: edge.y / H, blur: edge.blur }));
    const location = regions.length ? undefined : locateSubject(source);
    if (location) metrics.subject = summarizeSubject(location, outlines);
  } catch (error) { options.onWarning?.(`Outline measurement failed: ${error instanceof Error ? error.message : String(error)}`); }
  return metrics;
}
