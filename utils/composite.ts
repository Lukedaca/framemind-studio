// Vložení objektu z fotky do fotky, bez modelu: čistý okraj, světlo, zrno a stín.
// Jen výpočty nad poli RGBA; plátna drží services/insertObject.ts.

const luma = (d: ArrayLike<number>, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smoothstep = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

/** Průměr přes čtverec 2r+1, okraj obrazu se nepočítá. */
export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src.slice();
  const mid = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = 0; x < Math.min(w, r); x++) sum += src[y * w + x];
    for (let x = 0; x < w; x++) {
      if (x + r < w) sum += src[y * w + x + r];
      if (x - r - 1 >= 0) sum -= src[y * w + x - r - 1];
      mid[y * w + x] = sum / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1);
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = 0; y < Math.min(h, r); y++) sum += mid[y * w + x];
    for (let y = 0; y < h; y++) {
      if (y + r < h) sum += mid[(y + r) * w + x];
      if (y - r - 1 >= 0) sum -= mid[(y - r - 1) * w + x];
      out[y * w + x] = sum / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1);
    }
  }
  return out;
}

/**
 * Krytí a čistá barva okraje. `mask` je hrubý výběr 0–1; v pásu širokém `radius`
 * se z barev objektu a pozadí poblíž spočítá, jakým dílem pixel patří objektu,
 * a barva pozadí se z něj odečte — jinak by kolem vloženého objektu zůstal lem.
 */
export function refineMatte(rgba: Uint8ClampedArray, w: number, h: number, mask: Float32Array, radius: number): Uint8ClampedArray {
  const n = w * h, r = Math.max(1, Math.round(radius));
  const soft = boxBlur(mask, w, h, r);
  const sureF = new Float32Array(n), sureB = new Float32Array(n);
  for (let i = 0; i < n; i++) { sureF[i] = soft[i] > 0.97 ? 1 : 0; sureB[i] = soft[i] < 0.03 ? 1 : 0; }
  const reach = r * 3 + 2;
  const weightF = boxBlur(sureF, w, h, reach), weightB = boxBlur(sureB, w, h, reach);
  const front: Float32Array[] = [], back: Float32Array[] = [];
  const channel = new Float32Array(n);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) channel[i] = rgba[i * 4 + c] * sureF[i];
    front.push(boxBlur(channel, w, h, reach));
    for (let i = 0; i < n; i++) channel[i] = rgba[i * 4 + c] * sureB[i];
    back.push(boxBlur(channel, w, h, reach));
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (sureB[i]) continue;
    if (sureF[i]) { out[o] = rgba[o]; out[o + 1] = rgba[o + 1]; out[o + 2] = rgba[o + 2]; out[o + 3] = 255; continue; }
    let alpha = soft[i];
    const known = weightF[i] > 1e-4 && weightB[i] > 1e-4;
    const f = [0, 0, 0], b = [0, 0, 0];
    if (known) {
      let along = 0, apart = 0;
      for (let c = 0; c < 3; c++) {
        f[c] = front[c][i] / weightF[i]; b[c] = back[c][i] / weightB[i];
        const d = f[c] - b[c];
        along += (rgba[o + c] - b[c]) * d; apart += d * d;
      }
      // Podobné barvy o krytí nic neříkají; tam rozhoduje poloha.
      const trust = apart / (apart + 900);
      alpha = trust * clamp(along / Math.max(1, apart), 0, 1) + (1 - trust) * smoothstep(0.25, 0.75, soft[i]);
    }
    alpha = clamp(alpha * smoothstep(0.03, 0.35, soft[i]), smoothstep(0.65, 0.97, soft[i]), 1);
    if (alpha < 0.02) continue;
    for (let c = 0; c < 3; c++) {
      const clean = known ? clamp((rgba[o + c] - (1 - alpha) * b[c]) / Math.max(0.3, alpha), 0, 255) : rgba[o + c];
      out[o + c] = known ? clean * alpha + f[c] * (1 - alpha) : clean;
    }
    out[o + 3] = alpha * 255;
  }
  return out;
}

/**
 * Stín, který objekt vrhá na zem: oblast pod ním a u jeho paty, tmavší než
 * okolní zem. Vrací krytí černé 0–1, nebo null, když u objektu žádný stín není
 * (míč ve vzduchu, rovnoměrné světlo).
 */
export function groundShadow(rgba: Uint8ClampedArray, w: number, h: number, mask: Float32Array): Float32Array | null {
  const n = w * h;
  let top = h, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 0.5) {
    if (y < top) top = y; if (y > bottom) bottom = y; if (x < left) left = x; if (x > right) right = x;
  }
  if (bottom < 0) return null;
  const height = bottom - top + 1, width = right - left + 1;
  const free = new Float32Array(n), light = new Float32Array(n);
  const near = boxBlur(mask, w, h, Math.max(1, Math.round(height * 0.008)));
  for (let i = 0; i < n; i++) { free[i] = near[i] < 0.02 ? 1 : 0; light[i] = luma(rgba, i * 4) * free[i]; }
  // Vzhled země bez zrna trávy a širší okolí, se kterým se porovnává.
  const fine = Math.max(2, Math.round(height * 0.012)), wide = Math.max(8, Math.round(height * 0.22));
  const fineLight = boxBlur(light, w, h, fine), fineFree = boxBlur(free, w, h, fine);
  const wideLight = boxBlur(light, w, h, wide), wideFree = boxBlur(free, w, h, wide);
  const dark = new Float32Array(n);
  const from = Math.max(0, Math.round(bottom - height * 0.22));
  for (let y = from; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (fineFree[i] < 0.05 || wideFree[i] < 0.02) continue;
    const ratio = (fineLight[i] / fineFree[i]) / Math.max(4, wideLight[i] / wideFree[i]);
    const away = Math.max(0, left - x, x - right) / Math.max(1, width), below = Math.max(0, y - bottom) / height;
    dark[i] = smoothstep(0.06, 0.2, 1 - ratio) * (1 - ratio) * (1 - smoothstep(0.35, 0.9, away)) * (1 - smoothstep(0.1, 0.3, below)) * smoothstep(from, from + height * 0.06, y);
  }
  // Stín jde poznat jen na jednolité zemi. Dav nebo reklama za objektem má
  // tmavá místa sama od sebe a ta by se přenesla jako falešný stín.
  const levels: number[] = [];
  for (let y = from; y < Math.min(h, bottom + height * 0.3); y += 3) for (let x = 0; x < w; x += 3) {
    const i = y * w + x;
    if (fineFree[i] > 0.5 && wideFree[i] > 0.02) levels.push(fineLight[i] / fineFree[i]);
  }
  if (levels.length < 100) return null;
  levels.sort((a, b) => a - b);
  if (levels[Math.floor(levels.length * 0.92)] > 1.25 * levels[Math.floor(levels.length * 0.5)]) return null;
  // Jen stín, který se objektu dotýká; tmavé pruhy jinde na zemi nejsou jeho.
  const reach = Math.max(2, Math.round(height * 0.02));
  const touch = boxBlur(mask, w, h, reach);
  const kept = new Uint8Array(n), queue: number[] = [];
  for (let i = from * w; i < n; i++) if (dark[i] > 0.05 && touch[i] > 0.01) { kept[i] = 1; queue.push(i); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !kept[j] && dark[j] > 0.05) { kept[j] = 1; queue.push(j); }
  }
  let sum = 0;
  for (let i = 0; i < n; i++) { if (!kept[i]) dark[i] = 0; sum += dark[i]; }
  if (sum < width * height * 0.002) return null;
  return boxBlur(dark, w, h, fine);
}

export interface SceneLight { rgb: [number, number, number]; luma: number }

/** Světlo oblasti: barva a jas v lineární škále, jen z dobře exponovaných pixelů. */
export function sceneLight(rgba: ArrayLike<number>, pick: (pixel: number) => boolean): SceneLight | null {
  const sum = [0, 0, 0];
  let log = 0, n = 0;
  for (let i = 0; i * 4 < rgba.length; i++) {
    if (!pick(i)) continue;
    const o = i * 4, high = Math.max(rgba[o], rgba[o + 1], rgba[o + 2]), y = luma(rgba, o);
    if (high > 250 || y < 6) continue;
    for (let c = 0; c < 3; c++) sum[c] += ((rgba[o + c] / 255) ** 2.2) ** 4; // světlejší plochy vypovídají o světle víc
    log += Math.log((y / 255) ** 2.2);
    n++;
  }
  if (n < 50) return null;
  return { rgb: sum.map(s => (s / n) ** 0.25) as [number, number, number], luma: Math.exp(log / n) };
}

/**
 * Násobky kanálů (lineárně), které objekt převedou z jednoho světla do druhého.
 * `scene` = celé fotky, `local` = okolí objektu tam a tady. Okolí bývá z jiného
 * materiálu (hřiště a tribuna), proto se do jasu promítne jen zčásti.
 */
export function lightGain(scene: [SceneLight, SceneLight] | null, local: [SceneLight, SceneLight] | null, amount: number): [number, number, number] {
  const gain = [0, 0, 0];
  if (scene) {
    const [from, to] = scene;
    const mean = (s: SceneLight) => (s.rgb[0] * s.rgb[1] * s.rgb[2]) ** (1 / 3);
    const level = clamp(Math.log(to.luma / from.luma) * 0.6, -0.9, 0.9);
    for (let c = 0; c < 3; c++) gain[c] += level + clamp(Math.log((to.rgb[c] / mean(to)) / (from.rgb[c] / mean(from))), -0.3, 0.3) * 0.8;
  }
  if (local) {
    const level = clamp(Math.log(local[1].luma / local[0].luma) * 0.35, -0.6, 0.6);
    for (let c = 0; c < 3; c++) gain[c] += level;
  }
  return gain.map(g => Math.exp(g * amount)) as [number, number, number];
}

export function applyGain(rgba: Uint8ClampedArray, gain: [number, number, number]) {
  const tables = gain.map(g => {
    const table = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const x = (v / 255) ** 2.2 * g;
      // Zesílení nesmí přepálit bílý dres: nad 0,7 se světla měkce stlačují.
      const y = g > 1 && x > 0.7 ? 0.7 + 0.3 * (1 - Math.exp(-(x - 0.7) / 0.3)) : x;
      table[v] = 255 * y ** (1 / 2.2);
    }
    return table;
  });
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) rgba[i + c] = tables[c][rgba[i + c]];
}

/** Zrno fotky: kolísání jasu v nejklidnějších místech (ostrost a kresba se nepočítají). */
export function grainLevel(rgba: ArrayLike<number>, w: number, h: number, usable?: (pixel: number) => boolean): number | null {
  const block = 8, values: number[] = [];
  for (let by = 0; by + block <= h; by += block) for (let bx = 0; bx + block <= w; bx += block) {
    let sq = 0, n = 0, bright = 0;
    for (let y = by + 1; y < by + block - 1; y++) for (let x = bx + 1; x < bx + block - 1; x++) {
      const i = y * w + x;
      if (usable && !usable(i)) { n = -1e9; break; }
      const v = luma(rgba, i * 4);
      // Rozdíl proti průměru sousedů odečte plynulé přechody.
      const d = v - (luma(rgba, (i - 1) * 4) + luma(rgba, (i + 1) * 4) + luma(rgba, (i - w) * 4) + luma(rgba, (i + w) * 4)) / 4;
      sq += d * d; bright += v; n++;
    }
    if (n > 0 && bright / n > 20 && bright / n < 235) values.push(Math.sqrt(sq / n / 1.25));
  }
  if (values.length < 12) return null;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.1)];
}
