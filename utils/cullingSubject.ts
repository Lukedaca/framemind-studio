// Is the main subject itself sharp? Own algorithm, no model.
//
// 1. Find it by colour, never by sharpness: a player differs from the colours of
//    their own row (pitch, boards and stands run in horizontal bands) and from their
//    surroundings, blurred or not. Looking for detail would find a sharp fence.
// 2. Read the width of the outlines that belong to it (measured by cullingDepth in
//    source pixels). An outline has the blur of whatever stands in front, so a sharp
//    stand right behind a blurred player does not make the player sharp.

import type { CullingSubject } from '../types';
import type { PixelSource } from './cullingAnalyze';

export const SUBJECT_VERSION = 1 as const;
/** Long and short side of the subject map, and how many preview pixels make one cell. */
const LONG = 192, SHORT = 128, CELL = 4;
/** Map value from which an outline belongs to the subject, and up to which it is surroundings. */
const SUBJECT_MIN = 0.3, AROUND_MAX = 0.15;

function boxBlur(v: Float64Array, w: number, h: number, radius: number): Float64Array {
  const tmp = new Float64Array(v.length), out = new Float64Array(v.length), size = 2 * radius + 1;
  const clamp = (i: number, n: number) => i < 0 ? 0 : i >= n ? n - 1 : i;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += v[y * w + clamp(x, w)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / size;
      sum += v[y * w + clamp(x + radius + 1, w)] - v[y * w + clamp(x - radius, w)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += tmp[clamp(y, h) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / size;
      sum += tmp[clamp(y + radius + 1, h) * w + x] - tmp[clamp(y - radius, h) * w + x];
    }
  }
  return out;
}

const linear = (v: number) => { const x = v / 255; return x > 0.04045 ? ((x + 0.055) / 1.055) ** 2.4 : x / 12.92; };
const cube = (v: number) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
const CHANNEL_WEIGHT = [0.6, 1.3, 1.3]; // light changes within one subject more than its colour does

/** Where the subject probably is: 0–1 per cell. */
function subjectMap(lab: Float64Array[], w: number, h: number): Float64Array {
  const own = new Float64Array(w * h), around = new Float64Array(w * h), line = new Float64Array(w);
  for (let c = 0; c < 3; c++) {
    const smooth = boxBlur(lab[c], w, h, 1), wide = boxBlur(lab[c], w, h, 14), weight = CHANNEL_WEIGHT[c] ** 2;
    const rows = new Float64Array(h);
    for (let y = 0; y < h; y++) {
      line.set(smooth.subarray(y * w, y * w + w));
      line.sort();
      rows[y] = (line[w / 2 - 1] + line[w / 2]) / 2;
    }
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let k = -3; k <= 3; k++) row += rows[Math.max(0, Math.min(h - 1, y + k))] / 7;
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        own[p] += weight * (smooth[p] - row) ** 2;
        around[p] += weight * (smooth[p] - wide[p]) ** 2;
      }
    }
  }
  for (let p = 0; p < own.length; p++) own[p] = Math.sqrt(Math.sqrt(own[p]) * Math.sqrt(around[p]));
  const map = boxBlur(own, w, h, 2);
  let peak = 1e-6;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x / w - 0.5) / 0.42, dy = (y / h - 0.55) / 0.38, p = y * w + x;
    map[p] *= Math.exp(-(dx * dx + dy * dy) / 1.4);
    if (map[p] > peak) peak = map[p];
  }
  for (let p = 0; p < map.length; p++) map[p] /= peak;
  return map;
}

export interface SubjectLocation { width: number; height: number; map: Float64Array }

/** Undefined for frames too small to judge. */
export function locateSubject(source: PixelSource): SubjectLocation | undefined {
  const wide = source.width >= source.height, w = wide ? LONG : SHORT, h = wide ? SHORT : LONG;
  const pw = w * CELL, ph = h * CELL;
  if (source.width < pw || source.height < ph) return undefined;
  const rgba = source.read(0, 0, source.width, source.height, pw, ph);
  const lab = [0, 1, 2].map(() => new Float64Array(w * h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const p = ((y * CELL + j) * pw + x * CELL + i) * 4;
      r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2];
    }
    const n = CELL * CELL, R = linear(r / n), G = linear(g / n), B = linear(b / n);
    const X = cube((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), Y = cube(0.2126 * R + 0.7152 * G + 0.0722 * B);
    const Z = cube((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089), c = y * w + x;
    lab[0][c] = 116 * Y - 16; lab[1][c] = 500 * (X - Y); lab[2][c] = 200 * (Y - Z);
  }
  return { width: w, height: h, map: subjectMap(lab, w, h) };
}

/** Map value at a place given as fractions of the frame. */
export function subjectAt(location: SubjectLocation, x: number, y: number): number {
  const cx = Math.max(0, Math.min(location.width - 1, Math.floor(x * location.width)));
  const cy = Math.max(0, Math.min(location.height - 1, Math.floor(y * location.height)));
  return location.map[cy * location.width + cx];
}

/** The sharpest quarter speaks: outlines across the movement or out of the focal plane are always softer. */
function quarter(values: number[]): number | undefined {
  values.sort((a, b) => a - b);
  return values.length ? Math.round(values[Math.floor(values.length / 4)] * 100) / 100 : undefined;
}

/** Splits outlines into subject and surroundings. Blur in source pixels, x and y as fractions of the frame. */
export function summarizeSubject(location: SubjectLocation, outlines: { x: number; y: number; blur: number }[]): CullingSubject {
  const own: number[] = [], around: number[] = [];
  for (const { x, y, blur } of outlines) {
    const value = subjectAt(location, x, y);
    if (value >= SUBJECT_MIN) own.push(blur); else if (value < AROUND_MAX) around.push(blur);
  }
  return { version: SUBJECT_VERSION, edges: own.length, blur: quarter(own), aroundEdges: around.length, aroundBlur: quarter(around) };
}
