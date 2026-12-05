// Vlastní výplň díry bez modelu: díra se poskládá z políček téže fotky.
//
// 0. Ke každému pixelu se přidají dvě proměnné „textury" (průměrná síla
//    vodorovných a svislých hran v okolí), změřené na plném rozlišení. Nesou se
//    i do hrubých úrovní, kde je obraz rozmazaný — jinak by hladká plocha
//    (dres, kůže) vypadala podobně jako rozmazaný dav a výplň by z ní brala.
// 1. Pyramida: obraz se půlí, dokud není díra malá. Na nejhrubší úrovni se
//    díra předvyplní „loupáním cibule" (průměr známých sousedů od okraje dovnitř).
// 2. Na každé úrovni má každý cílový bod (políčko, které zasahuje do díry)
//    odkaz na nejpodobnější zdrojové políčko mimo díru. Odkazy se zlepšují
//    šířením od sousedů a náhodnými skoky s klesajícím dosahem.
// 3. Hlasování: pixel díry = vážený průměr z políček, která ho překrývají.
//    Opakuje se několikrát, pak se přejde na jemnější úroveň.
// Nejhrubší úroveň nezačíná průměrem (ten dával hladký diagonální kříž), ale
// vrstvami skutečných pixelů z políček, která sedí na už známé sousedy.
//
// Mimo díru zůstává obraz bajtově beze změny.

export interface FillOptions {
  /** Poloměr políčka v px (3 → 7 × 7). */
  patchRadius?: number;
  /** Semínko náhody — stejné semínko dá stejný výsledek. */
  seed?: number;
  /** 1 = odsud se smí brát materiál. Výchozí: všechno mimo díru. */
  source?: Uint8Array;
}

interface Level {
  w: number;
  h: number;
  /** R, G, B, textura x, textura y — CH floatů na pixel. */
  img: Float32Array;
  hole: Uint8Array;
  source: Uint8Array;
}

const DEFAULT_RADIUS = 3;
// Nastavení zvolené srovnáním na IMG_7138 (hlavy před davem, dresem a bannerem):
// nejhrubší úroveň 96 px a váha textury 20 daly nejvěrohodnější dav bez křížů.
const MIN_LEVEL_SIDE = 96;
const MAX_LEVELS = 9;
const RANDOM_SEARCH_ALPHA = 0.5;
/** Kanály na pixel: RGB + 2 texturní. */
const CH = 5;
/** Váha texturních kanálů ve vzdálenosti políček. */
const TEXTURE_WEIGHT = 20;

const mulberry32 = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * Plné rozlišení + texturní proměnné. Textura = průměr |dI/dx| a |dI/dy| jasu
 * v okně `window` px; počítá se jen ze známých pixelů (díra textury nemá).
 */
const toLevel = (rgba: ArrayLike<number>, w: number, h: number, hole: Uint8Array, source: Uint8Array, window: number): Level => {
  const n = w * h;
  const img = new Float32Array(n * CH);
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    img[i * CH] = rgba[i * 4];
    img[i * CH + 1] = rgba[i * 4 + 1];
    img[i * CH + 2] = rgba[i * 4 + 2];
    luma[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }
  const known = (i: number) => !hole[i];
  const gx = new Float64Array(n), gy = new Float64Array(n), cnt = new Float64Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    const l = x > 0 ? p - 1 : p, r = x < w - 1 ? p + 1 : p;
    const u = y > 0 ? p - w : p, d = y < h - 1 ? p + w : p;
    if (!known(p) || !known(l) || !known(r) || !known(u) || !known(d)) continue;
    gx[p] = Math.abs(luma[r] - luma[l]) / 2;
    gy[p] = Math.abs(luma[d] - luma[u]) / 2;
    cnt[p] = 1;
  }
  // Průměr v okně přes integrální obraz (jen známé pixely).
  const integral = (a: Float64Array) => {
    const s = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += a[y * w + x];
        s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
      }
    }
    return s;
  };
  const sx = integral(gx), sy = integral(gy), sc = integral(cnt);
  const half = Math.max(1, Math.floor(window / 2));
  const box = (s: Float64Array, x0: number, y0: number, x1: number, y1: number) =>
    s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - half), y0 = Math.max(0, y - half);
    const x1 = Math.min(w, x + half + 1), y1 = Math.min(h, y + half + 1);
    const c = box(sc, x0, y0, x1, y1);
    const p = y * w + x;
    if (c > 0) {
      img[p * CH + 3] = box(sx, x0, y0, x1, y1) / c;
      img[p * CH + 4] = box(sy, x0, y0, x1, y1) / c;
    }
  }
  return { w, h, img, hole, source };
};

/** Poloviční úroveň: díra, kde je díra kdekoli ze 4 pixelů; zdroj, jen kde jsou zdrojem všechny 4. */
const downsample = (level: Level): Level => {
  const w = Math.floor(level.w / 2);
  const h = Math.floor(level.h / 2);
  const img = new Float32Array(w * h * CH);
  const hole = new Uint8Array(w * h);
  const source = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    const a = (2 * y) * level.w + 2 * x;
    const quad = [a, a + 1, a + level.w, a + level.w + 1];
    let anyHole = 0;
    let allSource = 1;
    for (const q of quad) {
      anyHole |= level.hole[q];
      allSource &= level.source[q];
    }
    hole[p] = anyHole;
    source[p] = allSource && !anyHole ? 1 : 0;
    for (let c = 0; c < CH; c++) {
      img[p * CH + c] = (level.img[quad[0] * CH + c] + level.img[quad[1] * CH + c] + level.img[quad[2] * CH + c] + level.img[quad[3] * CH + c]) / 4;
    }
  }
  return { w, h, img, hole, source };
};

/** Středy políček, která leží celá ve zdroji (eroze zdroje o poloměr políčka). */
const validCenters = (level: Level, r: number) => {
  const { w, h, source } = level;
  // Řádková eroze, pak sloupcová — O(w·h·r) místo O(w·h·r²).
  const rows = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let run = 0;
    const lineStart = y * w;
    // run = počet souvislých zdrojových pixelů končících na x
    const runs = new Int32Array(w);
    for (let x = 0; x < w; x++) {
      run = source[lineStart + x] ? run + 1 : 0;
      runs[x] = run;
    }
    for (let x = r; x < w - r; x++) rows[lineStart + x] = runs[x + r] >= 2 * r + 1 ? 1 : 0;
  }
  const ok = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let run = 0;
    const runs = new Int32Array(h);
    for (let y = 0; y < h; y++) {
      run = rows[y * w + x] ? run + 1 : 0;
      runs[y] = run;
    }
    for (let y = r; y < h - r; y++) ok[y * w + x] = runs[y + r] >= 2 * r + 1 ? 1 : 0;
  }
  return ok;
};

/** Cílové body: pixely, jejichž políčko zasahuje do díry. */
const targetMask = (level: Level, r: number) => {
  const { w, h, hole } = level;
  const rows = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    for (let x = 0; x < w; x++) {
      if (hole[y * w + x]) last = x;
      if (x - last <= r) rows[y * w + x] = 1;
    }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (hole[y * w + x]) last = x;
      if (last - x <= r) rows[y * w + x] = 1;
    }
  }
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (rows[y * w + x]) last = y;
      if (y - last <= r) out[y * w + x] = 1;
    }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (rows[y * w + x]) last = y;
      if (last - y <= r) out[y * w + x] = 1;
    }
  }
  return out;
};

/** Předvyplnění díry od okraje dovnitř průměrem známých sousedů. */
const onionFill = (level: Level) => {
  const { w, h, img, hole } = level;
  const known = new Uint8Array(w * h);
  let front: number[] = [];
  for (let i = 0; i < w * h; i++) if (!hole[i]) known[i] = 1;
  for (let i = 0; i < w * h; i++) if (hole[i]) front.push(i);
  while (front.length) {
    const next: number[] = [];
    const filled: number[] = [];
    for (const p of front) {
      const x = p % w;
      const y = (p - x) / w;
      let n = 0;
      const sum = new Float64Array(CH);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (!known[q]) continue;
        n++;
        for (let c = 0; c < CH; c++) sum[c] += img[q * CH + c];
      }
      if (n) {
        for (let c = 0; c < CH; c++) img[p * CH + c] = sum[c] / n;
        filled.push(p);
      } else next.push(p);
    }
    if (!filled.length) break; // díra bez jakéhokoli známého souseda — necháme být
    for (const p of filled) known[p] = 1;
    front = next;
  }
};

/**
 * Start nejhrubší úrovně: díra se plní vrstvu po vrstvě od okraje. Každý bod
 * okraje dostane pixel ze zdrojového políčka, které nejvíc sedí na jeho UŽ
 * ZNÁMÉ sousedy. Výplň tak má texturu od začátku (průměr by dal hladký kříž).
 */
const patchOnionInit = (level: Level, ok: Uint8Array, centers: Int32Array, r: number, rand: () => number, nnf: Int32Array) => {
  const { w, h, img, hole } = level;
  const known = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) known[i] = hole[i] ? 0 : 1;
  const distKnown = (t: number, s: number, limit: number) => {
    const tx = t % w, ty = (t - tx) / w;
    const sx = s % w, sy = (s - sx) / w;
    let sum = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) {
      const y = ty + dy;
      if (y < 0 || y >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const x = tx + dx;
        if (x < 0 || x >= w) continue;
        const q = y * w + x;
        if (!known[q]) continue;
        const ti = q * CH, si = ((sy + dy) * w + sx + dx) * CH;
        const d0 = img[ti] - img[si], d1 = img[ti + 1] - img[si + 1], d2 = img[ti + 2] - img[si + 2];
        const d3 = img[ti + 3] - img[si + 3], d4 = img[ti + 4] - img[si + 4];
        sum += d0 * d0 + d1 * d1 + d2 * d2 + TEXTURE_WEIGHT * (d3 * d3 + d4 * d4);
        n++;
      }
    }
    return n ? sum / n : Infinity;
  };
  let remaining = 0;
  for (let i = 0; i < w * h; i++) if (!known[i]) remaining++;
  while (remaining > 0) {
    const front: number[] = [];
    for (let p = 0; p < w * h; p++) {
      if (known[p]) continue;
      const x = p % w, y = (p - x) / w;
      if ((x > 0 && known[p - 1]) || (x < w - 1 && known[p + 1]) || (y > 0 && known[p - w]) || (y < h - 1 && known[p + w])) front.push(p);
    }
    if (!front.length) break;
    for (let k = 0; k < front.length; k++) {
      const t = front[k];
      const tx = t % w, ty = (t - tx) / w;
      let best = -1, bestD = Infinity;
      const tryC = (c: number) => {
        if (c < 0 || c >= w * h || !ok[c] || c === best) return;
        const d = distKnown(t, c, bestD);
        if (d < bestD) { best = c; bestD = d; }
      };
      // Pokračování soudržnosti: sousedé, kteří už odkaz mají, posunutí o krok.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = tx + dx, ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (nnf[q] >= 0) tryC(nnf[q] - dy * w - dx);
      }
      for (let i = 0; i < 64; i++) tryC(centers[Math.floor(rand() * centers.length)]);
      // Zpřesnění kolem nejlepšího.
      for (let radius = Math.max(w, h) / 4; radius >= 1 && best >= 0; radius /= 2) {
        const bx = best % w, by = (best - bx) / w;
        for (let i = 0; i < 4; i++) {
          const cx = Math.round(bx + (rand() * 2 - 1) * radius), cy = Math.round(by + (rand() * 2 - 1) * radius);
          if (cx >= 0 && cy >= 0 && cx < w && cy < h) tryC(cy * w + cx);
        }
      }
      // Vyplněný bod platí hned — další body téže vrstvy na něj navazují,
      // takže fronty z protějších stran nezvolí každá jinou fázi textury.
      if (best >= 0) {
        for (let c = 0; c < CH; c++) img[t * CH + c] = img[best * CH + c];
        nnf[t] = best;
        known[t] = 1;
        remaining--;
      }
    }
  }
};

/** Součet čtverců rozdílů políček; počítá se jen v obraze, končí při překročení `limit`. */
const patchDistance = (level: Level, t: number, s: number, r: number, limit: number) => {
  const { w, h, img } = level;
  const tx = t % w, ty = (t - tx) / w;
  const sx = s % w, sy = (s - sx) / w;
  let sum = 0;
  for (let dy = -r; dy <= r; dy++) {
    const y = ty + dy;
    if (y < 0 || y >= h) continue;
    const trow = y * w;
    const srow = (sy + dy) * w + sx;
    for (let dx = -r; dx <= r; dx++) {
      const x = tx + dx;
      if (x < 0 || x >= w) continue;
      const ti = (trow + x) * CH;
      const si = (srow + dx) * CH;
      const d0 = img[ti] - img[si];
      const d1 = img[ti + 1] - img[si + 1];
      const d2 = img[ti + 2] - img[si + 2];
      const d3 = img[ti + 3] - img[si + 3];
      const d4 = img[ti + 4] - img[si + 4];
      sum += d0 * d0 + d1 * d1 + d2 * d2 + TEXTURE_WEIGHT * (d3 * d3 + d4 * d4);
    }
    if (sum >= limit) return sum;
  }
  return sum;
};

interface Field {
  /** Pro každý cílový bod index zdrojového středu, jinak -1. */
  nnf: Int32Array;
  dist: Float64Array;
  targets: Int32Array;
}

const searchPass = (level: Level, field: Field, ok: Uint8Array, r: number, rand: () => number, reverse: boolean) => {
  const { w, h } = level;
  const { nnf, dist, targets } = field;
  const step = reverse ? -1 : 1;
  const maxRadius = Math.max(w, h);
  const n = targets.length;
  for (let k = 0; k < n; k++) {
    const t = targets[reverse ? n - 1 - k : k];
    const tx = t % w;
    let best = nnf[t];
    let bestD = dist[t];
    // Šíření: soused zleva/shora (zprava/zdola při zpětném průchodu) posunutý o 1.
    const nx = t - step;
    if (tx - step >= 0 && tx - step < w && nnf[nx] >= 0) {
      const c = nnf[nx] + step;
      const cx = c % w;
      if (c >= 0 && c < w * h && Math.abs(cx - (nnf[nx] % w)) === 1 && ok[c] && c !== best) {
        const d = patchDistance(level, t, c, r, bestD);
        if (d < bestD) { best = c; bestD = d; }
      }
    }
    const ny = t - step * w;
    if (ny >= 0 && ny < w * h && nnf[ny] >= 0) {
      const c = nnf[ny] + step * w;
      if (c >= 0 && c < w * h && ok[c] && c !== best) {
        const d = patchDistance(level, t, c, r, bestD);
        if (d < bestD) { best = c; bestD = d; }
      }
    }
    // Náhodné skoky kolem nejlepšího nálezu s klesajícím dosahem.
    const bx = best % w, by = (best - bx) / w;
    for (let radius = maxRadius; radius >= 1; radius *= RANDOM_SEARCH_ALPHA) {
      const cx = Math.round(bx + (rand() * 2 - 1) * radius);
      const cy = Math.round(by + (rand() * 2 - 1) * radius);
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
      const c = cy * w + cx;
      if (!ok[c] || c === best) continue;
      const d = patchDistance(level, t, c, r, bestD);
      if (d < bestD) { best = c; bestD = d; }
    }
    nnf[t] = best;
    dist[t] = bestD;
  }
};

/** Pixely díry = vážený průměr pixelů z políček, která je překrývají. */
const vote = (level: Level, field: Field, r: number) => {
  const { w, h, img, hole } = level;
  const { nnf, dist, targets } = field;
  // Váha podle podobnosti políčka; měřítko = medián vzdáleností na pixel.
  const perPixel = new Float64Array(targets.length);
  for (let k = 0; k < targets.length; k++) {
    const t = targets[k];
    const tx = t % w, ty = (t - tx) / w;
    const cw = Math.min(w - 1, tx + r) - Math.max(0, tx - r) + 1;
    const ch = Math.min(h - 1, ty + r) - Math.max(0, ty - r) + 1;
    perPixel[k] = dist[t] / (cw * ch * 3);
  }
  const sorted = Float64Array.from(perPixel).sort();
  const sigma2 = Math.max(1, sorted[Math.floor(sorted.length * 0.5)] || 1);
  const acc = new Float64Array(w * h * CH);
  const wsum = new Float64Array(w * h);
  for (let k = 0; k < targets.length; k++) {
    const t = targets[k];
    const s = nnf[t];
    const weight = Math.exp(-perPixel[k] / (2 * sigma2));
    const tx = t % w, ty = (t - tx) / w;
    for (let dy = -r; dy <= r; dy++) {
      const y = ty + dy;
      if (y < 0 || y >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const x = tx + dx;
        if (x < 0 || x >= w) continue;
        const p = y * w + x;
        if (!hole[p]) continue;
        const q = (s + dy * w + dx) * CH;
        for (let c = 0; c < CH; c++) acc[p * CH + c] += weight * img[q + c];
        wsum[p] += weight;
      }
    }
  }
  for (let p = 0; p < w * h; p++) {
    if (!hole[p] || wsum[p] <= 0) continue;
    for (let c = 0; c < CH; c++) img[p * CH + c] = acc[p * CH + c] / wsum[p];
  }
};

const refreshDistances = (level: Level, field: Field, r: number) => {
  for (const t of field.targets) field.dist[t] = patchDistance(level, t, field.nnf[t], r, Infinity);
};

const randomValid = (centers: Int32Array, rand: () => number) => centers[Math.floor(rand() * centers.length)];

export function fillHole(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  hole: Uint8Array,
  options: FillOptions = {},
): Uint8ClampedArray {
  const out = rgba.slice();
  if (!hole.some(Boolean)) return out;
  const r = options.patchRadius ?? DEFAULT_RADIUS;
  const minSide = MIN_LEVEL_SIDE;
  const rand = mulberry32(options.seed ?? 1);
  const source = new Uint8Array(width * height);
  for (let i = 0; i < source.length; i++) source[i] = !hole[i] && (options.source ? options.source[i] : 1) ? 1 : 0;

  let depth = 1;
  while (depth < MAX_LEVELS && Math.min(width, height) / 2 ** depth >= minSide) depth++;
  const levels: Level[] = [toLevel(rgba, width, height, hole.map(v => (v ? 1 : 0)), source, 2 ** (depth - 1))];
  while (levels.length < MAX_LEVELS) {
    const top = levels[levels.length - 1];
    if (Math.min(top.w, top.h) / 2 < minSide) break;
    const next = downsample(top);
    // Hrubá úroveň musí mít z čeho brát.
    if (!validCenters(next, r).some(Boolean)) break;
    levels.push(next);
  }

  let prev: { level: Level; field: Field } | null = null;
  for (let li = levels.length - 1; li >= 0; li--) {
    const level = levels[li];
    const { w, h } = level;
    const ok = validCenters(level, r);
    const centerList: number[] = [];
    for (let i = 0; i < ok.length; i++) if (ok[i]) centerList.push(i);
    if (!centerList.length) throw new Error('FILL_NO_SOURCE');
    const centers = Int32Array.from(centerList);
    const tmask = targetMask(level, r);
    const targetList: number[] = [];
    for (let i = 0; i < tmask.length; i++) if (tmask[i]) targetList.push(i);
    const field: Field = { nnf: new Int32Array(w * h).fill(-1), dist: new Float64Array(w * h), targets: Int32Array.from(targetList) };

    if (!prev) {
      // Průměr sousedů jen jako pojistka pro body, které vrstvy nedosáhnou.
      onionFill(level);
      patchOnionInit(level, ok, centers, r, rand, field.nnf);
      for (const t of field.targets) if (field.nnf[t] < 0) field.nnf[t] = randomValid(centers, rand);
    } else {
      // Odhad z hrubší úrovně: pixely díry i odkazy se zdvojnásobí.
      const { level: coarse, field: coarseField } = prev;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const cx = Math.min(coarse.w - 1, x >> 1), cy = Math.min(coarse.h - 1, y >> 1);
        const cp = cy * coarse.w + cx;
        if (level.hole[p]) for (let c = 0; c < CH; c++) level.img[p * CH + c] = coarse.img[cp * CH + c];
        if (!tmask[p]) continue;
        const cs = coarseField.nnf[cp];
        let s = -1;
        if (cs >= 0) {
          const sx = (cs % coarse.w) * 2 + (x & 1), sy = Math.floor(cs / coarse.w) * 2 + (y & 1);
          if (sx < w && sy < h && ok[sy * w + sx]) s = sy * w + sx;
        }
        field.nnf[p] = s >= 0 ? s : randomValid(centers, rand);
      }
    }
    refreshDistances(level, field, r);

    const coarsest = !prev;
    const emIterations = coarsest ? 8 : li === 0 ? 2 : 4;
    for (let it = 0; it < emIterations; it++) {
      searchPass(level, field, ok, r, rand, it % 2 === 1);
      searchPass(level, field, ok, r, rand, it % 2 === 0);
      vote(level, field, r);
      refreshDistances(level, field, r);
    }
    prev = { level, field };
  }

  // Plné rozlišení: výsledek posledního hlasování. Přímá kopie středu políčka
  // by nesla ostřejší zrno, ale na rozhraní oblastí z různých míst fotky dělala
  // viditelné švy (diagonální „X" na IMG_7138).
  const { level } = prev!;
  for (let p = 0; p < width * height; p++) {
    if (!level.hole[p]) continue;
    out[p * 4] = Math.round(level.img[p * CH]);
    out[p * 4 + 1] = Math.round(level.img[p * CH + 1]);
    out[p * 4 + 2] = Math.round(level.img[p * CH + 2]);
    out[p * 4 + 3] = rgba[p * 4 + 3];
  }
  return out;
}
