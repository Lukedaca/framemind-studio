import { describe, expect, it } from 'vitest';
import { sampleMedian, selectRank } from '../utils/cullingStatistics';
import { measureCriteria } from '../utils/cullingCriteria';
import { tileLuma } from '../utils/cullingOptics';

describe('exact culling statistics', () => {
  for (const ArrayType of [Float32Array, Float64Array]) {
    it(`matches full sorting for repeated ranks and even/odd medians in ${ArrayType.name}`, () => {
      let seed = 87;
      for (const n of [1, 2, 31, 32, 33, 34, 127, 128, 4096, 32767]) {
        for (const generate of [
          () => 4, (i: number) => i, (i: number) => n - i,
          (i: number) => Math.abs(i - n / 2), (i: number) => i % 7,
          () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 1234567,
        ]) {
          const values = new ArrayType(n);
          for (let i = 0; i < n; i++) values[i] = generate(i);
          const sorted = values.slice().sort();
          const middle = Math.floor(n / 2);
          const median = n % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
          expect(sampleMedian(values.slice())).toBe(median);
          for (const q of [0.5, 0.05, 0.95, 0.99, 0.995, 0]) {
            const k = Math.floor(q * n);
            expect(selectRank(values, k)).toBe(sorted[k]);
          }
          expect(selectRank(values, n - 1)).toBe(sorted[n - 1]);
        }
      }
      expect(sampleMedian(new ArrayType(0))).toBe(0);
    });
  }

  it('only reuses previews with both dimensions matching the criteria grid', () => {
    const data = new Uint8ClampedArray(768 * 512 * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 13 + (i >>> 9)) % 256;
    let reads = 0;
    const source = { width: 5616, height: 3744, read: () => { reads++; return data; } };
    const expected = measureCriteria(source);
    expect(measureCriteria(source, { width: 768, height: 512, data })).toEqual(expected);
    expect(reads).toBe(1);
    expect(measureCriteria(source, { width: 512, height: 768, data: new Uint8ClampedArray(data.length) })).toEqual(expected);
    expect(reads).toBe(2);
  });

  it('preserves transparency and luminance on the native optics path', () => {
    const pixels = new Uint8ClampedArray([10, 30, 60, 0, 0, 255, 0, 255, 255, 0, 0, 128, 255, 255, 255, 255]);
    expect(tileLuma(pixels, 2)).toEqual(new Float32Array([128, 255 * 0.7152, 255 * 0.2126 * (128 / 255) + 128 * (1 - 128 / 255), 255]));
  });
});
