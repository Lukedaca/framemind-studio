import { describe, expect, it } from 'vitest';
import {
  MAX_FILL_HOLE_PX,
  MIN_CONTEXT_MARGIN_PX,
  computeFillCrop,
  dilateMask,
  fillDilation,
  fillWorkScale,
  grainSigma,
  maskBoundingBox,
  missingGrain,
} from '../utils/inpaintMath';

describe('computeFillCrop', () => {
  it('adds a margin proportional to the hole and grows with the chosen context', () => {
    const hole = { x: 2000, y: 1000, width: 300, height: 400 };
    const detail = computeFillCrop(hole, 6000, 4000, 'detail');
    const auto = computeFillCrop(hole, 6000, 4000, 'auto');
    const wide = computeFillCrop(hole, 6000, 4000, 'wide');
    expect(auto).toEqual({ x: 2000 - 440, y: 1000 - 440, width: 300 + 880, height: 400 + 880 });
    expect(detail.width).toBeLessThan(auto.width);
    expect(wide.width).toBeGreaterThan(auto.width);
  });

  it('keeps a minimum margin for tiny spots and clips at the photo edge', () => {
    expect(computeFillCrop({ x: 100, y: 100, width: 4, height: 4 }, 1000, 800)).toEqual({
      x: 100 - MIN_CONTEXT_MARGIN_PX, y: 100 - MIN_CONTEXT_MARGIN_PX,
      width: 4 + 2 * MIN_CONTEXT_MARGIN_PX, height: 4 + 2 * MIN_CONTEXT_MARGIN_PX,
    });
    const edge = computeFillCrop({ x: 0, y: 700, width: 50, height: 100 }, 1000, 800);
    expect(edge.x).toBe(0);
    expect(edge.y + edge.height).toBe(800);
  });
});

describe('fillDilation / fillWorkScale', () => {
  it('dilates more for larger (more blurred) objects', () => {
    expect(fillDilation({ x: 0, y: 0, width: 20, height: 10 })).toBe(4);
    expect(fillDilation({ x: 0, y: 0, width: 280, height: 360 })).toBe(18);
  });

  it('downscales only holes above the compute budget', () => {
    expect(fillWorkScale(MAX_FILL_HOLE_PX)).toBe(1);
    expect(fillWorkScale(MAX_FILL_HOLE_PX * 4)).toBeCloseTo(0.5, 6);
  });
});

describe('maskBoundingBox', () => {
  it('vrátí null pro prázdnou masku', () => {
    expect(maskBoundingBox(new Uint8Array(16), 4, 4)).toBeNull();
  });

  it('najde obdélník kolem všech bodů', () => {
    const w = 10;
    const alpha = new Uint8Array(w * 10);
    alpha[2 * w + 3] = 255;
    alpha[7 * w + 8] = 40;
    expect(maskBoundingBox(alpha, w, 10)).toEqual({ x: 3, y: 2, width: 6, height: 6 });
  });

  it('respektuje práh', () => {
    const alpha = new Uint8Array(4);
    alpha[1] = 5;
    expect(maskBoundingBox(alpha, 2, 2, 10)).toBeNull();
  });
});

describe('dilateMask', () => {
  it('rozšíří jeden bod na čtverec o poloměru r', () => {
    const w = 9;
    const mask = new Uint8Array(w * w);
    mask[4 * w + 4] = 1;
    const out = dilateMask(mask, w, w, 2);
    let count = 0;
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const inside = Math.abs(x - 4) <= 2 && Math.abs(y - 4) <= 2;
        expect(out[y * w + x]).toBe(inside ? 1 : 0);
        if (out[y * w + x]) count++;
      }
    }
    expect(count).toBe(25);
  });

  it('nesahá mimo hranice a poloměr 0 vrací kopii', () => {
    const mask = new Uint8Array([1, 0, 0, 0]);
    expect(Array.from(dilateMask(mask, 2, 2, 5))).toEqual([1, 1, 1, 1]);
    const copy = dilateMask(mask, 2, 2, 0);
    expect(Array.from(copy)).toEqual([1, 0, 0, 0]);
    expect(copy).not.toBe(mask);
  });
});

describe('grainSigma / missingGrain', () => {
  it('změří zrno jako odchylku od rozmazané verze a doplní jen chybějící část', () => {
    const pixels = 400;
    const rgba = new Uint8ClampedArray(pixels * 4);
    const blurred = new Uint8ClampedArray(pixels * 4);
    for (let i = 0; i < pixels; i++) {
      const v = i % 2 ? 104 : 96; // ±4 kolem 100
      for (let c = 0; c < 3; c++) {
        rgba[i * 4 + c] = v;
        blurred[i * 4 + c] = 100;
      }
    }
    const sigma = grainSigma(rgba, blurred, () => true, pixels)!;
    sigma.forEach((s) => expect(s).toBeCloseTo(4, 5));
    expect(grainSigma(rgba, blurred, (i) => i < 10, pixels)).toBeNull();
    const add = missingGrain([4, 4, 4], [3, 5, 0]);
    expect(add[0]).toBeCloseTo(Math.sqrt(7), 5);
    expect(add[1]).toBe(0);
    expect(add[2]).toBeCloseTo(4, 5);
  });
});
