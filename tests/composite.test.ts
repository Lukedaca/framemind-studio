import { describe, expect, it } from 'vitest';
import { applyGain, grainLevel, groundShadow, lightGain, refineMatte, sceneLight } from '../utils/composite';

const W = 200, H = 200;
const paint = (pixel: (x: number, y: number) => number[]) => {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = pixel(x, y), i = (y * W + x) * 4;
    rgba[i] = v[0]; rgba[i + 1] = v[1]; rgba[i + 2] = v[2]; rgba[i + 3] = 255;
  }
  return rgba;
};
const box = (x: number, y: number) => x >= 80 && x < 120 && y >= 40 && y < 140;
const boxMask = () => Float32Array.from({ length: W * H }, (_, i) => +box(i % W, Math.floor(i / W)));

describe('refineMatte', () => {
  it('removes the background colour from a soft edge', () => {
    // Červený objekt na zelené, hrana je přechod přes 6 px.
    const cover = (x: number) => Math.min(1, Math.max(0, (x - 97) / 6));
    const rgba = paint(x => [200 * cover(x), 180 * (1 - cover(x)), 20]);
    const mask = Float32Array.from({ length: W * H }, (_, i) => +(i % W >= 100));
    const cut = refineMatte(rgba, W, H, mask, 4);
    for (let x = 92; x < 108; x++) {
      const i = (100 * W + x) * 4;
      if (cut[i + 3] > 40) expect(cut[i + 1], `green at ${x}`).toBeLessThan(45);
      expect(Math.abs(cut[i + 3] / 255 - cover(x)), `cover at ${x}`).toBeLessThan(0.25);
    }
    expect(cut[(100 * W + 40) * 4 + 3]).toBe(0);
    expect(cut[(100 * W + 160) * 4 + 3]).toBe(255);
  });
});

describe('groundShadow', () => {
  const noise = (x: number, y: number) => ((x * 73 + y * 151) % 13) - 6;
  it('carries a shadow attached to the object on even ground', () => {
    const shade = (x: number, y: number) => y >= 134 && y < 146 && x >= 120 && x < 165;
    const rgba = paint((x, y) => (box(x, y) ? [240, 240, 240] : [90, 130, 60].map(v => (v + noise(x, y)) * (shade(x, y) ? 0.5 : 1))));
    const shadow = groundShadow(rgba, W, H, boxMask())!;
    expect(shadow[140 * W + 140]).toBeGreaterThan(0.25);
    expect(shadow[140 * W + 30]).toBeLessThan(0.05);
    expect(shadow[60 * W + 140]).toBe(0);
  });
  it('finds none without a shadow or in front of a crowd', () => {
    expect(groundShadow(paint((x, y) => [90, 130, 60].map(v => v + noise(x, y))), W, H, boxMask())).toBeNull();
    const crowd = paint((x, y) => { const v = (Math.floor(x / 14) * 7 + Math.floor(y / 14) * 5) % 4 * 60 + 20; return [v, v, v]; });
    expect(groundShadow(crowd, W, H, boxMask())).toBeNull();
  });
});

describe('light', () => {
  const light = (scale: number, tint = 1) => sceneLight(paint((x, y) => { const v = (60 + (x + y) % 90) * scale; return [v * tint, v, v / tint]; }), () => true)!;
  it('does nothing between identical places and at zero amount', () => {
    expect(lightGain([light(1), light(1)], [light(1), light(1)], 1).every(g => Math.abs(g - 1) < 1e-9)).toBe(true);
    expect(lightGain([light(1), light(0.4)], null, 0)).toEqual([1, 1, 1]);
  });
  it('darkens towards a darker photo and warms towards a warmer one', () => {
    expect(Math.max(...lightGain([light(1), light(0.5)], null, 1))).toBeLessThan(0.9);
    const [r, , b] = lightGain([light(1), light(1, 1.15)], null, 1);
    expect(r).toBeGreaterThan(b);
  });
  it('keeps detail in bright parts when brightening', () => {
    const rgba = new Uint8ClampedArray([225, 225, 225, 255, 245, 245, 245, 255]);
    applyGain(rgba, [1.6, 1.6, 1.6]);
    expect(rgba[4]).toBeGreaterThan(rgba[0]);
    expect(rgba[4]).toBeLessThan(255);
    expect(rgba[7]).toBe(255);
  });
});

describe('grainLevel', () => {
  it('measures grain, not drawing', () => {
    let seed = 3;
    const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    const clean = grainLevel(paint(x => [60 + x / 2, 60 + x / 2, 60 + x / 2]), W, H)!;
    const grainy = grainLevel(paint(() => { const v = 120 + (rand() + rand() + rand() - 1.5) * 16; return [v, v, v]; }), W, H)!;
    expect(clean).toBeLessThan(1);
    expect(grainy).toBeGreaterThan(4);
  });
});
