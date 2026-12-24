import { describe, expect, it } from 'vitest';
import { isIdentity, registerImages, shrink, type Gray } from '../utils/registerImage';
import { mulberry32 } from '../utils/inpaintMath';
import { mapCrop } from '../services/redevelop';

/** Random overlapping rectangles: edges at every scale and position. */
function scene(seed: number, width = 1240, height = 830): Gray {
  const random = mulberry32(seed), data = new Uint8Array(width * height).fill(120);
  for (let n = 0; n < 900; n++) {
    const w = 6 + random() * 90, h = 6 + random() * 90, left = Math.floor(random() * width - w / 2), top = Math.floor(random() * height - h / 2);
    const value = 20 + random() * 215;
    for (let y = Math.max(0, top); y < Math.min(height, top + h); y++) for (let x = Math.max(0, left); x < Math.min(width, left + w); x++) data[y * width + x] = value;
  }
  return { data, width, height };
}
function crop(image: Gray, x: number, y: number, width: number, height: number): Gray {
  const data = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) data.set(image.data.subarray((y + row) * image.width + x, (y + row) * image.width + x + width), row * width);
  return { data, width, height };
}
/** Camera look: S-curve plus noise. */
function toned(image: Gray, seed: number): Gray {
  const random = mulberry32(seed);
  return { ...image, data: image.data.map(v => Math.max(0, Math.min(255, 255 / (1 + Math.exp(-(v - 105) / 38)) + (random() - 0.5) * 16))) };
}

describe('position of the camera JPEG inside the developed RAW', () => {
  const raw = scene(1);
  it('finds the exact offset of a full-size preview despite another tone curve', () => {
    expect(registerImages(toned(crop(raw, 13, 6, 1200, 800), 2), raw)).toEqual({ scale: 1, dx: 13, dy: 6 });
  });
  it('recognizes the same area', () => {
    expect(isIdentity(registerImages(toned(raw, 3), raw)!)).toBe(true);
  });
  it('recovers scale and offset of a reduced preview', () => {
    const map = registerImages(toned(shrink(crop(raw, 20, 15, 1200, 800), 0.5), 4), raw)!;
    // Judge in output pixels: every corner has to land within one pixel.
    for (const [x, y] of [[0, 0], [600, 0], [0, 400], [600, 400]]) {
      expect(Math.abs(x * map.scale + map.dx - (x * 2 + 20))).toBeLessThan(1);
      expect(Math.abs(y * map.scale + map.dy - (y * 2 + 15))).toBeLessThan(1);
    }
  });
  it('refuses another photo, another orientation and a mirrored or empty frame', () => {
    expect(registerImages(scene(9), raw)).toBeNull();
    expect(registerImages(crop(raw, 0, 0, 500, 800), raw)).toBeNull();
    expect(registerImages({ ...raw, data: raw.data.slice().reverse() }, raw)).toBeNull();
    expect(registerImages({ ...raw, data: new Uint8Array(raw.data.length).fill(90) }, raw)).toBeNull();
  });
  it('refuses a strong crop with the same aspect ratio', () => {
    expect(registerImages(crop(raw, 200, 100, 930, 622), raw)).toBeNull();
  });
  it('moves a crop and keeps it inside the new photo', () => {
    expect(mapCrop({ x: 10, y: 20, width: 100, height: 50 }, { scale: 2, dx: 5, dy: -3 }, 1000, 1000)).toEqual({ x: 25, y: 37, width: 200, height: 100 });
    expect(mapCrop({ x: 0, y: 0, width: 100, height: 100 }, { scale: 1, dx: -8, dy: 60 }, 120, 120)).toEqual({ x: 0, y: 60, width: 100, height: 60 });
  });
});
