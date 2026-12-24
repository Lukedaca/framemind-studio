// Chytré laso bez modelu: výběr oblasti kliknutím podle barvy a hran.
//
// Jednou na verzi fotky (worker, ~0,3 s):
// 1. Fotka se zmenší (delší strana REGION_SIDE), převede do OKLab (vnímaná
//    barevná vzdálenost) a lehce rozmaže, aby šum a JPEG nedělaly hrany.
// 2. Rozloží se na ~2000 dílků, které drží pohromadě podobnou barvu a kopírují
//    hrany (k-means v barvě + poloze, každý střed hledá jen ve svém okolí).
// 3. Mezi sousedními dílky se změří, jak silná je jejich společná hranice.
//
// Na každý klik (pár ms):
// 4. Dílky se slučují od nejslabší hranice. Dvě skupiny se spojí, jen když
//    hranice mezi nimi není silnější než rozdíly uvnitř nich + tolerance
//    k / velikost — strukturovaná plocha (dav, tráva) tak drží pohromadě a
//    jednolitá plocha se nerozlije přes výraznou hranu.
// 5. Tolerance k se postupně zvyšuje. Skupina pod kliknutým bodem, kterou
//    pohltí větší až při vysoké toleranci, má silnou hranici = přirozený
//    objekt. Nabídnou se až tři takové (část / objekt / celek).
// 6. Uzavřené díry uvnitř výběru (nápis na dresu, stín) se doplní — pro
//    odstranění objektu je chceme pryč s ním.

export const REGION_SIDE = 1024;

/** Počet dílků, na které se fotka rozloží. */
const SEGMENTS = 2200;
/** Kompaktnost dílků: vyšší = pravidelnější, nižší = víc kopírují hrany. */
const COMPACTNESS = 6;
const KMEANS_ROUNDS = 6;
/** Kolikrát musí být další úroveň větší, aby nabídka nebyla tři skoro stejné výběry. */
const LEVEL_RATIO = 1.6;
/** Výběr větší než tato část fotky se nenabízí. */
const MAX_AREA_SHARE = 0.7;
/**
 * Váha rozdílu struktury v síle hranice. Srovnáno na IMG_7138 (4 vs 10):
 * s 10 se obličej oddělil od davu a triko i bílý dres vybraly celé.
 */
const TEXTURE_WEIGHT = 10;
const TEXTURE_CAP = 6;
/** Síla hranice, kterou oko nerozliší (OKLab ×100). */
const JND = 2;

export interface RegionMap {
  w: number;
  h: number;
  /** Dílek každého pixelu. */
  labels: Int32Array;
  count: number;
  /** Plocha dílku v px. */
  sizes: Float64Array;
  /** Dílek se dotýká okraje fotky. */
  border: Uint8Array;
  /** Průměrná barva (OKLab ×100), tři čísla na dílek. */
  mean: Float64Array;
  /** Těžiště dílku, dvě čísla na dílek. */
  center: Float64Array;
  /** Sousedství seřazená podle síly hranice: a, b, síla. */
  edgeA: Int32Array;
  edgeB: Int32Array;
  edgeW: Float32Array;
  /** Délka společné hranice v px. */
  edgeLength: Float32Array;
}

export interface RegionCandidate {
  /** Kladné uvnitř výběru, záporné mimo (vstup pro hladké zvětšení masky). */
  logits: Float32Array;
  area: number;
  /** Síla hranice výběru (o kolik je silnější než rozdíly uvnitř). */
  stability: number;
}

const toLinear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** RGBA → rozmazaný OKLab ×100 (3 kanály na pixel). */
export function toLab(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const n = w * h;
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) lin[i] = toLinear(i);
  const lab = new Float32Array(n * 3);
  for (let p = 0; p < n; p++) {
    const r = lin[rgba[p * 4]], g = lin[rgba[p * 4 + 1]], b = lin[rgba[p * 4 + 2]];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    lab[p * 3] = 100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s);
    lab[p * 3 + 1] = 100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
    lab[p * 3 + 2] = 100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
  }
  return boxBlur3(lab, w, h);
}

/** Rozmazání 3×3 (dva separabilní průchody) — tlumí šum, hrany nechá. */
function boxBlur3(src: Float32Array, w: number, h: number) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, x - 1), b = Math.min(w - 1, x + 1);
    for (let c = 0; c < 3; c++) {
      tmp[(y * w + x) * 3 + c] = (src[(y * w + a) * 3 + c] + src[(y * w + x) * 3 + c] + src[(y * w + b) * 3 + c]) / 3;
    }
  }
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - 1), b = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      out[(y * w + x) * 3 + c] = (tmp[(a * w + x) * 3 + c] + tmp[(y * w + x) * 3 + c] + tmp[(b * w + x) * 3 + c]) / 3;
    }
  }
  return out;
}

/** Rozklad na dílky: k-means v (barva, poloha), střed hledá jen v okolí 2S × 2S. */
function segment(lab: Float32Array, w: number, h: number) {
  const n = w * h;
  const S = Math.max(4, Math.round(Math.sqrt(n / SEGMENTS)));
  const cols = Math.max(1, Math.round(w / S)), rows = Math.max(1, Math.round(h / S));
  const k = cols * rows;
  const cx = new Float32Array(k), cy = new Float32Array(k);
  const cl = new Float32Array(k), ca = new Float32Array(k), cb = new Float32Array(k);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    cx[i] = Math.min(w - 1, (c + 0.5) * (w / cols));
    cy[i] = Math.min(h - 1, (r + 0.5) * (h / rows));
    const p = Math.floor(cy[i]) * w + Math.floor(cx[i]);
    cl[i] = lab[p * 3]; ca[i] = lab[p * 3 + 1]; cb[i] = lab[p * 3 + 2];
  }
  const label = new Int32Array(n).fill(-1);
  const best = new Float32Array(n);
  const spatial = (COMPACTNESS / S) ** 2;
  const sum = new Float64Array(k * 5);
  const cnt = new Float64Array(k);
  for (let round = 0; round < KMEANS_ROUNDS; round++) {
    best.fill(Infinity);
    for (let i = 0; i < k; i++) {
      const x0 = Math.max(0, Math.floor(cx[i] - S)), x1 = Math.min(w - 1, Math.ceil(cx[i] + S));
      const y0 = Math.max(0, Math.floor(cy[i] - S)), y1 = Math.min(h - 1, Math.ceil(cy[i] + S));
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy[i];
        for (let x = x0; x <= x1; x++) {
          const p = y * w + x;
          const dl = lab[p * 3] - cl[i], da = lab[p * 3 + 1] - ca[i], db = lab[p * 3 + 2] - cb[i];
          const dx = x - cx[i];
          const d = dl * dl + da * da + db * db + (dx * dx + dy * dy) * spatial;
          if (d < best[p]) { best[p] = d; label[p] = i; }
        }
      }
    }
    sum.fill(0); cnt.fill(0);
    for (let p = 0; p < n; p++) {
      const i = label[p];
      if (i < 0) continue;
      const x = p % w;
      sum[i * 5] += x; sum[i * 5 + 1] += (p - x) / w;
      sum[i * 5 + 2] += lab[p * 3]; sum[i * 5 + 3] += lab[p * 3 + 1]; sum[i * 5 + 4] += lab[p * 3 + 2];
      cnt[i]++;
    }
    for (let i = 0; i < k; i++) if (cnt[i]) {
      cx[i] = sum[i * 5] / cnt[i]; cy[i] = sum[i * 5 + 1] / cnt[i];
      cl[i] = sum[i * 5 + 2] / cnt[i]; ca[i] = sum[i * 5 + 3] / cnt[i]; cb[i] = sum[i * 5 + 4] / cnt[i];
    }
  }
  return relabelConnected(label, w, h, (S * S) >> 2);
}

/** Každý dílek = jedna souvislá oblast; drobty pod `minSize` se přidají k sousedovi. */
function relabelConnected(label: Int32Array, w: number, h: number, minSize: number) {
  const n = w * h;
  const out = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const members = new Int32Array(n);
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (out[start] >= 0) continue;
    const own = label[start];
    let top = 0, size = 0, neighbour = -1;
    stack[top++] = start;
    out[start] = count;
    while (top) {
      const p = stack[--top];
      members[size++] = p;
      const x = p % w;
      const around = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p + w < n ? p + w : -1];
      for (const q of around) {
        if (q < 0) continue;
        if (out[q] < 0 && label[q] === own) { out[q] = count; stack[top++] = q; }
        else if (out[q] >= 0 && out[q] !== count) neighbour = out[q];
      }
    }
    if (size < minSize && neighbour >= 0) {
      for (let i = 0; i < size; i++) out[members[i]] = neighbour;
    } else {
      count++;
    }
  }
  return { labels: out, count };
}

/** Jednou na verzi fotky: dílky, jejich sousedství a síla hranic. */
export function buildRegionMap(rgba: ArrayLike<number>, w: number, h: number): RegionMap {
  const lab = toLab(rgba, w, h);
  const { labels, count } = segment(lab, w, h);
  const sizes = new Float64Array(count);
  const border = new Uint8Array(count);
  const mean = new Float64Array(count * 3);
  const center = new Float64Array(count * 2);
  // Struktura dílku: průměrná místní změna jasu. Hladká kůže ≈ 0, dav, tráva
  // a písmo výš. Odliší objekt od pozadí podobné barvy.
  // Jen dvojice uvnitř dílku — skok přes vlastní hranu objektu sem nepatří.
  const texture = new Float64Array(count);
  const texturePairs = new Float64Array(count);
  for (let p = 0; p < w * h; p++) {
    const r = labels[p];
    sizes[r]++;
    const px = p % w;
    // Skok je omezený: zrno je hodně malých změn, jedna ostrá hrana při okraji
    // dílku pak strukturu nepředstírá.
    if (px < w - 1 && labels[p + 1] === r) { texture[r] += Math.min(TEXTURE_CAP, Math.abs(lab[(p + 1) * 3] - lab[p * 3])); texturePairs[r]++; }
    if (p + w < w * h && labels[p + w] === r) { texture[r] += Math.min(TEXTURE_CAP, Math.abs(lab[(p + w) * 3] - lab[p * 3])); texturePairs[r]++; }
    center[r * 2] += px; center[r * 2 + 1] += (p - px) / w;
    mean[r * 3] += lab[p * 3]; mean[r * 3 + 1] += lab[p * 3 + 1]; mean[r * 3 + 2] += lab[p * 3 + 2];
    const x = p % w, y = (p - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border[r] = 1;
  }
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < 3; c++) mean[r * 3 + c] /= sizes[r];
    center[r * 2] /= sizes[r]; center[r * 2 + 1] /= sizes[r];
    texture[r] = texturePairs[r] ? (2 * texture[r]) / texturePairs[r] : 0;
  }

  // Společná hranice: délka a součet barevného skoku přes ni.
  const pairs = new Map<number, [number, number]>();
  const touch = (p: number, q: number) => {
    const a = labels[p], b = labels[q];
    if (a === b) return;
    const key = a < b ? a * count + b : b * count + a;
    const dl = lab[p * 3] - lab[q * 3], da = lab[p * 3 + 1] - lab[q * 3 + 1], db = lab[p * 3 + 2] - lab[q * 3 + 2];
    const step = Math.sqrt(dl * dl + da * da + db * db);
    const entry = pairs.get(key);
    if (entry) { entry[0]++; entry[1] += step; } else pairs.set(key, [1, step]);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (x < w - 1) touch(p, p + 1);
    if (y < h - 1) touch(p, p + w);
  }
  const list: { a: number; b: number; w: number; length: number }[] = [];
  pairs.forEach(([length, stepSum], key) => {
    const a = Math.floor(key / count), b = key % count;
    const dl = mean[a * 3] - mean[b * 3], da = mean[a * 3 + 1] - mean[b * 3 + 1], db = mean[a * 3 + 2] - mean[b * 3 + 2];
    // Rozdíl průměrných barev + jak ostrý je skok přímo na hranici.
    const weight = 0.6 * Math.sqrt(dl * dl + da * da + db * db) + 0.4 * (stepSum / length) * 3
      + TEXTURE_WEIGHT * Math.abs(texture[a] - texture[b]);
    list.push({ a, b, w: weight, length });
  });
  list.sort((x, y) => x.w - y.w);
  return {
    w, h, labels, count, sizes, border, mean, center,
    edgeA: Int32Array.from(list, e => e.a),
    edgeB: Int32Array.from(list, e => e.b),
    edgeW: Float32Array.from(list, e => e.w),
    edgeLength: Float32Array.from(list, e => e.length),
  };
}

/** Sloučení s tolerancí k: vrací pro každý dílek kořen jeho skupiny. */
function mergeAt(map: RegionMap, k: number) {
  const parent = Int32Array.from({ length: map.count }, (_, i) => i);
  const size = Float64Array.from(map.sizes);
  const internal = new Float32Array(map.count);
  const find = (i: number) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  for (let e = 0; e < map.edgeW.length; e++) {
    const a = find(map.edgeA[e]), b = find(map.edgeB[e]);
    if (a === b) continue;
    const weight = map.edgeW[e];
    // Rozdíly pod hranicí vnímání slučují vždy — jinak by úplně hladká plocha
    // (vnitřní rozdíl 0) odmítla i vlastní okraj s nepatrně jiným odstínem.
    if (weight <= Math.min(Math.max(internal[a], JND) + k / size[a], Math.max(internal[b], JND) + k / size[b])) {
      parent[b] = a;
      size[a] += size[b];
      internal[a] = weight; // hrany jdou vzestupně → nejsilnější uvnitř skupiny
    }
  }
  for (let i = 0; i < map.count; i++) parent[i] = find(i);
  return parent;
}

/** Dílky výběru + doplněné uzavřené díry menší než čtvrtina výběru. */
export function fillRegionHoles(map: RegionMap, inside: Uint8Array) {
  let area = 0;
  for (let r = 0; r < map.count; r++) if (inside[r]) area += map.sizes[r];
  const adjacency: number[][] = Array.from({ length: map.count }, () => []);
  for (let e = 0; e < map.edgeA.length; e++) {
    adjacency[map.edgeA[e]].push(map.edgeB[e]);
    adjacency[map.edgeB[e]].push(map.edgeA[e]);
  }
  const seen = new Uint8Array(map.count);
  for (let start = 0; start < map.count; start++) {
    if (inside[start] || seen[start]) continue;
    const group = [start];
    seen[start] = 1;
    let touchesBorder = false, size = 0;
    for (let i = 0; i < group.length; i++) {
      const r = group[i];
      size += map.sizes[r];
      if (map.border[r]) touchesBorder = true;
      for (const q of adjacency[r]) if (!inside[q] && !seen[q]) { seen[q] = 1; group.push(q); }
    }
    if (!touchesBorder && size < area / 4) for (const r of group) inside[r] = 1;
  }
  return inside;
}

/** Klik → až tři výběry (od nejmenšího) a index výchozího. */
export function selectRegion(map: RegionMap, x: number, y: number): { candidates: RegionCandidate[]; best: number } {
  const total = map.w * map.h;
  const seed = map.labels[Math.min(map.h - 1, Math.max(0, Math.round(y))) * map.w + Math.min(map.w - 1, Math.max(0, Math.round(x)))];
  // Tolerance roste geometricky; sledujeme skupinu pod kliknutým bodem.
  // Začátek: tolerance, při které se průměrný dílek spojí se sousedem přes
  // nejslabší čtvrtinu hranic — dřív se nic neděje.
  const meanSize = total / map.count;
  const k0 = meanSize * map.edgeW[Math.floor(map.edgeW.length * 0.25)];
  // Skupina žije od tolerance, kdy vznikla, do tolerance, kdy ji pohltila větší.
  const runs: { area: number; members: Uint8Array; death: number }[] = [];
  for (let k = k0; ; k *= 1.15) {
    const roots = mergeAt(map, k);
    let area = 0;
    for (let r = 0; r < map.count; r++) if (roots[r] === roots[seed]) area += map.sizes[r];
    const last = runs[runs.length - 1];
    if (last && last.area !== area) last.death = k;
    if (area > total * MAX_AREA_SHARE || k > total * 400) break;
    if (!last || last.area !== area) {
      const members = new Uint8Array(map.count);
      for (let r = 0; r < map.count; r++) if (roots[r] === roots[seed]) members[r] = 1;
      runs.push({ area, members, death: Infinity });
    }
  }
  // Síla hranice: k / plocha ≈ o kolik je hranice silnější než rozdíly uvnitř.
  // (Výdrž v krocích by zvýhodnila hladký vnitřek bez okraje — vzniká nejdřív.)
  const strength = (run: { area: number; death: number }) =>
    Number.isFinite(run.death) ? run.death / run.area : Infinity;
  const minArea = Math.max(64, meanSize * 3);
  const ranked = runs.filter(run => run.area >= minArea).sort((a, b) => strength(b) - strength(a) || a.area - b.area);
  const chosen: typeof ranked = [];
  for (const run of ranked) {
    if (chosen.every(c => Math.max(c.area, run.area) / Math.min(c.area, run.area) >= LEVEL_RATIO)) chosen.push(run);
    if (chosen.length === 3) break;
  }
  chosen.sort((a, b) => a.area - b.area);
  const candidates = chosen.map(run => {
    const inside = fillRegionHoles(map, run.members.slice());
    const logits = new Float32Array(total);
    let area = 0;
    for (let p = 0; p < total; p++) {
      const on = inside[map.labels[p]] === 1;
      logits[p] = on ? 4 : -4;
      if (on) area++;
    }
    return { logits, area, stability: Math.min(1e6, strength(run)) };
  });
  // Výchozí je prostřední úroveň („objekt"). Nejsilnější hranici mívá drobná
  // část (kus tváře), na IMG_7138 prostřední vybrala celé triko i postavu.
  const best = candidates.length === 3 ? 1 : 0;
  return { candidates, best };
}
