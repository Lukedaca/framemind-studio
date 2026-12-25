import { describe, expect, it } from 'vitest';
import { DEFAULT_TONE, fitTone, lightShares, toDisplay, toLinear, toneTable, whiteLevel } from '../utils/rawTone';

// A scene with light over 9 stops, as the sensor records it, and the picture a camera made of it.
const scene = Array.from({ length: 6000 }, (_, i) => 2 ** (-9 + (i % 600) / 600 * 9) * 0.45);
const sensor = Uint16Array.from(scene.flatMap(v => [v, v, v]), v => Math.round(v * 65535));
const camera = (light: number) => Math.min(1, 1.15 / (1 + (0.21 / light) ** 1.7));
const preview = Uint8ClampedArray.from(scene.flatMap(v => [...Array(3).fill(255 * toDisplay(camera(v))), 255]));
const rawShares = lightShares(sensor, 3, v => v / 65535), previewShares = lightShares(preview, 4, v => toLinear(v / 255));
const median = (table: Uint8Array) => { const out = Array.from(sensor, v => table[v]).sort((a, b) => a - b); return out[out.length >> 1]; };
const wanted = [...preview].filter((_, i) => i % 4 === 0).sort((a, b) => a - b)[scene.length >> 1];

describe('tone of a developed RAW', () => {
  it('starts at the brightness of the camera preview, not three stops below', () => {
    const table = toneTable(fitTone(rawShares, previewShares), 0);
    expect(Math.abs(median(table) - wanted)).toBeLessThanOrEqual(3);
    expect(median(Uint8Array.from({ length: 65536 }, (_, v) => v / 257))).toBeLessThan(wanted / 2); // linear values shown as they are
  });
  it('rises without steps from black to white for every exposure', () => {
    const white = whiteLevel(sensor, 65535), tone = fitTone(rawShares, previewShares, white);
    for (const ev of [-2, 0, 0.5, 2]) for (const level of [white, undefined]) {
      const table = toneTable(tone, ev, level);
      expect(table[0]).toBe(0);
      for (let v = 1; v < 65536; v++) if (table[v] < table[v - 1] || (v > 1000 && table[v] - table[v - 1] > 1)) throw new Error(`${ev} EV: step at ${v}`);
    }
  });
  it('keeps recovered highlights below white even with more exposure', () => {
    const white = whiteLevel(sensor, 65535), tone = fitTone(rawShares, previewShares, white), at = Math.round(white * 65535);
    for (const ev of [0, 1, 2]) {
      const table = toneTable(tone, ev, white);
      expect(table[Math.round(at * 0.8)]).toBeLessThan(table[at]);
      expect(table[at]).toBeGreaterThan(200);
    }
    expect(median(toneTable(tone, 1, white))).toBeGreaterThan(median(toneTable(tone, 0, white)) + 15);
  });
  it('has a usable curve without a preview and stays ordinary when the preview is black', () => {
    expect(toneTable(DEFAULT_TONE, 0)[Math.round(0.1 * 65535)]).toBeGreaterThan(80);
    const night = fitTone(rawShares.map(v => v * 0.002), previewShares.map(() => 0));
    expect(night.contrast).toBeGreaterThan(1.2); expect(night.contrast).toBeLessThan(2);
  });
});
