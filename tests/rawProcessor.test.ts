// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isRawFile, processRawFile, RAW_EXTENSIONS, RAW_OUTPUT_SOURCE } from '../utils/rawProcessor';

describe('rawProcessor', () => {
  it('workflow je označený jako embedded preview, ne RAW development', () => {
    expect(RAW_OUTPUT_SOURCE).toBe('embedded-jpeg-preview');
  });

  it('isRawFile pozná RAW přípony bez ohledu na velikost písmen', () => {
    expect(isRawFile(new File([], 'IMG_0001.CR2'))).toBe(true);
    expect(isRawFile(new File([], 'photo.nef'))).toBe(true);
    expect(isRawFile(new File([], 'photo.ArW'))).toBe(true);
  });

  it('isRawFile odmítne běžné obrázky', () => {
    expect(isRawFile(new File([], 'photo.jpg'))).toBe(false);
    expect(isRawFile(new File([], 'photo.png'))).toBe(false);
    expect(isRawFile(new File([], 'photo'))).toBe(false);
  });

  it('seznam přípon pokrývá hlavní výrobce', () => {
    for (const extension of ['.cr2', '.cr3', '.nef', '.arw', '.dng']) {
      expect(RAW_EXTENSIONS).toContain(extension);
    }
  });
});

describe('processRawFile', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  /** A RAW container naming one 6000 × 4000 JPEG at `AT`; the rest is sensor data. */
  const AT = 100_000, LENGTH = 60_000;
  const sizes: number[][] = [];
  const raw = (orientation = 1) => {
    const bytes = new Uint8Array(400_000), view = new DataView(bytes.buffer);
    bytes.set([0x49, 0x49, 42, 0, 8, 0, 0, 0]); view.setUint16(8, 3, true);
    [[0x111, AT], [0x112, orientation], [0x117, LENGTH]].forEach(([tag, value], i) => {
      view.setUint16(10 + i * 12, tag, true); view.setUint16(12 + i * 12, 4, true); view.setUint32(14 + i * 12, 1, true); view.setUint32(18 + i * 12, value, true);
    });
    bytes.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 4000 >> 8, 4000 & 255, 6000 >> 8, 6000 & 255, 3], AT);
    bytes.set([0xff, 0xd9], AT + LENGTH - 2);
    return new File([bytes], 'IMG_1.CR2');
  };
  /** Decoding is the browser's work; here every picture loads unless told otherwise. */
  const browser = (fails: (decoded: number) => boolean = () => false) => {
    const decoded: Blob[] = []; sizes.length = 0;
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => { decoded.push(blob); return 'blob:x'; }, revokeObjectURL: () => {} }));
    vi.stubGlobal('Image', class { width = 6000; height = 4000; onload?: () => void; onerror?: () => void;
      set src(_: string) { const bad = fails(decoded.length); queueMicrotask(() => bad ? this.onerror?.() : this.onload?.()); } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {}, setTransform: () => {} } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) { sizes.push([this.width, this.height]); done(new Blob(['jpeg'])); });
    return decoded;
  };

  it('decodes the preview the file names once and never reads the whole RAW', async () => {
    const decoded = browser(), file = raw(), whole = vi.spyOn(file, 'arrayBuffer');
    const preview = await processRawFile(file);
    expect(preview.name).toBe('IMG_1.jpg');
    expect(decoded.map(blob => blob.size)).toEqual([LENGTH]);
    expect(whole).not.toHaveBeenCalled();
    expect(sizes).toEqual([[6000, 4000]]);
  });

  it('turns a portrait photo upright on both ways to its preview', async () => {
    const straight = browser();
    await processRawFile(raw(8));
    expect([straight.length, sizes]).toEqual([1, [[4000, 6000]]]);
    vi.restoreAllMocks();
    const searched = browser(count => count === 1);
    await processRawFile(raw(8));
    expect(searched.length).toBeGreaterThan(1);
    expect(sizes).toEqual([[4000, 6000]]);
  });

  it('searches the whole file as before when the named preview cannot be decoded', async () => {
    const decoded = browser(n => n === 1), file = raw(), whole = vi.spyOn(file, 'arrayBuffer');
    expect((await processRawFile(file)).name).toBe('IMG_1.jpg');
    expect(whole).toHaveBeenCalled();
    expect(decoded.length).toBeGreaterThan(1);
  });
});
