import { describe, expect, it } from 'vitest';
import { fillHole } from '../utils/patchFill';

const image = (w: number, h: number, color: (x: number, y: number) => [number, number, number]) => {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = color(x, y);
    const i = (y * w + x) * 4;
    rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
  }
  return rgba;
};

const rectHole = (w: number, h: number, x0: number, y0: number, x1: number, y1: number) => {
  const hole = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hole[y * w + x] = 1;
  return hole;
};

/** Paint a foreign object into the hole so a fill that ignores it is visible. */
const paintObject = (rgba: Uint8ClampedArray, hole: Uint8Array) => {
  const copy = rgba.slice();
  for (let i = 0; i < hole.length; i++) if (hole[i]) { copy[i * 4] = 255; copy[i * 4 + 1] = 0; copy[i * 4 + 2] = 255; }
  return copy;
};

describe('fillHole', () => {
  it('leaves every pixel outside the hole byte-identical', () => {
    const w = 96, h = 72;
    const src = image(w, h, (x, y) => [(x * 7) % 256, (y * 5) % 256, (x * y) % 256]);
    const hole = rectHole(w, h, 30, 20, 60, 45);
    const out = fillHole(paintObject(src, hole), w, h, hole, { seed: 1 });
    for (let i = 0; i < hole.length; i++) if (!hole[i]) {
      expect([out[i * 4], out[i * 4 + 1], out[i * 4 + 2], out[i * 4 + 3]]).toEqual([src[i * 4], src[i * 4 + 1], src[i * 4 + 2], src[i * 4 + 3]]);
    }
  });

  it('fills a hole in a flat area with that colour, not the removed object', () => {
    const w = 80, h = 80;
    const src = image(w, h, () => [40, 120, 200]);
    const hole = rectHole(w, h, 25, 25, 55, 55);
    const out = fillHole(paintObject(src, hole), w, h, hole, { seed: 2 });
    for (let i = 0; i < hole.length; i++) if (hole[i]) {
      expect(Math.abs(out[i * 4] - 40)).toBeLessThanOrEqual(1);
      expect(Math.abs(out[i * 4 + 1] - 120)).toBeLessThanOrEqual(1);
      expect(Math.abs(out[i * 4 + 2] - 200)).toBeLessThanOrEqual(1);
    }
  });

  it('continues a repeating texture through the hole', () => {
    const w = 128, h = 96;
    // Horizontal stripes, period 8 px: the fill must keep the stripe of each row.
    const stripe = (y: number): [number, number, number] => (Math.floor(y / 4) % 2 ? [230, 230, 230] : [20, 20, 20]);
    const src = image(w, h, (_x, y) => stripe(y));
    const hole = rectHole(w, h, 44, 30, 84, 62);
    const out = fillHole(paintObject(src, hole), w, h, hole, { seed: 3 });
    let wrong = 0, total = 0;
    for (let y = 30; y < 62; y++) for (let x = 44; x < 84; x++) {
      total++;
      if (Math.abs(out[(y * w + x) * 4] - stripe(y)[0]) > 40) wrong++;
    }
    expect(wrong / total).toBeLessThan(0.05);
  });

  it('is deterministic for the same seed', () => {
    const w = 64, h = 64;
    const src = image(w, h, (x, y) => [(x * 13 + y * 3) % 256, (x * x + y) % 256, (y * 11) % 256]);
    const hole = rectHole(w, h, 20, 20, 40, 40);
    const a = fillHole(paintObject(src, hole), w, h, hole, { seed: 7 });
    const b = fillHole(paintObject(src, hole), w, h, hole, { seed: 7 });
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('takes material only from the allowed source area', () => {
    const w = 96, h = 64;
    // Left half blue, right half green; the hole sits in the right half and
    // only the left half is allowed as a source → the fill must be blue.
    const src = image(w, h, (x) => (x < 48 ? [0, 0, 255] : [0, 255, 0]));
    const hole = rectHole(w, h, 60, 20, 80, 44);
    const source = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < 48; x++) source[y * w + x] = 1;
    const out = fillHole(paintObject(src, hole), w, h, hole, { seed: 4, source });
    const i = (32 * w + 70) * 4;
    expect([out[i], out[i + 1], out[i + 2]]).toEqual([0, 0, 255]);
  });

  it('reports when there is nothing to take the fill from', () => {
    const w = 20, h = 20;
    const hole = rectHole(w, h, 0, 0, 20, 20);
    expect(() => fillHole(image(w, h, () => [0, 0, 0]), w, h, hole)).toThrow('FILL_NO_SOURCE');
  });

  it('returns the image unchanged when the hole is empty', () => {
    const w = 16, h = 16;
    const src = image(w, h, (x, y) => [x * 9, y * 9, 0]);
    const out = fillHole(src, w, h, new Uint8Array(w * h));
    expect(Array.from(out)).toEqual(Array.from(src));
  });
});
