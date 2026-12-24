// Finds repetition: frames of one moment, where a better one stays. There is no quota.
// How much goes follows from the shoot itself: a match shot in bursts loses a lot,
// a walk with a different picture every minute loses almost nothing.

import type { CullingStrictnessLevel } from '../types';

export interface ThinItem {
  /** Capture time in ms. Without it nothing proves the same moment, so the frame stays. */
  time?: number;
  /** Combined quality, comparable within the shoot (standardized). */
  quality: number;
  /** Small luminance picture of the frame. */
  luma?: ArrayLike<number>;
  /** Decided by hand or part of a stack: never removed. */
  locked?: boolean;
}

/**
 * Distance (time and unlikeness together) up to which two frames show the same moment.
 * Measured on 26 shoots: neighbours within half a second differ by 0.19 (median), frames
 * 40 apart by 0.78; at 1.2 a delivered photo or a frame within 5 s of it stays in 97 %.
 */
export const REPEAT_LIMIT: Record<CullingStrictnessLevel, number> = { conservative: 0.8, balanced: 1.2, strict: 1.6 };
const SIDE = 16;
/** Seconds: action changes fast, an unchanged picture (portrait, still life) repeats for longer. */
const FAST = 3, STILL = 20, UNCHANGED = 0.2;

/** Mean and deviation removed, so a change of exposure is not a change of the picture. */
function normalize(luma: ArrayLike<number> | undefined): Float32Array | null {
  const side = luma ? Math.sqrt(luma.length) : 0, step = side / SIDE;
  if (!luma || !Number.isInteger(step) || step < 1) return null;
  const out = new Float32Array(SIDE * SIDE);
  for (let i = 0; i < luma.length; i++) out[Math.floor(Math.floor(i / side) / step) * SIDE + Math.floor((i % side) / step)] += luma[i];
  const mean = out.reduce((s, v) => s + v, 0) / out.length;
  const sd = Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0) / out.length) + 1e-6;
  return out.map(v => (v - mean) / sd);
}

/** Standard scores within the shoot; a constant or unknown value says nothing (0). */
export function standardScores(values: number[]): number[] {
  const known = values.filter(Number.isFinite), mean = known.reduce((s, v) => s + v, 0) / (known.length || 1);
  const sd = Math.sqrt(known.reduce((s, v) => s + (v - mean) ** 2, 0) / (known.length || 1));
  return values.map(v => sd > 1e-9 && Number.isFinite(v) ? Math.max(-3, Math.min(3, (v - mean) / sd)) : 0);
}

/** Indices of the frames that only repeat a moment another, better frame keeps. */
export function repeats(items: ThinItem[], limit: number): Set<number> {
  const removed = new Set<number>(), pictures = items.map(item => normalize(item.luma));
  const order = items.map((_, i) => i).filter(i => Number.isFinite(items[i].time) && pictures[i])
    .sort((a, b) => items[a].time! - items[b].time! || a - b), n = order.length;
  const distance = (a: number, b: number) => {
    if (items[a].locked && items[b].locked) return Infinity;
    const p = pictures[a]!, q = pictures[b]!;
    let dot = 0;
    for (let i = 0; i < p.length; i++) dot += p[i] * q[i];
    const unlike = 1 - dot / p.length, still = Math.max(0, 1 - unlike / UNCHANGED);
    return Math.log1p((items[b].time! - items[a].time!) / 1000 / (FAST + (STILL - FAST) * still)) + unlike;
  };
  const next = new Int32Array(n).map((_, k) => k + 1), previous = new Int32Array(n).map((_, k) => k - 1);
  // cost[k]: distance of the k-th frame in time from the next one that stays.
  const cost = new Float64Array(n).fill(Infinity);
  for (let k = 0; k < n - 1; k++) cost[k] = distance(order[k], order[k + 1]);
  // lean-ctx: linear scan per removal, 5,000 photos take a fraction of a second; use a heap when shoots grow tenfold
  for (;;) {
    let k = 0;
    for (let i = 1; i < n; i++) if (cost[i] < cost[k]) k = i;
    if (!(cost[k] < limit)) break;
    const m = next[k], a = order[k], b = order[m];
    const out = items[a].locked ? m : items[b].locked ? k : items[a].quality < items[b].quality ? k : m;
    removed.add(order[out]); cost[out] = Infinity;
    const left = previous[out], right = next[out];
    if (left >= 0) { next[left] = right; cost[left] = right < n ? distance(order[left], order[right]) : Infinity; }
    if (right < n) previous[right] = left;
  }
  return removed;
}
