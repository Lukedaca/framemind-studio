import { describe, expect, it } from 'vitest';
import type { ManualEdits } from '../types';
import { applyTone } from '../utils/toneCurve';
import { computeAutoAdjust } from '../utils/autoAdjust';

const neutral: ManualEdits = { brightness: 0, contrast: 0, saturation: 0, vibrance: 0, shadows: 0, highlights: 0, clarity: 0, sharpness: 0, noiseReduction: 0 };
const ramp = () => Uint8ClampedArray.from({ length: 1024 }, (_, i) => i % 4 === 3 ? 255 : Math.floor(i / 4));
const respond = (edits: Partial<ManualEdits>) => { const data = ramp(); applyTone(data, { ...neutral, ...edits }); return Array.from({ length: 256 }, (_, v) => data[v * 4]); };

describe('tone sliders', () => {
  it.each([-100, -60, -25, 10, 25, 50, 100])('contrast %i rises without jumps and keeps black and white', contrast => {
    const out = respond({ contrast });
    expect(out[0]).toBe(0); expect(out[255]).toBe(255); expect(Math.abs(out[128] - 128)).toBeLessThanOrEqual(3);
    for (let v = 1; v < 256; v++) expect(out[v]).toBeGreaterThanOrEqual(out[v - 1]);
  });
  it('contrast keeps shadow detail instead of cutting it to black', () => {
    const out = respond({ contrast: 25 });
    expect(new Set(out.slice(8, 52)).size).toBeGreaterThan(20);
    expect(out[40]).toBeGreaterThan(10); expect(out[40]).toBeLessThan(40);
  });
  it('contrast keeps detail in saturated colours', () => {
    const reds = Uint8ClampedArray.from([215, 60, 50, 255, 235, 70, 60, 255]); applyTone(reds, { ...neutral, contrast: 25 });
    expect(reds[0]).toBeLessThan(reds[4]); expect(reds[4]).toBeLessThan(255);
    expect(reds[0]).toBeGreaterThan(reds[1]); expect(reds[1]).toBeGreaterThan(reds[2]);
  });
  it('more contrast keeps hue and saturation of colours and skin', () => {
    for (const color of [[240, 200, 10], [40, 110, 210], [210, 50, 40], [60, 20, 15], [225, 180, 160]]) for (const contrast of [10, 25, 50]) {
      const data = Uint8ClampedArray.from([...color, 255]); applyTone(data, { ...neutral, contrast });
      const saturation = (c: ArrayLike<number>) => 1 - Math.min(c[0], c[1], c[2]) / Math.max(c[0], c[1], c[2]);
      expect(Math.abs(saturation(data) - saturation(color))).toBeLessThan(0.02);
    }
  });
  it('lower contrast lifts a nearly black pixel with its neighbours, not to grey', () => {
    const out = respond({ contrast: -50 });
    expect(Math.abs(out[2] - out[1])).toBeLessThan(12);
    const speck = Uint8ClampedArray.from([6, 0, 0, 255]); applyTone(speck, { ...neutral, contrast: -50 });
    expect(speck[0] - speck[1]).toBeLessThan(20); // noise does not turn into a coloured dot
  });
  it('more brightness keeps midtones and does not cut highlights', () => {
    const out = respond({ brightness: 50 });
    expect(out[100]).toBe(141); expect(out[255]).toBe(255);
    for (let v = 1; v < 256; v++) expect(out[v]).toBeGreaterThanOrEqual(out[v - 1]);
    expect(out[200]).toBeLessThan(out[230]); expect(out[230]).toBeLessThan(255);
  });
  it('leaves pixels alone at zero and never touches transparency', () => {
    expect(respond({})).toEqual(Array.from({ length: 256 }, (_, v) => v));
    const data = Uint8ClampedArray.from([10, 20, 30, 77]); applyTone(data, { ...neutral, contrast: 40, brightness: 20 }); expect(data[3]).toBe(77);
  });
  it('automatic adjustment loses no shadow or highlight that the photo has', () => {
    // A flat, dark photo: the case in which contrast used to cut the most.
    const photo = Uint8ClampedArray.from({ length: 4 * 4000 }, (_, i) => i % 4 === 3 ? 255 : 12 + Math.floor(i / 4) % 120);
    const edits = computeAutoAdjust(photo), out = photo.slice(); applyTone(out, { ...neutral, ...edits });
    expect(edits.contrast).toBeGreaterThan(0);
    let black = 0, white = 0;
    for (let i = 0; i < out.length; i += 4) { black += Number(out[i] <= 2); white += Number(out[i] >= 254); }
    expect(black + white).toBe(0);
  });
});
