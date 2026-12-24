// Co je vepředu, a je to ostré? Bez modelu a bez dat z fotoaparátu.
//
// Fyzika obrysu: kde jeden předmět zakrývá druhý, má jejich společná hrana
// neostrost toho PŘEDNÍHO. Když je hrana měkká, ale struktura na jedné její
// straně ostrá, ta ostrá strana leží za hranou: ostření skončilo za předmětem
// (reklama, síť, divák za hráčem). Když je hrana ostrá a jedna strana měkká,
// ostrý předmět stojí před rozmazaným pozadím — správně zaostřený záběr.
//
// Měří se na nejvýraznějších obrysech celého snímku (hledaných ve zmenšenině),
// neostrost hrany i struktury po stranách v plném rozlišení.

import type { CullingDepth } from '../types';
import { tileBlur, tileLuma } from './cullingOptics';
import type { PixelSource } from './cullingAnalyze';

export const DEPTH_VERSION = 1 as const;
/** Delší strana zmenšeniny, ve které se hledají obrysy předmětů. */
const COARSE_SIDE = 1500;
const MAX_EDGES = 500;
/** Odstup mezi hranami ve zmenšenině (px) — jeden obrys nehlasuje stokrát. */
const SPACING = 4;
const MIN_GRADIENT = 6;
const MIN_STEP = 25;
/** Délka profilu přes hranu na každou stranu (px originálu). */
const REACH = 16;
/** Kde a jak velká je struktura po stranách hrany (px originálu). */
const SIDE_OFFSET = 36, SIDE_TILE = 48;
/** Neostrost v px originálu: ostrá hrana / struktura, měkká hrana / struktura. */
export const DEPTH_SHARP = 1.1, DEPTH_SOFT = 1.7;

function luma(data: Uint8ClampedArray, i: number) {
  return data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722;
}

/** Gaussian width of a step edge from the five derivative samples around its peak (log-parabola fit). */
function edgeWidth(d: Float64Array): number | null {
  let peak = 0;
  for (let k = 1; k < d.length; k++) if (d[k] > d[peak]) peak = k;
  if (peak < 2 || peak > d.length - 3) return null;
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let t = -2; t <= 2; t++) {
    const v = d[peak + t];
    if (v <= 0.05 * d[peak]) { if (Math.abs(t) === 1) return null; continue; }
    const weight = (v / d[peak]) ** 2, log = Math.log(v), tt = t * t;
    s0 += weight; s1 += weight * t; s2 += weight * tt; s3 += weight * tt * t; s4 += weight * tt * tt;
    t0 += weight * log; t1 += weight * t * log; t2 += weight * tt * log;
  }
  const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2);
  const curvature = (s0 * (s2 * t2 - t1 * s3) - s1 * (s1 * t2 - t1 * s2) + t0 * (s1 * s3 - s2 * s2)) / det;
  // Central differences and the pixel itself widen the profile by about 0.5 px².
  return curvature < -1e-4 ? Math.sqrt(Math.min(400, Math.max(0, -1 / (2 * curvature) - 0.5))) : 20;
}

/** One measured outline: place in source pixels and its blur. */
export interface DepthEdge { x: number; y: number; blur: number }

/** `onEdge` sees every measured outline, strongest first. */
export function measureDepth(source: PixelSource, onEdge?: (edge: DepthEdge) => void): CullingDepth | undefined {
  const W = source.width, H = source.height;
  const factor = Math.max(1, Math.round(Math.max(W, H) / COARSE_SIDE));
  const w = Math.floor(W / factor), h = Math.floor(H / factor);
  if (w < 64 || h < 64) return undefined;
  const coarseData = source.read(0, 0, w * factor, h * factor, w, h);
  const coarse = new Float32Array(w * h), smooth = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) coarse[i] = luma(coarseData, i);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += coarse[(y + dy) * w + x + dx] * (dx && dy ? 1 : dx || dy ? 2 : 4);
    smooth[y * w + x] = sum / 16;
  }
  const gradient = (p: number) => {
    const gx = (smooth[p + 1] - smooth[p - 1]) / 2, gy = (smooth[p + w] - smooth[p - w]) / 2;
    // A sub-threshold neighbour cannot suppress a candidate. Keep hypot for
    // all potential edges (including values near the threshold).
    const weak = Math.abs(gx) + Math.abs(gy) < MIN_GRADIENT;
    return { gx, gy, m: weak ? 0 : Math.hypot(gx, gy) };
  };
  // Object outlines: local maxima of the coarse gradient, strongest first, away from the frame border.
  const marginX = Math.max(3, Math.round(w * 0.03)), marginY = Math.max(3, Math.round(h * 0.03));
  const candidates: { p: number; m: number; ux: number; uy: number }[] = [];
  for (let y = marginY; y < h - marginY; y++) for (let x = marginX; x < w - marginX; x++) {
    const p = y * w + x, { gx, gy, m } = gradient(p);
    if (m < MIN_GRADIENT) continue;
    const ux = gx / m, uy = gy / m, step = Math.round(uy) * w + Math.round(ux);
    if (m < gradient(p + step).m || m < gradient(p - step).m) continue;
    candidates.push({ p, m, ux, uy });
  }
  candidates.sort((a, b) => b.m - a.m);
  const taken = new Uint8Array(w * h);
  const side = (cx: number, cy: number) => tileBlur(level => {
    const size = SIDE_TILE * level, x = Math.round(cx - size / 2), y = Math.round(cy - size / 2);
    if (x < 0 || y < 0 || x + size > W || y + size > H) return null;
    return tileLuma(source.read(x, y, size, size, SIDE_TILE, SIDE_TILE), SIDE_TILE);
  }, SIDE_TILE);
  const patch = REACH + 6, span = patch * 2;
  let edges = 0, softFront = 0, sharpFront = 0, sharpEdges = 0, softEdges = 0;
  const profile = new Float64Array(2 * REACH + 1), derivative = new Float64Array(2 * REACH - 1);
  for (const c of candidates) {
    if (edges >= MAX_EDGES) break;
    if (taken[c.p]) continue;
    const px = c.p % w, py = (c.p - px) / w;
    for (let dy = -SPACING; dy <= SPACING; dy++) for (let dx = -SPACING; dx <= SPACING; dx++) {
      const x = px + dx, y = py + dy;
      if (x >= 0 && y >= 0 && x < w && y < h) taken[y * w + x] = 1;
    }
    // Native profile across the edge, averaged over five parallel lines.
    const ex = px * factor + factor / 2, ey = py * factor + factor / 2;
    const left = Math.round(ex) - patch, top = Math.round(ey) - patch;
    if (left < 0 || top < 0 || left + span > W || top + span > H) continue;
    const native = source.read(left, top, span, span, span, span);
    const tx = -c.uy, ty = c.ux;
    for (let t = -REACH; t <= REACH; t++) {
      let sum = 0;
      for (let o = -4; o <= 4; o += 2) {
        const x = Math.round(ex + t * c.ux + o * tx) - left, y = Math.round(ey + t * c.uy + o * ty) - top;
        sum += luma(native, y * span + x);
      }
      profile[t + REACH] = sum / 5;
    }
    const low = (profile[0] + profile[1] + profile[2]) / 3, high = (profile[2 * REACH] + profile[2 * REACH - 1] + profile[2 * REACH - 2]) / 3;
    if (high - low < MIN_STEP) continue;
    // One monotone step, not a line or a texture: little derivative mass against the step.
    let rising = 0, falling = 0;
    for (let k = 0; k < derivative.length; k++) {
      const v = (profile[k + 2] - profile[k]) / 2;
      derivative[k] = v;
      if (v > 0) rising += v; else falling -= v;
    }
    if (falling > 0.15 * rising) continue;
    const blur = edgeWidth(derivative);
    if (blur === null) continue;
    edges++;
    onEdge?.({ x: ex, y: ey, blur });
    if (blur > DEPTH_SHARP && blur < DEPTH_SOFT) continue; // in between: says nothing about order
    const sharp = blur <= DEPTH_SHARP;
    if (sharp) sharpEdges++; else softEdges++;
    // Exactly one side may differ from the edge: that side is behind it. When both sides
    // differ (a shadow or a printed gradient across sharp grass or print), the soft edge
    // is not an outline and says nothing about order.
    const a = side(ex - SIDE_OFFSET * c.ux, ey - SIDE_OFFSET * c.uy)?.blur ?? null;
    const b = side(ex + SIDE_OFFSET * c.ux, ey + SIDE_OFFSET * c.uy)?.blur ?? null;
    const differs = (v: number | null) => v !== null && (sharp ? v >= DEPTH_SOFT : v <= DEPTH_SHARP);
    if (differs(a) !== differs(b)) { if (sharp) sharpFront++; else softFront++; }
  }
  return { version: DEPTH_VERSION, edges, softFront, sharpFront, sharpEdges, softEdges };
}
