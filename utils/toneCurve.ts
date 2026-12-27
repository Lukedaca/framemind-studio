// Tone sliders of the editor, shared by the preview and the export. Every curve is
// continuous and rises everywhere, so no slider cuts shadows to black or tears them apart.

import type { ManualEdits } from '../types';

/** Above this share of full brightness, extra exposure bends towards white instead of being cut. */
const SHOULDER = 0.7;
/** Steps of the contrast table per brightness level. */
const FINE = 4;
/** Lifted shadows keep their colour, but the noise in them is not multiplied without limit. */
const MAX_CHROMA_GAIN = 2;

/** 8-bit value -> value after `brightness` / 100 EV. */
function brightnessTable(brightness: number): Float32Array {
  const gain = 2 ** (brightness / 100), steep = (gain - SHOULDER) / (1 - SHOULDER);
  return Float32Array.from({ length: 256 }, (_, v) => {
    const light = v / 255 * gain;
    if (gain <= 1 || light <= SHOULDER) return light * 255;
    const t = (light - SHOULDER) / (gain - SHOULDER);
    return 255 * (SHOULDER + (1 - SHOULDER) * steep * t / (1 + (steep - 1) * t));
  });
}

/** Luminance -> luminance: steeper or flatter around the middle, black and white stay. */
function contrastTable(contrast: number): Float32Array {
  const power = 2 ** (contrast / 40);
  return Float32Array.from({ length: 255 * FINE + 1 }, (_, i) => {
    const t = i / (255 * FINE), low = t ** power;
    return 255 * low / (low + (1 - t) ** power);
  });
}

const read = (table: Float32Array, value: number) => {
  const at = Math.min(255, value) * FINE, k = Math.min(255 * FINE - 1, Math.floor(at));
  return table[k] + (table[k + 1] - table[k]) * (at - k);
};

function interpolate(table: Float32Array, value: number) {
  const v = Math.max(0, Math.min(255, value));
  const i = Math.min(254, Math.floor(v));
  return table[i] + (table[i+1] - table[i]) * (v-i);
}

export function applyTone(data: Uint8ClampedArray | Float32Array, edits: ManualEdits): void {
  const bright = edits.brightness !== 0 ? brightnessTable(edits.brightness) : null;
  const curve = edits.contrast !== 0 ? contrastTable(edits.contrast) : null;
  const saturationScale = 1 + edits.saturation / 100, vibranceScale = 1 + edits.vibrance / 100;
  const shadowLift = edits.shadows * 0.8, highlightRec = -(edits.highlights * 0.8);

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    if (bright) {
      if (data instanceof Float32Array) {
        r = interpolate(bright, r); g = interpolate(bright, g); b = interpolate(bright, b);
      } else { r = bright[r]; g = bright[g]; b = bright[b]; }
    }
    let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    if (curve && lum > 0) {
      const top = Math.max(r, g, b), next = read(curve, lum);
      if (edits.contrast > 0) {
        // One factor for all channels keeps hue and saturation; the strongest channel limits it, so none is cut at white.
        const factor = Math.min(next / lum, read(curve, top) / top);
        r *= factor; g *= factor; b *= factor;
        lum *= factor;
      } else {
        // Flattening lifts shadows a lot; bounded chroma keeps their noise from turning into coloured dots.
        let chroma = Math.min(MAX_CHROMA_GAIN, next / lum);
        if (top > lum) chroma = Math.max(0, Math.min(chroma, (read(curve, top) - next) / (top - lum)));
        r = next + (r - lum) * chroma;
        g = next + (g - lum) * chroma;
        b = next + (b - lum) * chroma;
        lum = next;
      }
    }

    if (shadowLift !== 0 || highlightRec !== 0) {
      const t = lum / 255, shift = shadowLift * (1 - t) * (1 - t) + highlightRec * t * t;
      r += shift; g += shift; b += shift;
    }

    if (edits.saturation !== 0 || edits.vibrance !== 0) {
      lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const max = Math.max(r, g, b), currentSat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
      const mult = saturationScale + (vibranceScale - 1) * (1 - currentSat);
      r = lum + (r - lum) * mult;
      g = lum + (g - lum) * mult;
      b = lum + (b - lum) * mult;
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}
