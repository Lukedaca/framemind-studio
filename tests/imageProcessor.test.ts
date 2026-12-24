// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { hasTransparency, isJpegFile, normalizeImageFile } from '../utils/imageProcessor';

describe('transparency detection', () => {
  const context = (width: number, height: number, clear?: number) => ({
    getImageData: (_x: number, y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      if (clear !== undefined && clear >= y * width && clear < (y + h) * width) data[(clear - y * width) * 4 + 3] = 254;
      return { data } as ImageData;
    },
  });
  it('finds a single translucent pixel in any strip and accepts opaque images', () => {
    expect(hasTransparency(context(8, 600), 8, 600)).toBe(false);
    expect(hasTransparency(context(8, 600, 0), 8, 600)).toBe(true);
    expect(hasTransparency(context(8, 600, 8 * 600 - 1), 8, 600)).toBe(true);
  });
});

describe('JPEG import normalization', () => {
  it('recognizes JPEG from MIME type or file extension', () => {
    expect(isJpegFile(new File([], 'photo.bin', { type: 'image/jpeg' }))).toBe(true);
    expect(isJpegFile(new File([], 'photo.JPG'))).toBe(true);
    expect(isJpegFile(new File([], 'photo.jpeg'))).toBe(true);
    expect(isJpegFile(new File([], 'photo.png', { type: 'image/png' }))).toBe(false);
  });

  it('returns an imported JPEG unchanged without decoding or recompression', async () => {
    const originalBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const original = new File([originalBytes], 'IMG_9885.jpg', {
      type: 'image/jpeg',
      lastModified: 1_721_520_000_000,
    });

    const normalized = await normalizeImageFile(original);

    expect(normalized).toBe(original);
    expect(normalized.name).toBe('IMG_9885.jpg');
    expect(normalized.type).toBe('image/jpeg');
    expect(normalized.lastModified).toBe(1_721_520_000_000);
    expect(new Uint8Array(await normalized.arrayBuffer())).toEqual(originalBytes);
  });
});
