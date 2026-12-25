import { describe, expect, it } from 'vitest';
import { missingTurn, tiffOrientation, turnMatrix } from '../utils/orientation';

const tiff = (orientation: number, { big = false, magic = 0x2a } = {}) => {
  const view = new DataView(new ArrayBuffer(8 + 2 + 2 * 12 + 4)), little = !big;
  view.setUint16(0, big ? 0x4d4d : 0x4949); view.setUint16(2, magic, little); view.setUint32(4, 8, little);
  view.setUint16(8, 2, little);
  view.setUint16(10, 0x10f, little); view.setUint16(12, 2, little); view.setUint32(14, 4, little);
  view.setUint16(22, 0x112, little); view.setUint16(24, 3, little); view.setUint32(26, 1, little); view.setUint16(30, orientation, little);
  return new Uint8Array(view.buffer);
};
const at = (offset: number, bytes: Uint8Array) => { const out = new Uint8Array(offset + bytes.length + 64); out.set(bytes, offset); return out; };

describe('orientation recorded by the camera', () => {
  it('is read from every TIFF variant, wherever the container puts it', () => {
    expect(tiffOrientation(tiff(8))).toBe(8);
    expect(tiffOrientation(tiff(6, { big: true }))).toBe(6);
    for (const magic of [0x4f52, 0x5352, 0x55]) expect(tiffOrientation(tiff(6, { magic }))).toBe(6); // ORF and RW2 headers
    expect(tiffOrientation(at(180, tiff(3)))).toBe(3); // a TIFF block inside another container (CR3)
  });
  it('ignores damaged or missing data', () => {
    expect(tiffOrientation(new Uint8Array(0))).toBeUndefined();
    expect(tiffOrientation(tiff(0))).toBeUndefined(); expect(tiffOrientation(tiff(9))).toBeUndefined();
    expect(tiffOrientation(tiff(8).slice(0, 20))).toBeUndefined();
  });
});

describe('turn still missing in the embedded preview', () => {
  it('turns a preview that lies on its side', () => {
    expect(missingTurn(8, undefined, 6000, 4000)).toBe(8);
    expect(missingTurn(6, 1, 6000, 4000)).toBe(6); // tagged as upright, but the picture is not
  });
  it('never turns twice', () => {
    expect(missingTurn(8, 8, 4000, 6000)).toBe(1); // the browser has already followed the tag
    expect(missingTurn(6, undefined, 4000, 6000)).toBe(1); // stored upright
    expect(missingTurn(3, 3, 6000, 4000)).toBe(1);
    expect(missingTurn(undefined, undefined, 6000, 4000)).toBe(1); expect(missingTurn(1, undefined, 6000, 4000)).toBe(1);
  });
  it('turns upside-down previews only without their own tag', () => expect(missingTurn(3, undefined, 6000, 4000)).toBe(3));
  it('puts every corner where the orientation says', () => {
    const place = (orientation: number, x: number, y: number) => { const [a, b, c, d, e, f] = turnMatrix(orientation, 60, 40); return [a * x + c * y + e, b * x + d * y + f]; };
    expect(place(1, 0, 0)).toEqual([0, 0]);
    expect(place(3, 0, 0)).toEqual([60, 40]);
    expect(place(6, 0, 0)).toEqual([40, 0]);   // turned clockwise: top left goes to top right
    expect(place(6, 60, 40)).toEqual([0, 60]);
    expect(place(8, 0, 0)).toEqual([0, 60]);   // counter-clockwise: top left goes to bottom left
    expect(place(8, 60, 40)).toEqual([40, 0]);
  });
});
