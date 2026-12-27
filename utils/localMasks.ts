import { toDisplay, toLinear } from './rawTone';

type Point = { x: number; y: number };
export interface LocalMask {
  kind: 'brush' | 'radial' | 'linear';
  paths: Point[][];
  radius: number;
  feather: number;
  exposure: number;
  saturation: number;
  temperature: number;
  sharpness?: number;
}

/** Coordinates relative to the output crop. A brush stroke is a chain of soft capsules. */
export function maskWeights(mask: LocalMask, width: number, height: number, top = 0, rows = height) {
  const weights = new Uint8ClampedArray(width * rows);
  const radius = Math.max(1, mask.radius * Math.min(width, height) / 100);
  const brush = mask.kind === 'brush';
  const linear = mask.kind === 'linear';
  const edge = Math.max(.001, mask.feather / 100);
  for (const path of mask.paths) {
    for (let k = 0; k < path.length; k++) {
      const start = path[Math.max(0, k - 1)], end = path[k];
      const x = start.x * width, y = start.y * height;
      const dx = end.x * width - x, dy = end.y * height - y;
      const len = dx * dx + dy * dy;
      if (!brush && !len) continue;
      const r = brush ? radius : Math.sqrt(len);
      const left = linear ? 0 : Math.max(0, Math.floor(x + Math.min(dx, 0) - r));
      const right = linear ? width : Math.min(width, Math.ceil(x + Math.max(dx, 0) + r));
      const from = linear ? top : Math.max(top, Math.floor(y + Math.min(dy, 0) - r));
      const to = linear ? top + rows : Math.min(top + rows, Math.ceil(y + Math.max(dy, 0) + r));
      for (let v = from; v < to; v++) for (let u = left; u < right; u++) {
        const a = u + .5 - x, b = v + .5 - y;
        const t = len ? Math.max(0, Math.min(1, (a * dx + b * dy) / len)) : 0;
        const gap = brush ? Math.sqrt((a - dx*t)**2 + (b - dy*t)**2) : Math.sqrt(a*a + b*b);
        const weight = linear ? 1 - t : Math.min(1, (1 - gap / r) / edge);
        const i = (v - top) * width + u;
        if (weight > 0) weights[i] = Math.max(weights[i], 255 * weight);
      }
    }
  }
  return weights;
}

export function applyMasks(data: Uint8ClampedArray | Float32Array, width: number, height: number, masks: LocalMask[] = [], top = 0) {
  const source = masks.some(mask => mask.sharpness) ? data.slice() : null;
  const stride = width*4;
  for (const mask of masks) {
    const weights = maskWeights(mask, width, height, top, data.length / 4 / width);
    const gain = 2 ** mask.exposure;
    for (let p = 0; p < weights.length; p++) {
      if (!weights[p]) continue;
      const amount = weights[p] / 255, i = p * 4;
      const l = data[i] * .2126 + data[i+1] * .7152 + data[i+2] * .0722;
      for (let c = 0; c < 3; c++) {
        const value = data[i+c];
        let adjusted = value + (value-l) * mask.saturation / 100;
        if (gain !== 1) adjusted = 255 * toDisplay(gain * toLinear(Math.max(0, adjusted/255)));
        if (source && mask.sharpness && i >= stride && i < data.length-stride && p%width > 0 && p%width < width-1) {
          const j = i+c;
          adjusted += (4*source[j] - source[j-4] - source[j+4] - source[j-stride] - source[j+stride]) * mask.sharpness/400;
        }
        const target = adjusted + (1-c) * mask.temperature * .45;
        data[i+c] = value + amount * (target - value);
      }
    }
  }
}
