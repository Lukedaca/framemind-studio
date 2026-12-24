// How much blur may cost a photo its place, decided from the photographer's own
// finished shoots: the lowest blur limit that would have rejected at most the chosen
// share of the photos they delivered. Holds counts only, never photos or names.

import type { CullingMetrics, CullingOutputTarget } from '../types';
import { blurEvidence } from './cullingEngine';
import { CULLING_TARGETS } from './cullingOptics';

/** Largest share of delivered photos the blur rule may reject. */
export const LOSS_LIMITS = [0.005, 0.01, 0.02, 0.03];
export const DEFAULT_LOSS_LIMIT = 0.01;
// Below 1.1 output pixels blur no longer tells delivered photos from the rest.
const FIRST = 1.1, STEP = 0.05, STEPS = 39;
/** No measured blur reaches this: the blur rule then rejects nothing. */
const NEVER = 1000;
export const blurSteps = Array.from({ length: STEPS }, (_, i) => Math.round((FIRST + i * STEP) * 100) / 100);

type Counts = Record<CullingOutputTarget, number[]>;
export interface SafeguardEvidence {
  shoots: number;
  delivered: number;
  others: number;
  /** Photos blurred beyond each step, per delivery size. */
  deliveredAbove: Counts;
  othersAbove: Counts;
}

const zeros = (): Counts => ({ full: Array(STEPS).fill(0), print: Array(STEPS).fill(0), web: Array(STEPS).fill(0) });

export function shootEvidence(photos: { metrics: CullingMetrics; delivered: boolean }[]): SafeguardEvidence {
  const e: SafeguardEvidence = { shoots: 1, delivered: 0, others: 0, deliveredAbove: zeros(), othersAbove: zeros() };
  for (const { metrics, delivered } of photos) {
    if (delivered) e.delivered++; else e.others++;
    for (const target of CULLING_TARGETS) {
      const blur = blurEvidence(metrics, target) ?? 0, above = (delivered ? e.deliveredAbove : e.othersAbove)[target];
      blurSteps.forEach((step, i) => { if (blur > step) above[i]++; });
    }
  }
  return e;
}

export function mergeEvidence(a: SafeguardEvidence | undefined, b: SafeguardEvidence): SafeguardEvidence {
  if (!a) return b;
  const add = (x: Counts, y: Counts) => Object.fromEntries(CULLING_TARGETS.map(t => [t, x[t].map((v, i) => v + y[t][i])])) as Counts;
  return { shoots: a.shoots + b.shoots, delivered: a.delivered + b.delivered, others: a.others + b.others,
    deliveredAbove: add(a.deliveredAbove, b.deliveredAbove), othersAbove: add(a.othersAbove, b.othersAbove) };
}

export function validEvidence(e: unknown): e is SafeguardEvidence {
  const v = e as SafeguardEvidence, count = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
  return !!v && [v.shoots, v.delivered, v.others].every(count) && [v.deliveredAbove, v.othersAbove].every(c =>
    !!c && CULLING_TARGETS.every(t => Array.isArray(c[t]) && c[t].length === STEPS && c[t].every(count)));
}

/** One delivered photo must be allowed to fail, otherwise the share cannot be measured. */
export const deliveredNeeded = (lossLimit: number) => Math.ceil(1 / lossLimit);

export interface Safeguard { blurLimit: number; lost: number; delivered: number; rejected: number; photos: number; shoots: number }

/** The strictest blur limit that keeps the promise on the learned shoots; null without enough of them. */
export function safeguard(e: SafeguardEvidence | undefined, target: CullingOutputTarget, lossLimit = DEFAULT_LOSS_LIMIT): Safeguard | null {
  if (!e || e.delivered < deliveredNeeded(lossLimit)) return null;
  const i = e.deliveredAbove[target].findIndex(lost => lost <= lossLimit * e.delivered);
  const lost = i < 0 ? 0 : e.deliveredAbove[target][i];
  return { blurLimit: i < 0 ? NEVER : blurSteps[i], lost, delivered: e.delivered,
    rejected: i < 0 ? 0 : lost + e.othersAbove[target][i], photos: e.delivered + e.others, shoots: e.shoots };
}
