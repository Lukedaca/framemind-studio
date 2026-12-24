// Poloha téže scény ve dvou kopiích snímku (JPEG náhled z fotoaparátu a vyvolaný
// RAW). Fotoaparát náhled ořezává a někdy zmenšuje, takže stejný poměr stran nic
// nedokazuje. Hledá se jen měřítko a posun; jinou geometrii (otočení, korekce
// zkreslení, jiný snímek) funkce odmítne a vrátí null.
//
// Souřadnice jsou spojité: levý okraj prvního pixelu je 0, jeho střed 0,5.

export interface Gray { data: Uint8Array; width: number; height: number }
/** nový bod = starý bod × scale + (dx, dy) */
export interface Mapping { scale: number; dx: number; dy: number }

export const IDENTITY: Mapping = { scale: 1, dx: 0, dy: 0 };
export const isIdentity = (m: Mapping) => m.scale === 1 && m.dx === 0 && m.dy === 0;

interface Match { x: number; y: number; u: number; v: number; score: number }
interface Plane { data: Float32Array; width: number; height: number }

const TILE = 48;
/** Delší strana starého obrazu na jednotlivých úrovních a dosah hledání v px. */
const LEVELS = [{ side: 480, reach: 22 }, { side: 1408, reach: 6 }, { side: 2816, reach: 4 }];
const MIN_SCORE = 0.5;

/** Zmenšení průměrem plochy. */
export function shrink(image: Gray, factor: number): Gray {
  if (factor >= 1) return image;
  const width = Math.max(1, Math.round(image.width * factor)), height = Math.max(1, Math.round(image.height * factor));
  const sum = new Float64Array(width * height), count = new Uint32Array(width * height);
  const column = Int32Array.from({ length: image.width }, (_, x) => Math.min(width - 1, Math.floor((x + 0.5) * width / image.width)));
  for (let y = 0; y < image.height; y++) {
    const row = Math.min(height - 1, Math.floor((y + 0.5) * height / image.height)) * width;
    for (let x = 0, i = y * image.width; x < image.width; x++, i++) { sum[row + column[x]] += image.data[i]; count[row + column[x]]++; }
  }
  return { width, height, data: Uint8Array.from(sum, (value, i) => value / Math.max(1, count[i]) + 0.5) };
}

/** Síla hran: tónová křivka fotoaparátu ji mění mnohem méně než jas. */
function edges({ data, width, height }: Gray): Plane {
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) {
    out[i] = Math.sqrt(Math.hypot(data[i + 1] - data[i - 1], data[i + width] - data[i - width]));
  }
  return { data: out, width, height };
}

const spread = (plane: Plane, left: number, top: number) => {
  let sum = 0, squares = 0;
  for (let y = 0; y < TILE; y++) for (let x = 0, i = (top + y) * plane.width + left; x < TILE; x++, i++) {
    sum += plane.data[i]; squares += plane.data[i] ** 2;
  }
  return squares - sum * sum / (TILE * TILE);
};

/** Normalizovaná korelace políčka `a` s políčkem `b`. */
function correlate(a: Plane, ax: number, ay: number, b: Plane, bx: number, by: number, varianceA: number, meanA: number) {
  let sum = 0, squares = 0, cross = 0;
  for (let y = 0; y < TILE; y++) {
    let i = (ay + y) * a.width + ax, j = (by + y) * b.width + bx;
    for (let x = 0; x < TILE; x++, i++, j++) {
      const value = b.data[j];
      sum += value; squares += value * value; cross += a.data[i] * value;
    }
  }
  const varianceB = squares - sum * sum / (TILE * TILE);
  return varianceB > 1e-3 ? (cross - meanA * sum) / Math.sqrt(varianceA * varianceB) : 0;
}

const peak = (before: number, best: number, after: number) => {
  const bend = before - 2 * best + after;
  return bend < 0 ? Math.max(-0.5, Math.min(0.5, (before - after) / (2 * bend))) : 0;
};

/** Pro nejvýraznější políčko každého pole mřížky najde nejlepší protějšek. */
function matchTiles(a: Plane, b: Plane, guess: Mapping, reach: number): Match[] {
  const columns = 7, rows = 5, matches: Match[] = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    let best = { x: 0, y: 0, variance: 0 };
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const x = Math.round((a.width - TILE) * (column + (i + 0.5) / 3) / columns);
      const y = Math.round((a.height - TILE) * (row + (j + 0.5) / 3) / rows);
      const variance = spread(a, x, y);
      if (variance > best.variance) best = { x, y, variance };
    }
    // Obloha nebo holá stěna polohu neurčí.
    if (best.variance < TILE * TILE * 0.15) continue;
    let mean = 0;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) mean += a.data[(best.y + y) * a.width + best.x + x];
    mean /= TILE * TILE;
    const cx = best.x + TILE / 2, cy = best.y + TILE / 2;
    const left = Math.round(cx * guess.scale + guess.dx - TILE / 2), top = Math.round(cy * guess.scale + guess.dy - TILE / 2);
    const side = 2 * reach + 1, scores = new Float32Array(side * side).fill(-1);
    let index = -1;
    for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
      const x = left + u - reach, y = top + v - reach;
      if (x < 0 || y < 0 || x + TILE > b.width || y + TILE > b.height) continue;
      const k = v * side + u;
      scores[k] = correlate(a, best.x, best.y, b, x, y, best.variance, mean);
      if (index < 0 || scores[k] > scores[index]) index = k;
    }
    if (index < 0) continue;
    const u = index % side, v = (index - u) / side;
    // Maximum na okraji hledání není nalezený vrchol.
    if (u === 0 || v === 0 || u === side - 1 || v === side - 1) { matches.push({ x: cx, y: cy, u: 0, v: 0, score: 0 }); continue; }
    matches.push({
      x: cx, y: cy, score: scores[index],
      u: left + u - reach + TILE / 2 + peak(scores[index - 1], scores[index], scores[index + 1]),
      v: top + v - reach + TILE / 2 + peak(scores[index - side], scores[index], scores[index + side]),
    });
  }
  return matches;
}

function leastSquares(matches: Match[]): Mapping {
  const n = matches.length, mean = { x: 0, y: 0, u: 0, v: 0 };
  for (const m of matches) { mean.x += m.x / n; mean.y += m.y / n; mean.u += m.u / n; mean.v += m.v / n; }
  let cross = 0, square = 0;
  for (const m of matches) {
    cross += (m.x - mean.x) * (m.u - mean.u) + (m.y - mean.y) * (m.v - mean.v);
    square += (m.x - mean.x) ** 2 + (m.y - mean.y) ** 2;
  }
  const scale = square ? cross / square : 1;
  return { scale, dx: mean.u - scale * mean.x, dy: mean.v - scale * mean.y };
}

const errorOf = (m: Match, map: Mapping) => Math.hypot(m.x * map.scale + map.dx - m.u, m.y * map.scale + map.dy - m.v);

/**
 * Měřítko a posun, na kterých se shodne většina políček z celé plochy.
 * `refine`: scéna už je ověřená, rozostřené pozadí smí na jemné úrovni mlčet.
 */
function fit(matches: Match[], tolerance: number, width: number, height: number, refine: boolean): Mapping | null {
  const usable = matches.filter(m => m.score >= MIN_SCORE);
  let inliers: Match[] = [];
  for (let i = 0; i < usable.length; i++) for (let j = i + 1; j < usable.length; j++) {
    if (Math.hypot(usable[i].x - usable[j].x, usable[i].y - usable[j].y) < Math.max(width, height) / 4) continue;
    const map = leastSquares([usable[i], usable[j]]);
    if (map.scale < 0.94 || map.scale > 1.06) continue;
    const agreeing = usable.filter(m => errorOf(m, map) <= tolerance);
    if (agreeing.length > inliers.length) inliers = agreeing;
  }
  if (inliers.length < 6 || inliers.length < (refine ? usable : matches).length * 0.6) return null;
  // Shoda jen v jednom rohu nic neříká o zbytku fotky.
  const xs = inliers.map(m => m.x), ys = inliers.map(m => m.y);
  if (Math.max(...xs) - Math.min(...xs) < width * 0.45 || Math.max(...ys) - Math.min(...ys) < height * 0.4) return null;
  return leastSquares(inliers);
}

export function registerImages(from: Gray, to: Gray): Mapping | null {
  if (Math.min(from.width, from.height, to.width, to.height) < 3 * TILE) return null;
  if ((from.width >= from.height) !== (to.width >= to.height)) return null;
  const fromSide = Math.max(from.width, from.height), toSide = Math.max(to.width, to.height);
  // Mapa mezi zmenšenými kopiemi se stejně dlouhou delší stranou.
  let relative: Mapping = IDENTITY, side = 0;
  for (const level of LEVELS) {
    const next = Math.min(level.side, fromSide, toSide);
    if (next === side) break;
    const a = shrink(from, next / fromSide), b = shrink(to, next / toSide);
    const grow = side ? next / side : 1;
    const guess = side ? { scale: relative.scale, dx: relative.dx * grow, dy: relative.dy * grow }
      : { scale: 1, dx: (b.width - a.width) / 2, dy: (b.height - a.height) / 2 };
    // Rozměry kopií jsou zaokrouhlené: srovnat obě osy na společné zmenšení.
    const ax = next / fromSide * from.width / a.width, ay = next / fromSide * from.height / a.height;
    const bx = next / toSide * to.width / b.width, by = next / toSide * to.height / b.height;
    const matches = matchTiles(edges(a), edges(b), guess, level.reach)
      .map(m => ({ x: m.x * ax, y: m.y * ay, u: m.u * bx, v: m.v * by, score: m.score }));
    const found = fit(matches, 1.5, a.width, a.height, level === LEVELS[2]);
    if (!found && level === LEVELS[2]) break; // Platí ověřená poloha z předchozí úrovně.
    if (!found) return null;
    relative = found; side = next;
  }
  const down = side / fromSide, up = toSide / side;
  const map = { scale: relative.scale * down * up, dx: relative.dx * up, dy: relative.dy * up };
  // Náhled v plném rozlišení je jen ořez: přesný posun o celé pixely, žádné převzorkování.
  if (Math.abs(map.scale - 1) * fromSide < 2.5) {
    const drift = (map.scale - 1) / 2;
    return { scale: 1, dx: Math.round(map.dx + drift * from.width), dy: Math.round(map.dy + drift * from.height) };
  }
  return map;
}
