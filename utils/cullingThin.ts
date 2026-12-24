// Thins a shoot down to the share the photographer wants to go through. Defects alone
// remove only a few percent; the rest of the work is repetition, so of the two closest
// frames (time against the pace of the shoot, picture similarity) the weaker one goes,
// again and again until the wanted number stays. Distant moments therefore keep a frame.

export interface ThinItem {
  /** Capture time in ms; when any frame lacks it, the order of the files is used. */
  time?: number;
  /** Combined quality, comparable within the shoot (standardized). */
  quality: number;
  /** Small luminance picture of the frame. */
  luma?: ArrayLike<number>;
  /** Decided by hand or part of a stack: never removed. */
  locked?: boolean;
}

/** Below this size going through the set by eye is faster than any suggestion. */
export const MIN_THIN_PHOTOS = 12;
const QUALITY_WEIGHT = 0.3, SIDE = 16;

/** Mean and deviation removed, so a change of exposure is not a change of the picture. */
function normalize(luma: ArrayLike<number> | undefined): Float32Array | null {
  const side = luma ? Math.sqrt(luma.length) : 0, step = side / SIDE;
  if (!luma || !Number.isInteger(step) || step < 1) return null;
  const out = new Float32Array(SIDE * SIDE);
  for (let i = 0; i < luma.length; i++) out[Math.floor(Math.floor(i / side) / step) * SIDE + Math.floor((i % side) / step)] += luma[i];
  const mean = out.reduce((s, v) => s + v, 0) / out.length;
  const sd = Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0) / out.length) + 1e-6;
  return out.map(v => (v - mean) / sd);
}

/** Standard scores within the shoot; a constant or unknown value says nothing (0). */
export function standardScores(values: number[]): number[] {
  const known = values.filter(Number.isFinite), mean = known.reduce((s, v) => s + v, 0) / (known.length || 1);
  const sd = Math.sqrt(known.reduce((s, v) => s + (v - mean) ** 2, 0) / (known.length || 1));
  return values.map(v => sd > 1e-9 && Number.isFinite(v) ? Math.max(-3, Math.min(3, (v - mean) / sd)) : 0);
}

/** Indices of the frames to leave out so that `count` stay (more when locked frames do not allow it). */
export function thin(items: ThinItem[], count: number): Set<number> {
  const n = items.length, removed = new Set<number>();
  if (n <= Math.max(1, count)) return removed;
  const timed = items.every(item => Number.isFinite(item.time));
  const time = items.map((item, i) => timed ? item.time! / 1000 : i);
  const order = items.map((_, i) => i).sort((a, b) => time[a] - time[b] || a - b);
  const gaps = order.slice(1).map((id, k) => time[id] - time[order[k]]).sort((a, b) => a - b);
  const pace = gaps[gaps.length >> 1] + 1;
  const pictures = items.map(item => normalize(item.luma));
  const distance = (a: number, b: number) => {
    if (items[a].locked && items[b].locked) return Infinity;
    const p = pictures[a], q = pictures[b];
    let unlike = 1;
    if (p && q) { let dot = 0; for (let i = 0; i < p.length; i++) dot += p[i] * q[i]; unlike = 1 - dot / p.length; }
    return Math.log1p((time[b] - time[a]) / pace) + unlike + QUALITY_WEIGHT * Math.min(items[a].quality, items[b].quality);
  };
  const next = new Int32Array(n).map((_, k) => k + 1), previous = new Int32Array(n).map((_, k) => k - 1);
  // cost[k]: distance of the k-th frame in time from the next one that stays.
  const cost = new Float64Array(n).fill(Infinity);
  for (let k = 0; k < n - 1; k++) cost[k] = distance(order[k], order[k + 1]);
  // lean-ctx: linear scan per removal, 5,000 photos take a fraction of a second; use a heap when shoots grow tenfold
  while (n - removed.size > Math.max(1, count)) {
    let k = 0;
    for (let i = 1; i < n; i++) if (cost[i] < cost[k]) k = i;
    if (cost[k] === Infinity) break;
    const m = next[k], a = order[k], b = order[m];
    const out = items[a].locked ? m : items[b].locked ? k : items[a].quality < items[b].quality ? k : m;
    removed.add(order[out]); cost[out] = Infinity;
    const left = previous[out], right = next[out];
    if (left >= 0) { next[left] = right; cost[left] = right < n ? distance(order[left], order[right]) : Infinity; }
    if (right < n) previous[right] = left;
  }
  return removed;
}
