// Finds repetition: frames of one moment, where one of them stays. There is no quota.
// How much goes follows from the shoot itself: a match shot in bursts loses a lot,
// a walk with a different picture every minute loses almost nothing.
//
// A frame goes only when it resembles the frame that stays instead of it, never
// through a third one, so every removal can be shown next to its counterpart.

import type { CullingStrictnessLevel } from '../types';

export interface ThinItem {
  /** Capture time in ms. */
  time?: number;
  /** File name: without a capture time its number tells which frames were taken together. */
  name?: string;
  /** Combined quality, comparable within the shoot (standardized). */
  quality: number;
  /** Blur of the main subject in output pixels, when it was measured. */
  blur?: number;
  /** Small luminance picture of the frame. */
  luma?: ArrayLike<number>;
  /** Decided by hand or part of a stack: never removed. */
  locked?: boolean;
}

export interface RepeatLimit {
  /** With a capture time: at most this far apart and at most this unlike. */
  seconds: number; unlike: number;
  /** Without it: unlikeness plus a growing cost of the gap between file numbers. */
  untimed: number;
}
/**
 * Unlikeness is 0 for the same picture and 1 for an unrelated one. Measured on 26 shoots
 * (5,251 photos without defects, 757 delivered). Balanced removes 35 % in sport and 29 % elsewhere,
 * a delivered photo itself stays in 68 and 77 %, always with a frame like it within 5 s.
 * With the times hidden the untimed rule removes 24 and 34 % and keeps a frame within
 * 5 s of a delivered photo in 98 and 84 %.
 */
export const REPEAT_LIMIT: Record<CullingStrictnessLevel, RepeatLimit> = {
  conservative: { seconds: 5, unlike: 0.3, untimed: 0.2 },
  balanced: { seconds: 5, unlike: 0.5, untimed: 0.3 },
  strict: { seconds: 10, unlike: 0.6, untimed: 0.4 },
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

/** The frames that only repeat a moment: removed index -> index of the frame that stays. */
export function repeats(items: ThinItem[], limit: RepeatLimit): Map<number, number> {
  const removed = new Map<number, number>(), pictures = items.map(item => normalize(item.luma));
  for (const { timed, frames } of lines(items)) {
    const line = frames.filter(f => pictures[f.i]), like: number[][] = line.map(() => []);
    const reach = timed ? limit.seconds : Math.exp(limit.untimed / GAP_COST);
    for (let a = 0; a < line.length; a++) for (let b = a + 1; b < line.length && line[b].at - line[a].at <= reach; b++) {
      const p = pictures[line[a].i]!, q = pictures[line[b].i]!;
      let dot = 0;
      for (let k = 0; k < p.length; k++) dot += p[k] * q[k];
      const unlike = 1 - dot / p.length;
      if (timed ? unlike <= limit.unlike : unlike + GAP_COST * Math.log(Math.max(1, line[b].at - line[a].at)) < limit.untimed) { like[a].push(b); like[b].push(a); }
    }
    const item = (k: number) => items[line[k].i], open = line.map(() => true);
    const order = line.map((_, k) => k).sort((a, b) => Number(!!item(b).locked) - Number(!!item(a).locked) || item(b).quality - item(a).quality || a - b);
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
