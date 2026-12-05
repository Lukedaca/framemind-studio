import { describe, expect, it } from 'vitest';
import { buildRegionMap, selectRegion } from '../utils/regionSelect';

const W = 320, H = 240;

/** Zrnité pozadí (jako dav) + jednolitý obdélník (jako dres). */
const scene = (hole = false) => {
  const rgba = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const inRect = x >= 100 && x < 220 && y >= 60 && y < 180;
    const inHole = hole && x >= 144 && x < 176 && y >= 104 && y < 136;
    const v = inHole ? [250, 250, 250] : inRect ? [30, 60, 160] : [120 + rand() * 90, 60 + rand() * 60, 50 + rand() * 50];
    rgba[i] = v[0]; rgba[i + 1] = v[1]; rgba[i + 2] = v[2]; rgba[i + 3] = 255;
  }
  return rgba;
};

const rectOverlap = (logits: Float32Array) => {
  let inside = 0, outside = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (logits[y * W + x] <= 0) continue;
    if (x >= 100 && x < 220 && y >= 60 && y < 180) inside++; else outside++;
  }
  return { inside: inside / 14400, outside };
};

describe('selectRegion', () => {
  it('offers the clicked object bounded by its edge, not the textured background', () => {
    const map = buildRegionMap(scene(), W, H);
    const { candidates, best } = selectRegion(map, 160, 120);
    expect(candidates.length).toBeGreaterThan(0);
    const fits = candidates.map(c => rectOverlap(c.logits));
    expect(fits.some(f => f.inside > 0.95 && f.outside < 800)).toBe(true);
    expect(best).toBeGreaterThanOrEqual(0);
    expect(best).toBeLessThan(candidates.length);
    for (let i = 1; i < candidates.length; i++) expect(candidates[i].area).toBeGreaterThan(candidates[i - 1].area);
  });

  it('fills a small enclosed hole inside the selection', () => {
    const map = buildRegionMap(scene(true), W, H);
    const { candidates } = selectRegion(map, 110, 70);
    const rect = candidates.find(c => rectOverlap(c.logits).inside > 0.95 && rectOverlap(c.logits).outside < 800);
    expect(rect).toBeDefined();
    expect(rect!.logits[120 * W + 160]).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    const a = selectRegion(buildRegionMap(scene(), W, H), 160, 120);
    const b = selectRegion(buildRegionMap(scene(), W, H), 160, 120);
    expect(a.candidates.map(c => c.area)).toEqual(b.candidates.map(c => c.area));
  });
});
