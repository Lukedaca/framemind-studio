// Finds repetition: frames of one moment, where one of them stays. There is no quota.
// How much goes follows from the shoot itself: a match shot in bursts loses a lot,
// a walk with a different picture every minute loses almost nothing.
//
// A frame goes only when it resembles the frame that stays instead of it, never
// through a third one, so every removal can be shown next to its counterpart.

import type { CullingIntent, CullingStrictnessLevel } from '../types';

export interface ThinItem {
  /** Capture time in ms. */
  time?: number;
  /** File name: without a capture time its number tells which frames were taken together. */
  name?: string;
  /** Combined quality, comparable within the shoot (standardized). */
  quality: number;
  needsReview?: boolean;
  /** Detail density on the subject relative to the frame. */
  separation?: number;
  /** Evidence for choosing among already matched sports frames, never for grouping. */
  sport?: { detail: number; action: number };
  /** Blur of the main subject in output pixels, when it was measured. */
  blur?: number;
  /** Small luminance picture of the frame. */
  luma?: ArrayLike<number>;
  histogram?: number[];
  intent?: CullingIntent;
  /** Decided by hand or part of a stack: never removed. */
  locked?: boolean;
}

export interface RepeatLimit {
  /** With a capture time: at most this far apart and at most this unlike. */
  seconds: number; unlike: number;
  /** Without it: unlikeness plus a growing cost of the gap between file numbers. */
  untimed: number;
  adaptive?: boolean;
}
/** Baseline unlikeness is 0 for the same picture and 1 for an uncorrelated one. */
export const REPEAT_LIMIT: Record<CullingStrictnessLevel, RepeatLimit> = {
  conservative: { seconds: 5, unlike: 0.3, untimed: 0.2 },
  balanced: { seconds: 5, unlike: 0.5, untimed: 0.3, adaptive: true },
  strict: { seconds: 10, unlike: 0.6, untimed: 0.4, adaptive: true },
};
const GAP_COST = 0.1;
/**
 * Output pixels. In 48 pairs of one moment that differ this much the delivered frame was
 * the sharper one in 67 %; a smaller difference said nothing, nor did the score.
 */
export const CLEARLY_SHARPER = 0.3;
const SIDE = 16;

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

// Compare the overlapping part after a small camera movement. Missing borders
// count against the match, so an accidental small overlap cannot win.
function shiftedSimilarity(p: Float32Array, q: Float32Array, dx: number, dy: number): number {
  let pq = 0, pp = 0, qq = 0;
  for (let y = Math.max(0, -dy); y < SIDE - Math.max(0, dy); y++) {
    for (let x = Math.max(0, -dx); x < SIDE - Math.max(0, dx); x++) {
      const a = p[y * SIDE + x], b = q[(y + dy) * SIDE + x + dx];
      pq += a * b; pp += a * a; qq += b * b;
    }
  }
  const overlap = (SIDE - Math.abs(dx)) * (SIDE - Math.abs(dy)) / p.length;
  return pp && qq ? overlap * pq / Math.sqrt(pp * qq) : 0;
}

function sameMoment(a: ThinItem, b: ThinItem, p: Float32Array, q: Float32Array,
  gap: number, timed: boolean, limit: RepeatLimit): boolean {
  if ((a.intent ?? 'standard') !== (b.intent ?? 'standard')) return false;
  const budget = timed ? limit.unlike : limit.untimed - GAP_COST * Math.log(Math.max(1, gap));
  // The field or stage can be almost unchanged while a small part tells
  // a different story. Keep both when one patch accounts for most of a
  // visible change. The units are standard deviations of each picture.
  let dot = 0, total = 0, peak = 0;
  for (let y = 0; y < SIDE; y += 2) for (let x = 0; x < SIDE; x += 2) {
    let patch = 0;
    for (let row = y; row < y + 2; row++) {
      const k = row * SIDE + x;
      dot += p[k] * q[k] + p[k + 1] * q[k + 1];
      patch += (p[k] - q[k]) ** 2 + (p[k + 1] - q[k + 1]) ** 2;
    }
    peak = Math.max(peak, patch);
    total += patch;
  }
  // A subject moving across the frame changes two places. Protect a
  // single isolated change only if it outweighs the rest at least 2:1.
  if (peak >= 4 && peak >= 2 * (total - peak)) return false;
  const similarity = dot / p.length;
  if (timed ? 1 - similarity <= budget : 1 - similarity < budget) return true;
  if (!limit.adaptive || budget <= 0) return false;

  // Only close neighbours get extra latitude. A larger quality gap within
  // this shoot helps when the tone distributions also agree. Neither can
  // replace a direct match of the two pictures.
  const proximity = timed ? 1 / (1 + gap) : 1 / Math.max(1, gap);
  const histA = a.histogram, histB = b.histogram;
  const overlap = histA?.length === 16 && histB?.length === 16
    ? histA.reduce((sum, v, i) => sum + Math.min(v, histB[i]), 0) : 0;
  // When a higher technical score comes at the expense of separation
  // from the background, do not relax the match on its strength.
  const gapInQuality = a.quality - b.quality;
  const conflict = a.separation !== undefined && b.separation !== undefined &&
    gapInQuality * (a.separation - b.separation) < 0;
  const advantage = conflict ? 0 : Math.tanh(Math.abs(gapInQuality));
  const required = (1 - budget) / (1 + proximity * overlap * advantage);
  if (similarity >= required) return true;
  if (gap > 1) return false;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if ((dx || dy) && shiftedSimilarity(p, q, dx, dy) >= required) return true;
  }
  return false;
}

/** Standard scores within the shoot; a constant or unknown value says nothing (0). */
export function standardScores(values: number[]): number[] {
  const known = values.filter(Number.isFinite), mean = known.reduce((s, v) => s + v, 0) / (known.length || 1);
  const sd = Math.sqrt(known.reduce((s, v) => s + (v - mean) ** 2, 0) / (known.length || 1));
  return values.map(v => sd > 1e-9 && Number.isFinite(v) ? Math.max(-3, Math.min(3, (v - mean) / sd)) : 0);
}

interface Line { timed: boolean; frames: { i: number; at: number }[] }

/** Frames that may repeat each other, in order: all with a time, the rest by camera file number. */
function lines(items: ThinItem[]): Line[] {
  const timed: Line = { timed: true, frames: [] }, series = new Map<string, Line & { wraps: boolean }>();
  items.forEach((item, i) => {
    if (Number.isFinite(item.time)) { timed.frames.push({ i, at: item.time! / 1000 }); return; }
    const [, prefix, number] = /^(.*?)(\d+)\D*$/.exec(item.name?.replace(/\.[^.]*$/, '') ?? '') ?? [];
    if (!number) return;
    const line = series.get(prefix) ?? { timed: false, frames: [], wraps: true };
    line.frames.push({ i, at: Number(number) }); line.wraps &&= number.length === 4;
    series.set(prefix, line);
  });
  for (const line of series.values()) {
    // Camera counters go from 9999 back to 0001.
    const numbers = line.frames.map(f => f.at);
    if (line.wraps && Math.max(...numbers) - Math.min(...numbers) > 5000)
      for (const frame of line.frames) if (frame.at < 5000) frame.at += 9999;
  }
  return [timed, ...series.values()].map(line => ({ ...line, frames: line.frames.sort((a, b) => a.at - b.at || a.i - b.i) }));
}

// Compare only direct alternatives. A strong value on one scale cannot
// drown out agreement on the others. Ties leave the existing order intact.
function winsComparison(a: ThinItem, b: ThinItem): boolean {
  if (!a.sport || !b.sport) return false;
  const separation = a.separation === undefined || b.separation === undefined
    ? 0 : Math.sign(a.separation - b.separation);
  return Math.sign(a.quality - b.quality) + separation +
    Math.sign(a.sport.detail - b.sport.detail) + Math.sign(a.sport.action - b.sport.action) > 0;
}

/** The frames that only repeat a moment: removed index -> index of the frame that stays. */
export function repeats(items: ThinItem[], limit: RepeatLimit): Map<number, number> {
  const removed = new Map<number, number>(), pictures = items.map(item => normalize(item.luma));
  for (const { timed, frames } of lines(items)) {
    const line = frames.filter(f => pictures[f.i]), like: number[][] = line.map(() => []);
    const reach = timed ? limit.seconds : Math.exp(limit.untimed / GAP_COST);
    for (let a = 0; a < line.length; a++) for (let b = a + 1; b < line.length && line[b].at - line[a].at <= reach; b++) {
      const i = line[a].i, j = line[b].i;
      if (sameMoment(items[i], items[j], pictures[i]!, pictures[j]!, line[b].at - line[a].at, timed, limit)) {
        like[a].push(b); like[b].push(a);
      }
    }
    const item = (k: number) => items[line[k].i], open = line.map(() => true);
    const wins = like.map((others, k) => item(k).sport
      ? others.reduce((n, j) => n + Number(winsComparison(item(k), item(j))), 0) : 0);
    const order = line.map((_, k) => k).sort((a, b) =>
      Number(!!item(b).locked) - Number(!!item(a).locked) ||
      wins[b] - wins[a] ||
      item(b).quality - item(a).quality ||
      Number(!!item(a).needsReview) - Number(!!item(b).needsReview) ||
      (item(b).separation ?? 1) - (item(a).separation ?? 1) || a - b);
    for (const first of order) while (open[first]) {
      let stays = first;
      // The blur falls with every step, so this ends.
      if (!item(first).locked) for (;;) {
        const sharper = like[stays].filter(k => open[k] && item(k).blur! <= item(stays).blur! - CLEARLY_SHARPER);
        if (!sharper.length) break;
        stays = sharper.reduce((best, k) => item(k).blur! < item(best).blur! ? k : best);
      }
      open[stays] = false;
      for (const k of like[stays]) if (open[k] && !item(k).locked) { open[k] = false; removed.set(line[k].i, line[stays].i); }
    }
  }
  return removed;
}
