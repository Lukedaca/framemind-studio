// Tone curve of a developed RAW. The decoder returns linear light, so without a curve the
// picture is about 3-4.5 EV too dark. The curve starts from the brightness and contrast of the
// JPEG preview every camera stores in the RAW; it needs no table of cameras or brands.
//
// The preview gives only the shape of the curve, three numbers. Pixels come from the RAW,
// including highlights that are already white in the preview.

/** Display light = gain / (1 + (mid / light) ^ contrast): smooth and rising everywhere. */
export interface RawTone { mid: number; contrast: number; gain: number }

/** Without a readable preview: medians of the curves fitted to photos from two cameras. */
export const DEFAULT_TONE: RawTone = { mid: 0.25, contrast: 1.5, gain: 1.2 };

const SHARES = [0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99, 0.997];

export const toLinear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const toDisplay = (v: number) => v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;

const curve = (light: number, { mid, contrast }: Omit<RawTone, 'gain'>) => light > 0 ? 1 / (1 + (mid / light) ** contrast) : 0;

/** Luminance (0-1, linear) below which the given shares of the picture lie. */
export function lightShares(data: ArrayLike<number>, channels: 3 | 4, linear: (value: number) => number): number[] {
  const pixels = Math.floor(data.length / channels), step = Math.max(1, Math.floor(pixels / 60_000)), light: number[] = [];
  for (let p = 0; p < pixels; p += step) {
    const i = p * channels;
    light.push(0.2126 * linear(data[i]) + 0.7152 * linear(data[i + 1]) + 0.0722 * linear(data[i + 2]));
  }
  light.sort((a, b) => a - b);
  return SHARES.map(share => light[Math.floor(share * (light.length - 1))] ?? 0);
}

/** Brightest level that still holds a picture: 0.1 % of pixels are above it in some channel. */
export function whiteLevel(data: ArrayLike<number>, scale: number): number {
  const pixels = Math.floor(data.length / 3), step = Math.max(1, Math.floor(pixels / 60_000)), top: number[] = [];
  for (let p = 0; p < pixels; p += step) top.push(Math.max(data[p * 3], data[p * 3 + 1], data[p * 3 + 2]));
  top.sort((a, b) => a - b);
  return Math.max(1e-4, (top[Math.floor(0.999 * (top.length - 1))] ?? scale) / scale);
}

/**
 * The curve that brings the light of the RAW to the brightness of the preview. With
 * `white`, that level stays at or below full white, so recovered highlights are not cut.
 */
export function fitTone(raw: number[], preview: number[], white?: number): RawTone {
  const wanted = preview.map(toDisplay);
  let best = DEFAULT_TONE, least = Infinity;
  const attempt = (contrast: number, stop: number) => {
    const mid = 2 ** stop, light = raw.map(v => curve(v, { mid, contrast }));
    const limit = white === undefined ? Infinity : 1 / curve(white, { mid, contrast });
    for (let gain = 0.5; ; gain *= 1.07) {
      const used = Math.min(gain, limit);
      // A picture that says little (a night sky) stays near an ordinary contrast.
      let error = 1e-4 * (contrast - DEFAULT_TONE.contrast) ** 2;
      for (let i = 0; i < light.length; i++) error += (toDisplay(Math.min(1, used * light[i])) - wanted[i]) ** 2 / light.length;
      if (error < least) { least = error; best = { mid, contrast, gain: used }; }
      if (used < gain || gain > 8) break;
    }
  };
  for (let contrast = 1; contrast < 2.5; contrast += 0.2) for (let stop = -7; stop < 1.1; stop += 0.4) attempt(contrast, stop);
  const { contrast, mid } = best, stop = Math.log2(mid);
  for (let c = -4; c <= 4; c++) for (let s = -4; s <= 4; s++) attempt(Math.max(1, contrast + c * 0.04), stop + s * 0.08);
  return best;
}

/** Keep the same curve in the preview and in the full precision output. */
export function displayTable(tone: RawTone, ev: number, white?: number) {
  const table = new Float64Array(65536), exposure = 2 ** ev;
  const gain = white === undefined ? tone.gain : Math.min(tone.gain, 1 / curve(white * exposure, tone));
  for (let v = 0; v < 65536; v++) table[v] = 255 * toDisplay(Math.min(1, gain * curve(v / 65535 * exposure, tone)));
  return table;
}

export function toneTable(tone: RawTone, ev: number, white?: number): Uint8Array {
  return Uint8Array.from(displayTable(tone, ev, white), Math.round);
}
