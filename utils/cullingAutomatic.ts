import type { CullingFocusRegion, CullingMetrics } from '../types';
import { validFocusEvidence } from './cullingRegions';

/** Hlavní objekt se hledá jen z pixelů snímku, stejně pro každý fotoaparát i telefon. */
export const CULLING_SUBJECT_SOURCE = 'pixels' as const;
export const MAX_AUTOMATIC_SAMPLES = 12;

export function validAutomaticEvidence(metrics: CullingMetrics): boolean {
  const auto = metrics.automatic;
  if (!auto) return true;
  if (auto.model !== CULLING_SUBJECT_SOURCE || !['measured', 'no-region', 'unavailable'].includes(auto.status) ||
      !Number.isFinite(auto.coverage) || auto.coverage < 0 || auto.coverage > 1 || auto.samples.length > MAX_AUTOMATIC_SAMPLES) return false;
  if (auto.status !== 'measured') return !auto.samples.length && !auto.summary;
  return auto.samples.length > 0 && !!auto.summary && auto.summary.sampleCount === auto.samples.length &&
    Object.values(auto.summary).every(v => Number.isFinite(v) && v >= 0) && auto.samples.every(sample =>
      sample.sourceWidth === auto.summary!.sourceWidth && sample.sourceHeight === auto.summary!.sourceHeight &&
      validFocusEvidence({ focusRegions: [sample] } as CullingMetrics));
}
