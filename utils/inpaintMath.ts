// Čistá matika lokální retuše (bez DOM), aby šla testovat v Node.
//
// Výplň (utils/patchFill.ts) pracuje přímo v rozlišení fotky. Z fotky se vyřízne
// jen díra s okolím, odkud se smí brát materiál; zpátky se vloží POUZE pixely
// pod maskou — zbytek fotky zůstane bajtově původní.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type InpaintContext = 'auto' | 'detail' | 'wide';

/** Delší strana masky retuše v px. */
export const MAX_MASK_SIDE = 2048;

/** Náhoda se semínkem: uložený tah musí při přepočtu dát stejný výsledek. */
export const mulberry32 = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Okraj kolem díry, odkud se bere materiál — násobek delší strany díry. */
export const CONTEXT_MARGIN: Record<InpaintContext, number> = { detail: 0.6, auto: 1.1, wide: 2 };
/** Nejmenší okraj v px, aby i drobná skvrna měla z čeho brát. */
export const MIN_CONTEXT_MARGIN_PX = 48;

/** Výřez = díra + okraj podle volby okolí, oříznutý na fotku. Nemusí být čtverec. */
export const computeFillCrop = (hole: Rect, imageWidth: number, imageHeight: number, context: InpaintContext = 'auto'): Rect => {
  const margin = Math.max(MIN_CONTEXT_MARGIN_PX, Math.round(Math.max(hole.width, hole.height) * CONTEXT_MARGIN[context]));
  const x = Math.max(0, hole.x - margin);
  const y = Math.max(0, hole.y - margin);
  return {
    x, y,
    width: Math.min(imageWidth, hole.x + hole.width + margin) - x,
    height: Math.min(imageHeight, hole.y + hole.height + margin) - y,
  };
};

/**
 * Rozšíření díry v px fotky. Rozostřený objekt má lem, který přesahuje to, co
 * uživatel přetřel; čím větší objekt, tím větší lem. Změřeno na IMG_7138:
 * hlava 280 px před rozmazaným davem nechala bez rozšíření tmavý prstenec.
 */
export const fillDilation = (hole: Rect) => Math.max(4, Math.round(Math.max(hole.width, hole.height) * 0.05));

/**
 * Nad touto plochou díry (px) se výřez před výplní zmenší — výpočet roste
 * s plochou díry (~30 µs/px na i5-11400H). 300 000 px ≈ 3–9 s.
 */
export const MAX_FILL_HOLE_PX = 300_000;

export const fillWorkScale = (holePixels: number) =>
  holePixels <= MAX_FILL_HOLE_PX ? 1 : Math.sqrt(MAX_FILL_HOLE_PX / holePixels);

// Obdélník kolem všech pixelů masky nad prahem. `alpha` je jeden bajt na pixel.
export const maskBoundingBox = (
  alpha: ArrayLike<number>,
  width: number,
  height: number,
  threshold = 0,
): Rect | null => {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (alpha[row + x] > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
};

// Binární maska 0/1 → rozšířená o `radius` pixelů (čtvercové jádro, dva
// separabilní průchody). Když okraj masky těsně obkresluje objekt, jeho
// rozmazaný lem zůstane mimo díru a výplň ho protáhne dovnitř.
export const dilateMask = (
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array => {
  if (radius <= 0) return mask.slice();
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let last = -Infinity;
    // Poslední pozice jedničky zleva a nejbližší zprava — O(n) na řádek.
    const nextOn = new Int32Array(width).fill(-1);
    let next = -1;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[row + x]) next = x;
      nextOn[x] = next;
    }
    for (let x = 0; x < width; x++) {
      if (mask[row + x]) last = x;
      const right = nextOn[x];
      if (x - last <= radius || (right >= 0 && right - x <= radius)) horizontal[row + x] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    const nextOn = new Int32Array(height).fill(-1);
    let next = -1;
    for (let y = height - 1; y >= 0; y--) {
      if (horizontal[y * width + x]) next = y;
      nextOn[y] = next;
    }
    for (let y = 0; y < height; y++) {
      if (horizontal[y * width + x]) last = y;
      const below = nextOn[y];
      if (y - last <= radius || (below >= 0 && below - y <= radius)) out[y * width + x] = 1;
    }
  }
  return out;
};

// Směrodatná odchylka (po kanálech) jemné struktury = zrna: rozdíl obrazu
// a jeho lehce rozmazané verze, jen na vybraných pixelech. `step` řídne vzorek.
export const grainSigma = (
  rgba: ArrayLike<number>,
  blurred: ArrayLike<number>,
  pick: (pixel: number) => boolean,
  pixels: number,
  step = 1,
): [number, number, number] | null => {
  const sum = [0, 0, 0];
  const sq = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < pixels; i += step) {
    if (!pick(i)) continue;
    for (let c = 0; c < 3; c++) {
      const d = rgba[i * 4 + c] - blurred[i * 4 + c];
      sum[c] += d;
      sq[c] += d * d;
    }
    n++;
  }
  if (n < 64) return null;
  return [0, 1, 2].map((c) => Math.sqrt(Math.max(0, sq[c] / n - (sum[c] / n) ** 2))) as [number, number, number];
};

// Kolik zrna přidat do doplněné plochy, aby měla stejné jako okolí:
// rozptyly se sčítají, takže chybějící část je sqrt(okolí² − doplnění²).
export const missingGrain = (around: number[], filled: number[]): [number, number, number] =>
  [0, 1, 2].map((c) => Math.sqrt(Math.max(0, around[c] ** 2 - filled[c] ** 2))) as [number, number, number];
