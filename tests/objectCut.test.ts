import { describe, expect, it } from 'vitest';
import { buildRegionMap } from '../utils/regionSelect';
import { cutObject, regionFocus } from '../utils/objectCut';

const W = 300, H = 300;
const FRAME = { left: 92, top: 52, right: 208, bottom: 248 };

/** Postava z bílé a tmavé části na zrnitém pozadí, jehož tmavá místa mají barvu její spodní půlky. */
const figure = (x: number, y: number) => x >= 100 && x < 200 && y >= 60 && y < 240;
const scene = () => {
  const rgba = new Uint8ClampedArray(W * H * 4);
  let seed = 5;
  const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, n = rand() * 24;
    const v = figure(x, y) ? (y < 150 ? [235, 235, 240] : [30, 36, 80]) : [70 + n, 120 + n, 50 + n];
    rgba[i] = v[0]; rgba[i + 1] = v[1]; rgba[i + 2] = v[2]; rgba[i + 3] = 255;
  }
  return rgba;
};
const overlap = (labels: Int32Array, cut: Uint8Array) => {
  let inside = 0, outside = 0;
  for (let i = 0; i < W * H; i++) if (cut[labels[i]]) { if (figure(i % W, Math.floor(i / W))) inside++; else outside++; }
  return { inside: inside / 18000, outside: outside / 18000 };
};
const rgba = scene(), map = buildRegionMap(rgba, W, H), focus = regionFocus(rgba, map);

describe('cutObject', () => {
  it('finds a two-coloured object from a rough frame', () => {
    const cut = cutObject(map, FRAME, focus)!;
    const { inside, outside } = overlap(map.labels, cut);
    expect(inside).toBeGreaterThan(0.95);
    expect(outside).toBeLessThan(0.05);
    expect(cutObject(map, FRAME, focus)).toEqual(cut);
  });

  it('changes only the place the stroke touched', () => {
    const first = cutObject(map, FRAME, focus)!;
    const hints = new Uint8Array(W * H);
    for (let x = 120; x < 180; x++) hints[200 * W + x] = 2;
    const fixed = cutObject(map, FRAME, focus, hints, first)!;
    expect(fixed[map.labels[200 * W + 150]]).toBe(0);
    // Horní polovina a okolí zůstávají přesně jako předtím.
    for (let y = 0; y < 140; y++) for (let x = 0; x < W; x++) expect(fixed[map.labels[y * W + x]]).toBe(first[map.labels[y * W + x]]);
  });

  it('keeps a stroked part even outside the frame', () => {
    const first = cutObject(map, FRAME, focus)!;
    const hints = new Uint8Array(W * H);
    hints[280 * W + 280] = 1;
    expect(cutObject(map, FRAME, focus, hints, first)![map.labels[280 * W + 280]]).toBe(1);
  });

  it('refuses a frame with nothing around it', () => {
    expect(cutObject(map, { left: -1, top: -1, right: W + 1, bottom: H + 1 }, focus)).toBeNull();
  });
});
