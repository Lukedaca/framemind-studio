import { describe, expect, it } from 'vitest';
import { measureDepth } from '../utils/cullingDepth';
import { focusBehindSubject } from '../utils/cullingEngine';
import type { PixelSource } from '../utils/cullingAnalyze';

const W = 900, H = 600;

function boxBlur(v: Float32Array, radius: number, passes = 3) {
  let a = v, b = new Float32Array(v.length);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let d = -radius; d <= radius; d++) { const xx = x + d; if (xx >= 0 && xx < W) { s += a[y * W + xx]; n++; } }
      b[y * W + x] = s / n;
    }
    [a, b] = [b, a];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let d = -radius; d <= radius; d++) { const yy = y + d; if (yy >= 0 && yy < H) { s += a[yy * W + x]; n++; } }
      b[y * W + x] = s / n;
    }
    [a, b] = [b, a];
  }
  return a;
}

/** Fine detail (crowd, LED board) behind three flat figures; either layer can be the sharp one. */
function scene(sharpLayer: 'front' | 'back'): PixelSource {
  let seed = 11;
  const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  // Separate small blocks with gaps, like heads in a crowd or letters on a board: isolated edges.
  let back = new Float32Array(W * H).fill(80);
  for (let by = 0; by < H; by += 16) for (let bx = 0; bx < W; bx += 16) {
    const size = 6 + Math.floor(rand() * 6), value = rand() < .5 ? 40 : 125;
    for (let y = by + 3; y < Math.min(H, by + 3 + size); y++) for (let x = bx + 3; x < Math.min(W, bx + 3 + size); x++) back[y * W + x] = value;
  }
  let mask = new Float32Array(W * H);
  for (const [cx, cy, rx, ry] of [[220, 300, 90, 200], [450, 330, 80, 190], [690, 290, 95, 210]])
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) mask[y * W + x] = 1;
  if (sharpLayer === 'front') back = boxBlur(back, 2, 2);
  else mask = boxBlur(mask, 3);
  const gray = back.map((v, i) => v * (1 - mask[i]) + 235 * mask[i]);
  return { width: W, height: H, read(x, y, w, h, ow, oh) {
    const out = new Uint8ClampedArray(ow * oh * 4);
    for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) {
      const x0 = x + Math.floor(i * w / ow), x1 = Math.max(x0 + 1, x + Math.floor((i + 1) * w / ow));
      const y0 = y + Math.floor(j * h / oh), y1 = Math.max(y0 + 1, y + Math.floor((j + 1) * h / oh));
      let s = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += gray[yy * W + xx]; n++; }
      const q = (j * ow + i) * 4; out[q] = out[q + 1] = out[q + 2] = s / n; out[q + 3] = 255;
    }
    return out;
  } };
}

describe('outline depth', () => {
  it('a sharp figure in front of a soft background votes sharp-front', () => {
    const depth = measureDepth(scene('front'))!
    expect(depth.edges).toBeGreaterThan(20);
    expect(depth.sharpFront).toBeGreaterThan(depth.softFront);
    expect(focusBehindSubject(depth)).toBe(false);
  });

  it('a soft figure in front of a sharp background is focus behind the subject', () => {
    const depth = measureDepth(scene('back'))!
    expect(depth.softFront).toBeGreaterThan(depth.sharpFront);
    expect(focusBehindSubject(depth)).toBe(true);
  });

  it('too small or malformed evidence never flags', () => {
    expect(measureDepth({ width: 40, height: 40, read: () => new Uint8ClampedArray(0) })).toBeUndefined();
    expect(focusBehindSubject(undefined)).toBe(false);
    expect(focusBehindSubject({ version: 1, edges: 500, softFront: 9, sharpFront: 0, sharpEdges: 0, softEdges: 9 })).toBe(false);
    expect(focusBehindSubject({ version: 1, edges: 500, softFront: NaN, sharpFront: 0, sharpEdges: 0, softEdges: 0 })).toBe(false);
  });
});
