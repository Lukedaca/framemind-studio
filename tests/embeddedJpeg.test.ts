import { describe, expect, it } from 'vitest';
import { embeddedJpeg, jpegSize } from '../utils/embeddedJpeg';

/** A JPEG header with the given frame marker, padded to a length. */
const jpeg = (width: number, height: number, length = 4000, frame = 0xc0) => {
  const bytes = new Uint8Array(length);
  bytes.set([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 1, 0xff, frame, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]);
  bytes.set([0xff, 0xd9], length - 2);
  return bytes;
};
type Tag = [tag: number, type: 3 | 4, ...values: number[]];
/** Writes a TIFF container: directories at fixed places, pictures wherever the tags say. */
const container = (directories: { at: number; tags: Tag[]; next?: number }[], pictures: [number, Uint8Array][], little = true, size = 200_000) => {
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
  bytes.set(little ? [0x49, 0x49, 42, 0] : [0x4d, 0x4d, 0, 42]); view.setUint32(4, directories[0].at, little);
  for (const { at, tags, next = 0 } of directories) {
    view.setUint16(at, tags.length, little);
    let far = at + 2 + tags.length * 12 + 4;
    tags.forEach(([tag, type, ...values], i) => {
      const e = at + 2 + i * 12, bytesEach = type === 3 ? 2 : 4;
      view.setUint16(e, tag, little); view.setUint16(e + 2, type, little); view.setUint32(e + 4, values.length, little);
      const put = values.length * bytesEach <= 4 ? e + 8 : far;
      if (put === far) { view.setUint32(e + 8, far, little); far += values.length * bytesEach; }
      values.forEach((v, k) => type === 3 ? view.setUint16(put + k * 2, v, little) : view.setUint32(put + k * 4, v, little));
    });
    view.setUint32(at + 2 + tags.length * 12, next, little);
  }
  for (const [at, picture] of pictures) bytes.set(picture, at);
  return new Blob([bytes]);
};
const start = async (blob?: Blob) => blob && [...new Uint8Array(await blob.arrayBuffer())];

describe('embedded JPEG', () => {
  it('reads a full-size preview stored as one strip and ignores the lossless RAW data', async () => {
    const preview = jpeg(5616, 3744), found = await embeddedJpeg(container([
      { at: 16, tags: [[0x100, 3, 5616], [0x101, 3, 3744], [0x103, 3, 6], [0x111, 4, 90_000], [0x117, 4, preview.length]], next: 400 },
      { at: 400, tags: [[0x201, 4, 80_000], [0x202, 4, 3000]], next: 600 },
      { at: 600, tags: [[0x103, 3, 6], [0x111, 4, 100_000], [0x117, 4, 60_000]] },
    ], [[80_000, jpeg(160, 120, 3000)], [90_000, preview], [100_000, jpeg(2880, 3804, 60_000, 0xc3)]]));
    expect(found).toMatchObject({ width: 5616, height: 3744 });
    expect(await start(found!.blob)).toEqual([...preview]);
  });

  it('follows sub-directories, big-endian files and directories outside the first bytes', async () => {
    const preview = jpeg(6000, 4000), found = await embeddedJpeg(container([
      { at: 150_000, tags: [[0x100, 4, 160], [0x101, 4, 120], [0x14a, 4, 151_000, 152_000]] },
      { at: 151_000, tags: [[0x201, 4, 90_000], [0x202, 4, preview.length]] },
      { at: 152_000, tags: [[0x100, 4, 6048], [0x101, 4, 4024], [0x111, 4, 100_000], [0x117, 4, 9000]] },
    ], [[90_000, preview]], false));
    expect(found).toMatchObject({ width: 6000, height: 4000 });
  });

  it('leaves the choice to the full search when a larger preview may exist or the file is another container', async () => {
    const small = (width: number, height: number) => container([
      { at: 16, tags: [[0x100, 3, 6000], [0x101, 3, 4000], [0x201, 4, 90_000], [0x202, 4, 4000]] }], [[90_000, jpeg(width, height)]]);
    expect(await embeddedJpeg(small(1616, 1080))).toBeNull();
    expect(await embeddedJpeg(small(3000, 2000))).toBeNull();
    expect(await embeddedJpeg(small(5900, 3900))).not.toBeNull();
    expect(await embeddedJpeg(new Blob([new Uint8Array(5000)]))).toBeNull();
    expect(await embeddedJpeg(new Blob([]))).toBeNull();
  });

  it('survives damaged directories: loops, places outside the file, absurd counts', async () => {
    expect(await embeddedJpeg(container([{ at: 16, tags: [[0x100, 3, 6000]], next: 16 }], []))).toBeNull();
    expect(await embeddedJpeg(container([{ at: 16, tags: [[0x201, 4, 199_000], [0x202, 4, 5000]] }], []))).toBeNull();
    expect(await embeddedJpeg(new Blob([Uint8Array.of(0x49, 0x49, 42, 0, 8, 0, 0, 0, 255, 255, 1, 1, 1, 1, 1, 1, 1, 1)]))).toBeNull();
  });

  it('reads the size only from a picture a browser can show', () => {
    expect(jpegSize(jpeg(6000, 4000, 100, 0xc2))).toEqual({ width: 6000, height: 4000 });
    expect(jpegSize(jpeg(6000, 4000, 100, 0xc3))).toBeNull();
    expect(jpegSize(new Uint8Array(100))).toBeNull();
  });
});
