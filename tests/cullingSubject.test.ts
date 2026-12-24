import { describe, expect, it } from 'vitest';
import { locateSubject, subjectAt, summarizeSubject } from '../utils/cullingSubject';
import { softSubject } from '../utils/cullingEngine';
import { measureDepth } from '../utils/cullingDepth';
import type { PixelSource } from '../utils/cullingAnalyze';

const W = 1800, H = 1200;

function blur(v: Float32Array, radius: number) {
  let a = v, b = new Float32Array(v.length);
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const step = dx + dy * W, length = dx ? W : H;
    for (let line = 0; line < (dx ? H : W); line++) {
      const start = dx ? line * W : line, at = (i: number) => a[start + Math.max(0, Math.min(length - 1, i)) * step];
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < length; i++) { b[start + i * step] = sum / (2 * radius + 1); sum += at(i + radius + 1) - at(i - radius); }
    }
    [a, b] = [b, a];
  }
  return a;
}

/** A red player with a white number on grass, in front of a detailed grey stand. */
function scene(playerBlur: number, standBlur: number): PixelSource {
  let seed = 5;
  const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  let stand = new Float32Array(W * H).fill(110), body = new Float32Array(W * H), number = new Float32Array(W * H);
  for (let by = 0; by < 500; by += 60) for (let bx = 0; bx < W; bx += 60) {
    const value = rand() < .5 ? 80 : 142;
    for (let y = by + 10; y < by + 50; y++) stand.fill(value, y * W + bx + 10, y * W + Math.min(W, bx + 50));
  }
  const rect = (to: Float32Array, x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) to.fill(1, y * W + x0, y * W + x1); };
  rect(body, 820, 400, 980, 700); rect(body, 830, 700, 880, 900); rect(body, 925, 700, 975, 900);
  rect(body, 740, 430, 820, 480); rect(body, 980, 430, 1060, 480); rect(number, 870, 480, 890, 600); rect(number, 910, 480, 930, 600);
  if (standBlur) stand = blur(stand, standBlur);
  if (playerBlur) { body = blur(body, playerBlur); number = blur(number, playerBlur); }
  const rgb = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, back = y < 520 ? [stand[p], stand[p], stand[p]] : [70, 130, 60];
    [200, 30, 40].forEach((v, c) => {
      const inside = v * (1 - number[p]) + 240 * number[p];
      rgb[p * 3 + c] = back[c] * (1 - body[p]) + inside * body[p];
    });
  }
  return { width: W, height: H, read(x, y, w, h, ow, oh) {
    const out = new Uint8ClampedArray(ow * oh * 4);
    for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) {
      const x0 = x + Math.floor(i * w / ow), x1 = Math.max(x0 + 1, x + Math.floor((i + 1) * w / ow));
      const y0 = y + Math.floor(j * h / oh), y1 = Math.max(y0 + 1, y + Math.floor((j + 1) * h / oh));
      const n = (x1 - x0) * (y1 - y0), q = (j * ow + i) * 4;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) s += rgb[(yy * W + xx) * 3 + c];
        out[q + c] = s / n;
      }
      out[q + 3] = 255;
    }
    return out;
  } };
}

const measure = (source: PixelSource) => {
  const outlines: { x: number; y: number; blur: number }[] = [];
  measureDepth(source, e => outlines.push({ x: e.x / W, y: e.y / H, blur: e.blur }));
  return summarizeSubject(locateSubject(source)!, outlines);
};

describe('subject sharpness', () => {
  it('finds the player by colour, sharp or blurred', () => {
    for (const source of [scene(0, 3), scene(4, 0)]) {
      const at = locateSubject(source)!;
      expect(subjectAt(at, 0.5, 0.45)).toBeGreaterThan(0.3);
      for (const [x, y] of [[0.1, 0.2], [0.9, 0.2], [0.15, 0.8], [0.85, 0.6]]) expect(subjectAt(at, x, y)).toBeLessThan(0.15);
    }
  });

  it('reports a blurred player although a sharp stand touches the outline', () => {
    const soft = measure(scene(4, 0)), sharp = measure(scene(0, 3));
    expect(soft.edges).toBeGreaterThanOrEqual(15);
    expect(soft.blur!).toBeGreaterThan(2.5);
    expect(softSubject(soft, 1, 'conservative')).toBe(true);
    expect(sharp.blur!).toBeLessThan(1);
    expect(softSubject(sharp, 1, 'strict')).toBe(false);
  });

  it('says nothing about tiny frames', () => {
    expect(locateSubject({ width: 300, height: 200, read: () => new Uint8ClampedArray(0) })).toBeUndefined();
  });
});
