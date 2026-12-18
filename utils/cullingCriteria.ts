// Selection criteria: what a photographer weighs besides pure sharpness. Own
// implementations of ideas from the photo-quality literature — subject/background
// separation and lighting (Luo & Tang 2008), simplicity and edge spread (Ke et al.
// 2006), colourfulness (Hasler & Süsstrunk 2003), explicit skin rule (Kovač et al.
// 2003). Each criterion alone is weak; the personal profile (cullingProfile) learns
// how much each one counts for one photographer.

import { selectRank } from './cullingStatistics';
import type { PixelSource } from './cullingAnalyze';

export const CRITERIA = [
  'subjectSharpness', 'clarity', 'lightContrast', 'backgroundHues', 'edgeSpread', 'subjectArea', 'subjectX', 'subjectY',
  'thirdsDistance', 'subjectAtBorder', 'tilt', 'colourfulness', 'hueEntropy', 'saturation', 'brightness', 'shadows',
  'highlights', 'clippedHighlights', 'clippedShadows', 'noise', 'skin', 'skinInSubject', 'skinPatches', 'skinHeight', 'figures',
] as const;
export type Criterion = typeof CRITERIA[number];
export const CRITERIA_VERSION = 1 as const;

const W = 768, H = 512, MASK = 0.45;

type Preview = { data: Uint8ClampedArray; width: number; height: number };
/** Fixed preview dimensions keep the criteria independent of pixel count. */
function preview(source: PixelSource, existing?: Preview): Float32Array[] {
  const rgba = existing?.width === W && existing.height === H
    ? existing.data : source.read(0, 0, source.width, source.height, W, H);
  const r = new Float32Array(W * H), g = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { r[i] = rgba[i * 4]; g[i] = rgba[i * 4 + 1]; b[i] = rgba[i * 4 + 2]; }
  return [r, g, b];
}

function boxBlur(v: Float32Array, radius: number): Float32Array {
  const tmp = new Float32Array(v.length), out = new Float32Array(v.length);
  for (let y = 0; y < H; y++) {
    let s = 0, n = 0;
    for (let x = -radius; x < W + radius; x++) {
      if (x + radius < W) { s += v[y * W + x + radius]; n++; }
      if (x - radius - 1 >= 0) { s -= v[y * W + x - radius - 1]; n--; }
      if (x >= 0 && x < W) tmp[y * W + x] = s / n;
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let y = -radius; y < H + radius; y++) {
      if (y + radius < H) { s += tmp[(y + radius) * W + x]; n++; }
      if (y - radius - 1 >= 0) { s -= tmp[(y - radius - 1) * W + x]; n--; }
      if (y >= 0 && y < H) out[y * W + x] = s / n;
    }
  }
  return out;
}

/** 4-connected components of a mask; returns labels (0 = background) and pixel counts per label. */
function components(mask: Uint8Array): { labels: Int32Array; sizes: number[]; boxes: number[][] } {
  const labels = new Int32Array(mask.length), sizes = [0], boxes: number[][] = [[]], stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = sizes.length; let size = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    labels[start] = id; stack.push(start);
    while (stack.length) {
      const p = stack.pop()!, x = p % W, y = (p - x) / W; size++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
        if (q >= 0 && mask[q] && !labels[q]) { labels[q] = id; stack.push(q); }
      }
    }
    sizes.push(size); boxes.push([x0, y0, x1, y1]);
  }
  return { labels, sizes, boxes };
}

function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, max ? d / max : 0, max];
}

export function measureCriteria(source: PixelSource, existing?: Preview): Record<Criterion, number> {
  const [r, g, b] = preview(source, existing), n = W * H;
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = 0.2126 * r[i] + 0.7152 * g[i] + 0.0722 * b[i];
  // Detail energy: Laplacian of a lightly smoothed luminance, averaged over the
  // scale of a body part. The in-focus subject is where it peaks.
  const smooth = boxBlur(L, 1), lap = new Float32Array(n);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x;
    lap[p] = Math.abs(4 * smooth[p] - smooth[p - 1] - smooth[p + 1] - smooth[p - W] - smooth[p + W]);
  }
  // Keep the spatial arrays intact for the masks. Reuse one scratch buffer
  // across all six ranks, including the three luminance percentiles.
  const scratch = new Float32Array(n);
  const percentile = (q: number) => selectRank(scratch, Math.floor(q * n));
  scratch.set(lap);
  const noise = percentile(0.5) * 1.48;
  const subjectSharpness = percentile(0.995) / (noise + 1);
  const energy = boxBlur(lap, 12);
  scratch.set(energy);
  const peak = percentile(0.99) + 1e-3, mask = new Uint8Array(n);
  let maskArea = 0;
  for (let i = 0; i < n; i++) if (energy[i] >= MASK * peak) { mask[i] = 1; maskArea++; }
  const { labels, sizes, boxes } = components(mask);
  let main = 0;
  for (let id = 1; id < sizes.length; id++) if (sizes[id] > (sizes[main] ?? 0)) main = id;
  let sx = 0, sy = 0, sl = 0, bl = 0, bn = 0, lapIn = 0, lapAll = 0;
  for (let i = 0; i < n; i++) {
    lapAll += lap[i];
    if (mask[i]) lapIn += lap[i]; else { bl += L[i]; bn++; }
    if (main && labels[i] === main) { sx += i % W; sy += Math.floor(i / W); sl += L[i]; }
  }
  const area = main ? sizes[main] : 0;
  const cx = area ? sx / area / W : 0.5, cy = area ? sy / area / H : 0.5;
  const box = main ? boxes[main] : [0, 0, W - 1, H - 1];
  let thirds = Infinity;
  for (const tx of [1 / 3, 2 / 3]) for (const ty of [1 / 3, 2 / 3]) thirds = Math.min(thirds, Math.hypot(cx - tx, cy - ty));
  // Colour, skin (explicit RGB rule) and background hue count.
  const hueBins = new Float64Array(20), allHues = new Float64Array(18), skin = new Uint8Array(n);
  let sat = 0, skinCount = 0, skinInSubject = 0, rg = 0, yb = 0, rg2 = 0, yb2 = 0, hi = 0, lo = 0, coloured = 0;
  for (let i = 0; i < n; i++) {
    const R = r[i], G = g[i], B = b[i], [h, s, v] = hsv(R, G, B);
    sat += s;
    if (s > 0.16) { allHues[Math.min(17, Math.floor(h / 20))]++; coloured++; }
    if (!mask[i] && s > 0.2 && v > 40 && v < 240) hueBins[Math.min(19, Math.floor(h / 18))]++;
    const a = R - G, c = 0.5 * (R + G) - B; rg += a; yb += c; rg2 += a * a; yb2 += c * c;
    if (L[i] > 250) hi++; if (L[i] < 5) lo++;
    if (R > 95 && G > 40 && B > 20 && Math.max(R, G, B) - Math.min(R, G, B) > 15 && Math.abs(R - G) > 15 && R > G && R > B) {
      skin[i] = 1; skinCount++; if (main && labels[i] === main) skinInSubject++;
    }
  }
  const binPeak = Math.max(...hueBins);
  const backgroundHues = binPeak ? hueBins.filter(v => v > 0.05 * binPeak).length : 0;
  let hueEntropy = 0;
  for (const v of allHues) if (v > 0) { const p = v / coloured; hueEntropy -= p * Math.log(p); }
  const mrg = rg / n, myb = yb / n;
  const colourfulness = Math.hypot(Math.sqrt(Math.max(0, rg2 / n - mrg * mrg)), Math.sqrt(Math.max(0, yb2 / n - myb * myb))) + 0.3 * Math.hypot(mrg, myb);
  const skinParts = components(skin);
  let skinPatches = 0, skinRows = 0;
  for (let id = 1; id < skinParts.sizes.length; id++) if (skinParts.sizes[id] >= 60) skinPatches++;
  for (let i = 0; i < n; i++) if (skin[i]) skinRows += Math.floor(i / W);
  // Upright sharp shapes: people standing or running.
  let figures = 0;
  for (let id = 1; id < sizes.length; id++) {
    const [x0, y0, x1, y1] = boxes[id], h = y1 - y0 + 1, w = x1 - x0 + 1;
    if (h >= 40 && h >= 1.4 * w) figures++;
  }
  // Ke et al.: the box holding 96 % of the detail energy; small means a simple picture.
  const colSum = new Float64Array(W), rowSum = new Float64Array(H);
  for (let i = 0; i < n; i++) { colSum[i % W] += lap[i]; rowSum[Math.floor(i / W)] += lap[i]; }
  const span = (sums: Float64Array) => {
    let acc = 0, lowIndex = 0, highIndex = sums.length - 1; const total = sums.reduce((s, v) => s + v, 0) || 1;
    for (let i = 0; i < sums.length; i++) { acc += sums[i]; if (acc / total < 0.02) lowIndex = i; if (acc / total < 0.98) highIndex = i; }
    return (highIndex - lowIndex) / sums.length;
  };
  // Tilt: the strongest straight structure should sit level or upright.
  const orient = new Float64Array(180);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x, gx = smooth[p + 1] - smooth[p - 1], gy = smooth[p + W] - smooth[p - W], m = Math.hypot(gx, gy);
    if (m > 24) orient[Math.floor(((Math.atan2(gy, gx) * 180 / Math.PI) + 180) % 180)] += m;
  }
  let dominant = 0;
  for (let a = 0; a < 180; a++) if (orient[a] > orient[dominant]) dominant = a;
  const tilt = Math.min(dominant % 90, 90 - dominant % 90);
  scratch.set(L);
  return {
    subjectSharpness,
    clarity: lapAll ? lapIn / lapAll / Math.max(maskArea / n, 1e-3) : 0,
    lightContrast: area && bn ? Math.abs(sl / area - bl / bn) : 0,
    backgroundHues, edgeSpread: span(colSum) * span(rowSum),
    subjectArea: area / n, subjectX: cx, subjectY: cy, thirdsDistance: thirds,
    subjectAtBorder: ((box[0] <= 1 ? 1 : 0) + (box[2] >= W - 2 ? 1 : 0) + (box[1] <= 1 ? 1 : 0) + (box[3] >= H - 2 ? 1 : 0)) / 4,
    tilt, colourfulness, hueEntropy, saturation: sat / n, brightness: percentile(0.5),
    shadows: percentile(0.05), highlights: percentile(0.95), clippedHighlights: hi / n, clippedShadows: lo / n, noise,
    skin: skinCount / n, skinInSubject: area ? skinInSubject / area : 0, skinPatches, skinHeight: skinCount ? skinRows / skinCount / H : -1,
    figures,
  };
}
