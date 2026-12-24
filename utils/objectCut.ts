// Obrys objektu uvnitř hrubého rámu, bez modelu.
//
// Výřez kolem rámu se rozloží na dílky (regionSelect). Jak vypadá pozadí, ukáže
// pás za rámem; každý dílek uvnitř se porovnává hlavně s pozadím ve své blízkosti,
// protože nad hráčem bývají stromy a pod ním tráva. Hranice pak vede tam, kde je
// přechod nejsilnější (minimální řez grafem), a z výsledku se vzor objektu
// i pozadí několikrát zpřesní.

import { fillRegionHoles, type RegionMap } from './regionSelect';

export interface Frame { left: number; top: number; right: number; bottom: number }

const ROUNDS = 6;
/** Šířka barevného jádra (OKLab ×100): jak podobný odstín se ještě počítá za tentýž. */
const COLOR_SIGMA = 4.5;
const SMOOTHNESS = 3;
/** Jak moc rozdíl ostrosti odlišuje objekt od pozadí. */
const FOCUS_WEIGHT = 25;
/** Dílek pod tahem je jistý vzor, váží víc než odhadnuté. */
const HINT_WEIGHT = 8;
/** Pod tímto dílem obvyklé podobnosti je barva pro pozadí cizí. */
const OUTLANDISH = 0.25;
/** Jak vzdálenou barvu (OKLab ×100) ještě tah vezme s sebou. */
const STROKE_REACH = 11;
/** Dílek, který má objekt ze tří nebo ze všech čtyř stran, k němu nejspíš patří (tmavý dres mezi číslem, rukávy a trenkami). */
const ENCLOSED = [0, 0, 0, 0.8, 1.6];
/** Oddělené kusy (míč u nohy, ruka za tělem) zůstanou, když nejsou jen drobek. */
const KEEP_PART = 0.04;

/** Minimální řez: Dinicův algoritmus na malém grafu dílků. */
class Cut {
  private head: Int32Array;
  private next: number[] = [];
  private to: number[] = [];
  private cap: number[] = [];
  private level: Int32Array;
  private iter: Int32Array;
  constructor(n: number) {
    this.head = new Int32Array(n).fill(-1);
    this.level = new Int32Array(n);
    this.iter = new Int32Array(n);
  }
  edge(a: number, b: number, ab: number, ba: number) {
    this.to.push(b); this.cap.push(ab); this.next.push(this.head[a]); this.head[a] = this.to.length - 1;
    this.to.push(a); this.cap.push(ba); this.next.push(this.head[b]); this.head[b] = this.to.length - 1;
  }
  private levels(source: number) {
    this.level.fill(-1);
    this.level[source] = 0;
    const queue = [source];
    for (let i = 0; i < queue.length; i++) {
      for (let e = this.head[queue[i]]; e >= 0; e = this.next[e]) {
        if (this.cap[e] <= 1e-6 || this.level[this.to[e]] >= 0) continue;
        this.level[this.to[e]] = this.level[queue[i]] + 1;
        queue.push(this.to[e]);
      }
    }
  }
  private push(v: number, sink: number, flow: number): number {
    if (v === sink) return flow;
    for (; this.iter[v] >= 0; this.iter[v] = this.next[this.iter[v]]) {
      const e = this.iter[v], u = this.to[e];
      if (this.cap[e] <= 1e-6 || this.level[u] !== this.level[v] + 1) continue;
      const pushed = this.push(u, sink, Math.min(flow, this.cap[e]));
      if (pushed > 0) { this.cap[e] -= pushed; this.cap[e ^ 1] += pushed; return pushed; }
    }
    return 0;
  }
  /** 1 = vrchol na straně zdroje. */
  run(source: number, sink: number): Uint8Array {
    for (;;) {
      this.levels(source);
      if (this.level[sink] < 0) break;
      this.iter.set(this.head);
      while (this.push(source, sink, Infinity) > 0);
    }
    return Uint8Array.from(this.level, l => (l >= 0 ? 1 : 0));
  }
}

/** Opravy tahem: pixely, které k objektu jistě patří (1) nebo jistě nepatří (2). */
export type Hints = Uint8Array;

function blurLuma(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const mid = new Float32Array(src.length), out = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      mid[y * w + x] = sum / n;
      sum += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += mid[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n;
      sum += mid[Math.min(h - 1, y + r + 1) * w + x] - mid[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/**
 * Ostrost dílků: poměr jemné a hrubší kresby v okolí. Hlavní objekt bývá ostrý
 * a dav za ním rozmazaný, i když mají stejné barvy. Hladké plochy o ostrosti
 * nic neříkají, proto se vrací i jistota 0–1.
 */
export function regionFocus(rgba: ArrayLike<number>, map: RegionMap): { value: Float32Array; trust: Float32Array } {
  const { w, h, labels, count, sizes } = map, n = w * h;
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) light[i] = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
  const fine = blurLuma(light, w, h, 1), coarse = blurLuma(fine, w, h, 3);
  const high = new Float32Array(n), low = new Float32Array(n);
  for (let i = 0; i < n; i++) { high[i] = (light[i] - fine[i]) ** 2; low[i] = (fine[i] - coarse[i]) ** 2; }
  const nearHigh = blurLuma(high, w, h, 5), nearLow = blurLuma(low, w, h, 5);
  const value = new Float32Array(count), trust = new Float32Array(count);
  for (let i = 0; i < n; i++) { value[labels[i]] += nearHigh[i]; trust[labels[i]] += nearLow[i]; }
  for (let r = 0; r < count; r++) {
    const fineEnergy = value[r] / sizes[r], coarseEnergy = trust[r] / sizes[r];
    value[r] = 0.5 * Math.log((fineEnergy + 0.5) / (coarseEnergy + 0.5));
    trust[r] = coarseEnergy / (coarseEnergy + 20);
  }
  return { value, trust };
}

/**
 * Změny proti předchozímu výběru platí jen v souvislých místech, kterých se dotkl
 * tah, a jen v barvách, které pod ním byly: tah po stehně nepřibere reklamu za ním.
 */
function keepElsewhere(map: RegionMap, picked: Uint8Array, previous: Uint8Array, forced: Uint8Array) {
  const near: number[][] = Array.from({ length: map.count }, () => []);
  for (let e = 0; e < map.edgeA.length; e++) {
    const a = map.edgeA[e], b = map.edgeB[e];
    if (picked[a] !== previous[a] && picked[b] !== previous[b] && picked[a] === picked[b]) { near[a].push(b); near[b].push(a); }
  }
  const accepted = new Uint8Array(map.count), queue: number[] = [];
  for (let r = 0; r < map.count; r++) if (forced[r] && picked[r] !== previous[r]) { accepted[r] = 1; queue.push(r); }
  const stroke = queue.slice(), { mean } = map;
  const alike = (q: number) => stroke.some(r => {
    const dl = mean[r * 3] - mean[q * 3], da = mean[r * 3 + 1] - mean[q * 3 + 1], db = mean[r * 3 + 2] - mean[q * 3 + 2];
    return 0.6 * dl * dl + 1.6 * (da * da + db * db) < STROKE_REACH ** 2;
  });
  for (let i = 0; i < queue.length; i++) for (const q of near[queue[i]]) if (!accepted[q] && alike(q)) { accepted[q] = 1; queue.push(q); }
  for (let r = 0; r < map.count; r++) if (!accepted[r]) picked[r] = previous[r];
}

/** Z kolika stran (vlevo, vpravo, nahoře, dole) má dílek objekt. */
function enclosure(map: RegionMap, nodes: number[], inside: Uint8Array): Uint8Array {
  const { w, h, labels, center } = map;
  const picked = new Uint8Array(map.count);
  nodes.forEach((r, i) => { picked[r] = inside[i]; });
  const left = new Int32Array(h).fill(w), right = new Int32Array(h).fill(-1), top = new Int32Array(w).fill(h), bottom = new Int32Array(w).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (picked[labels[y * w + x]]) {
    if (x < left[y]) left[y] = x;
    if (x > right[y]) right[y] = x;
    if (y < top[x]) top[x] = y;
    if (y > bottom[x]) bottom[x] = y;
  }
  return Uint8Array.from(nodes, r => {
    const x = Math.round(center[r * 2]), y = Math.round(center[r * 2 + 1]);
    return +(left[y] < x) + +(right[y] > x) + +(top[x] < y) + +(bottom[x] > y);
  });
}

/**
 * Dílky objektu v rámu (souřadnice mapy dílků); null, když rám žádný neobsahuje.
 * S `previous` jde o opravu tahem: výsledek se změní jen v místech souvisejících
 * s tahem, zbytek výběru zůstane, jak ho uživatel viděl.
 */
export function cutObject(map: RegionMap, frame: Frame, focus?: { value: Float32Array; trust: Float32Array }, hints?: Hints, previous?: Uint8Array | null): Uint8Array | null {
  const { mean, sizes, center, count } = map;
  const forced = new Uint8Array(count);
  if (hints) for (let i = 0; i < hints.length; i++) if (hints[i]) forced[map.labels[i]] = hints[i];
  const width = frame.right - frame.left, height = frame.bottom - frame.top;
  const nodes: number[] = [], outside: number[] = [];
  const index = new Int32Array(count).fill(-1);
  for (let r = 0; r < count; r++) {
    const x = center[r * 2], y = center[r * 2 + 1];
    if (forced[r] === 1 || (x > frame.left && x < frame.right && y > frame.top && y < frame.bottom)) { index[r] = nodes.length; nodes.push(r); }
    else outside.push(r);
  }
  if (nodes.length < 4 || outside.length < 4) return null;

  // Podobnost barvy se sčítá jen přes blízké dílky; dosah je polovina rámu.
  const reach = 2 * (0.3 * Math.max(width, height)) ** 2;
  const near = (r: number, q: number, spatial: boolean) => {
    const dl = mean[r * 3] - mean[q * 3], da = mean[r * 3 + 1] - mean[q * 3 + 1], db = mean[r * 3 + 2] - mean[q * 3 + 2];
    // Stínování mění jas víc než odstín, proto má jas menší váhu.
    let color = Math.exp(-(0.6 * dl * dl + 1.6 * (da * da + db * db)) / (2 * COLOR_SIGMA * COLOR_SIGMA));
    if (focus) color *= Math.exp(-FOCUS_WEIGHT * focus.trust[r] * focus.trust[q] * (focus.value[r] - focus.value[q]) ** 2);
    const dx = center[r * 2] - center[q * 2], dy = center[r * 2 + 1] - center[q * 2 + 1];
    const weight = sizes[q] * (forced[q] ? HINT_WEIGHT : 1) * (spatial ? Math.exp(-(dx * dx + dy * dy) / reach) : 1);
    return [color * weight, weight];
  };
  const density = (r: number, set: number[], spatial: boolean) => {
    let sum = 0, total = 0;
    for (const q of set) {
      if (q === r) continue; // jinak by každý dílek hlasoval sám pro sebe
      const [c, w] = near(r, q, spatial);
      sum += c; total += w;
    }
    return total ? sum / total : 0;
  };

  let step = 0, length = 0;
  const edges: number[] = [];
  for (let e = 0; e < map.edgeA.length; e++) {
    if (index[map.edgeA[e]] < 0 && index[map.edgeB[e]] < 0) continue;
    edges.push(e);
    step += map.edgeW[e] * map.edgeLength[e];
    length += map.edgeLength[e];
  }
  step /= length || 1;

  // Začátek: objekt je to, co se nejméně podobá pozadí za rámem.
  const outsideMatch = nodes.map(r => density(r, outside, true));
  // Těsný rámeček objekt vyplní skoro celý, proto nestačí vzít nejméně podobnou
  // polovinu: patří sem vše, co je pozadí cizí proti tomu, jak si je podobné samo.
  const sample = outside.filter((_, i) => i % Math.ceil(outside.length / 200) === 0).map(r => density(r, outside, true)).sort((a, b) => a - b);
  const threshold = Math.max([...outsideMatch].sort((a, b) => a - b)[Math.floor(nodes.length * 0.5)], OUTLANDISH * sample[Math.floor(sample.length / 2)]);
  let inside = previous ? Uint8Array.from(nodes, r => forced[r] ? +(forced[r] === 1) : previous[r]) : Uint8Array.from(outsideMatch, (m, i) => (forced[nodes[i]] ? (forced[nodes[i]] === 1 ? 1 : 0) : m <= threshold ? 1 : 0));
  const source = nodes.length, sink = source + 1;
  const cx = (frame.left + frame.right) / 2, cy = (frame.top + frame.bottom) / 2;

  for (let round = 0; round < ROUNDS; round++) {
    const object = nodes.filter((_, i) => inside[i]);
    if (!object.length) return null;
    const ground = outside.concat(nodes.filter((_, i) => !inside[i]));
    const cut = new Cut(nodes.length + 2);
    const enclosed = round ? enclosure(map, nodes, inside) : null;
    nodes.forEach((r, i) => {
      if (forced[r] === 1) { cut.edge(source, i, 1e9, 0); return; }
      if (forced[r] === 2) { cut.edge(i, sink, 1e9, 0); return; }
      const own = density(r, object, true) + 2e-3, other = density(r, ground, true) + 2e-3;
      // Slabá nápověda: u hrany rámu bývá pozadí, uprostřed objekt.
      const dx = (center[r * 2] - cx) / (width / 2), dy = (center[r * 2 + 1] - cy) / (height / 2);
      const prior = 0.5 - 0.9 * Math.max(Math.abs(dx), Math.abs(dy)) ** 2 + (enclosed ? ENCLOSED[enclosed[i]] : 0);
      const lean = (Math.max(-3, Math.min(3, Math.log(own / other))) + prior) * Math.sqrt(sizes[r]);
      if (lean > 0) cut.edge(source, i, lean, 0);
      else cut.edge(i, sink, -lean, 0);
    });
    for (const e of edges) {
      const a = index[map.edgeA[e]], b = index[map.edgeB[e]];
      const weight = SMOOTHNESS * Math.sqrt(map.edgeLength[e]) * Math.exp(-map.edgeW[e] / step);
      if (a >= 0 && b >= 0) cut.edge(a, b, weight, weight);
      else cut.edge(a >= 0 ? a : b, sink, weight, 0); // za rámem je vždy pozadí
    }
    const side = cut.run(source, sink).subarray(0, nodes.length);
    if (side.every((v, i) => v === inside[i])) break;
    inside = Uint8Array.from(side);
  }

  // Souvislé kusy: největší zůstává, drobky se zahodí.
  const picked = new Uint8Array(count);
  nodes.forEach((r, i) => { picked[r] = inside[i]; });
  if (previous) keepElsewhere(map, picked, previous, forced);
  const links: number[][] = Array.from({ length: count }, () => []);
  for (const e of edges) {
    const a = map.edgeA[e], b = map.edgeB[e];
    if (picked[a] && picked[b]) { links[a].push(b); links[b].push(a); }
  }
  const seen = new Uint8Array(count);
  const parts: { members: number[]; area: number }[] = [];
  for (const start of nodes) {
    if (!picked[start] || seen[start]) continue;
    const members = [start];
    seen[start] = 1;
    let area = 0;
    for (let i = 0; i < members.length; i++) {
      area += sizes[members[i]];
      for (const q of links[members[i]]) if (!seen[q]) { seen[q] = 1; members.push(q); }
    }
    parts.push({ members, area });
  }
  const largest = Math.max(0, ...parts.map(p => p.area));
  if (largest < width * height * 0.02) return null;
  const result = new Uint8Array(count);
  for (const part of parts) if (part.area >= largest * KEEP_PART || part.members.some(r => forced[r] === 1)) for (const r of part.members) result[r] = 1;
  fillRegionHoles(map, result);
  for (let r = 0; r < count; r++) if (forced[r] === 2) result[r] = 0;
  return result;
}
