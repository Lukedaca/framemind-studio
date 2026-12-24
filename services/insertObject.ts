// Vložení objektu: z výběru ve zdrojové fotce udělá čistý výřez a do cílové
// fotky ho vykreslí se světlem, ostrostí, zrnem a stínem místa, kam patří.

import { applyGain, grainLevel, groundShadow, lightGain, refineMatte, sceneLight, type SceneLight } from '../utils/composite';
import { measureDepth } from '../utils/cullingDepth';
import { maskBoundingBox, mulberry32 } from '../utils/inpaintMath';
import type { ObjectPlacement, ObjectSprite } from '../types';

const make = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};
const context = (canvas: HTMLCanvasElement) => canvas.getContext('2d', { willReadFrequently: true })!;
const free = (...canvases: (HTMLCanvasElement | null)[]) => { for (const c of canvases) if (c) c.width = c.height = 1; };

/** Vložený objekt nepotřebuje víc pixelů, než kolik jich dostane na fotce. */
const MAX_SPRITE_SIDE = 2400;
const LIGHT_SIDE = 256;

const wholeLight = (source: HTMLCanvasElement) => {
  const k = LIGHT_SIDE / Math.max(source.width, source.height);
  const small = make(source.width * k, source.height * k), ctx = context(small);
  ctx.drawImage(source, 0, 0, small.width, small.height);
  const light = sceneLight(ctx.getImageData(0, 0, small.width, small.height).data, () => true);
  free(small);
  return light;
};

/** Neostrost nejostřejších obrysů v oblasti (px fotky); null, když tam žádné nejsou. */
const edgeBlur = (canvas: HTMLCanvasElement, usable?: (x: number, y: number) => boolean): number | null => {
  const ctx = context(canvas), blurs: number[] = [];
  measureDepth({
    width: canvas.width, height: canvas.height,
    read: (x, y, w, h, outW, outH) => {
      if (w === outW && h === outH) return ctx.getImageData(x, y, w, h).data;
      const small = make(outW, outH), c = context(small);
      c.imageSmoothingQuality = 'high';
      c.drawImage(canvas, x, y, w, h, 0, 0, outW, outH);
      const { data } = c.getImageData(0, 0, outW, outH);
      free(small);
      return data;
    },
  }, edge => { if (!usable || usable(edge.x, edge.y)) blurs.push(edge.blur); });
  if (blurs.length < 8) return null;
  blurs.sort((a, b) => a - b);
  return blurs[Math.floor(blurs.length * 0.25)];
};

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG'))), 'image/png'));

/** Vyřízne vybraný objekt i s jeho stínem. `mask` pokrývá oblast `region` zdrojové fotky. */
export async function takeObject(source: HTMLCanvasElement, mask: HTMLCanvasElement, region: { x: number; y: number; width: number; height: number }, sourceId: string): Promise<ObjectSprite | null> {
  const mctx = mask.getContext('2d')!;
  const rgba = mctx.getImageData(0, 0, mask.width, mask.height).data;
  const coarse = new Uint8Array(mask.width * mask.height);
  for (let i = 0; i < coarse.length; i++) coarse[i] = rgba[i * 4 + 3];
  const box = maskBoundingBox(coarse, mask.width, mask.height, 127);
  if (!box || box.width < 3 || box.height < 3) return null;
  const kx = region.width / mask.width, ky = region.height / mask.height;
  const bx = region.x + box.x * kx, by = region.y + box.y * ky;
  // Okraj navíc: pozadí pro odečtení lemu a místo pro stín.
  const pad = 0.4 * Math.max(box.width * kx, box.height * ky) + 8;
  const x = Math.max(0, Math.floor(bx - pad)), y = Math.max(0, Math.floor(by - pad * 0.3));
  const right = Math.min(source.width, Math.ceil(bx + box.width * kx + pad)), bottom = Math.min(source.height, Math.ceil(by + box.height * ky + pad));
  const scale = Math.min(1, MAX_SPRITE_SIDE / Math.max(right - x, bottom - y));
  const crop = make((right - x) * scale, (bottom - y) * scale), ctx = context(crop);
  const { width: w, height: h } = crop;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x, y, right - x, bottom - y, 0, 0, w, h);
  const cover = make(w, h), cctx = context(cover);
  cctx.imageSmoothingQuality = 'high';
  cctx.drawImage(mask, (region.x - x) * scale, (region.y - y) * scale, region.width * scale, region.height * scale);
  const coverData = cctx.getImageData(0, 0, w, h).data;
  const inside = new Float32Array(w * h);
  for (let i = 0; i < inside.length; i++) inside[i] = coverData[i * 4 + 3] / 255;

  const pixels = ctx.getImageData(0, 0, w, h);
  const shadow = groundShadow(pixels.data, w, h, inside);
  const surround = sceneLight(pixels.data, i => inside[i] < 0.02);
  const blur = edgeBlur(crop, (ex, ey) => {
    const i = Math.round(ey) * w + Math.round(ex);
    return inside[i] > 0.2;
  });
  const cut = refineMatte(pixels.data, w, h, inside, clampRadius(Math.max(w, h) / 300));
  ctx.clearRect(0, 0, w, h);
  ctx.putImageData(new ImageData(cut as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  const image = await toBlob(crop);
  let shade: Blob | undefined;
  if (shadow) {
    const layer = cctx.createImageData(w, h);
    for (let i = 0; i < shadow.length; i++) layer.data[i * 4 + 3] = Math.round(255 * Math.min(0.85, shadow[i]));
    cctx.putImageData(layer, 0, 0);
    shade = await toBlob(cover);
  }
  const scene = wholeLight(source);
  free(crop, cover);
  return { image, shadow: shade, width: w, height: h, sourceId, sourceWidth: right - x, photoWidth: source.width, photoHeight: source.height,
    box: { x: (bx - x) * scale, y: (by - y) * scale, width: box.width * kx * scale, height: box.height * ky * scale },
    originX: x + (right - x) / 2, originY: y + (bottom - y) / 2, scene, surround, blur };
}

const clampRadius = (r: number) => Math.min(9, Math.max(2, r));

export interface LoadedSprite { sprite: ObjectSprite; image: ImageBitmap; shadow: ImageBitmap | null }
export const loadSprite = async (sprite: ObjectSprite): Promise<LoadedSprite> => ({
  sprite, image: await createImageBitmap(sprite.image), shadow: sprite.shadow ? await createImageBitmap(sprite.shadow) : null,
});

/** Měřítko, při kterém objekt na nové fotce zabere stejný díl jako na své. */
export const naturalScale = (sprite: ObjectSprite, photoWidth: number) =>
  sprite.sourceWidth / sprite.width * photoWidth / sprite.photoWidth;

/** Výchozí místo: stejné jako na zdrojové fotce, u téže fotky hned vedle originálu. */
export function startPlace(sprite: ObjectSprite, photo: { width: number; height: number }, samePhoto: boolean): ObjectPlacement {
  const scale = naturalScale(sprite, photo.width), k = photo.width / sprite.photoWidth;
  let x = sprite.originX * k;
  if (samePhoto) {
    const step = sprite.box.width * scale * 1.25;
    x += x + step + sprite.box.width * scale / 2 < photo.width ? step : -step;
  }
  return { x, y: Math.min(photo.height, sprite.originY / sprite.photoHeight * photo.height), scale, rotation: 0, flip: false, match: 1, brightness: 0, shadow: 1 };
}

export interface InsertPatch { layer: HTMLCanvasElement; x: number; y: number; ms: number }

/** Vykreslí objekt na místo v cílové fotce. Vrstva nese objekt i jeho stín, fotka se nemění. */
export function renderInsert(target: HTMLCanvasElement, loaded: LoadedSprite, place: ObjectPlacement): InsertPatch | null {
  const started = performance.now();
  const { sprite, image, shadow } = loaded;
  const w = sprite.width * place.scale, h = sprite.height * place.scale;
  const cos = Math.cos(place.rotation), sin = Math.sin(place.rotation);
  const hw = (Math.abs(cos) * w + Math.abs(sin) * h) / 2 + 12, hh = (Math.abs(sin) * w + Math.abs(cos) * h) / 2 + 12;
  const x = Math.max(0, Math.floor(place.x - hw)), y = Math.max(0, Math.floor(place.y - hh));
  const right = Math.min(target.width, Math.ceil(place.x + hw)), bottom = Math.min(target.height, Math.ceil(place.y + hh));
  if (right - x < 2 || bottom - y < 2) return null;
  const width = right - x, height = bottom - y;

  const draw = (ctx: CanvasRenderingContext2D, bitmap: ImageBitmap) => {
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(place.x - x, place.y - y);
    ctx.rotate(place.rotation);
    ctx.scale(place.flip ? -1 : 1, 1);
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
    ctx.restore();
  };

  const ground = make(width, height), gctx = context(ground);
  gctx.drawImage(target, x, y, width, height, 0, 0, width, height);
  const groundPixels = gctx.getImageData(0, 0, width, height).data;
  const object = make(width, height), octx = context(object);

  // Ostrost: vložený objekt smí být nanejvýš tak ostrý jako místo, kam patří.
  const placeBlur = place.match > 0 ? edgeBlur(ground) : null;
  const own = sprite.blur === null ? null : sprite.blur * place.scale;
  const extra = placeBlur !== null && own !== null && placeBlur > own * 1.15 ? Math.min(8, Math.sqrt(placeBlur ** 2 - own ** 2)) * place.match : 0;
  if (extra > 0.35) octx.filter = `blur(${extra}px)`;
  draw(octx, image);
  octx.filter = 'none';

  const data = octx.getImageData(0, 0, width, height), pixels = data.data;
  let covered = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 8) covered++;
  if (!covered) { free(ground, object); return null; }

  // Světlo: z jedné fotky do druhé celkově, uvnitř fotky podle okolí obou míst.
  const surround = sceneLight(groundPixels, i => pixels[i * 4 + 3] < 8);
  const scene = wholeLight(target);
  const pair = (a: SceneLight | null, b: SceneLight | null): [SceneLight, SceneLight] | null => (a && b ? [a, b] : null);
  const gain = lightGain(pair(sprite.scene, scene), pair(sprite.surround, surround), place.match);
  const bright = 2 ** (place.brightness / 50);
  applyGain(pixels, gain.map(g => g * bright) as [number, number, number]);

  // Zrno: zmenšení a rozostření ho z objektu odebraly, fotka kolem ho má dál.
  const wanted = grainLevel(groundPixels, width, height), have = grainLevel(pixels, width, height, i => pixels[i * 4 + 3] > 250);
  if (place.match > 0 && wanted !== null && have !== null && wanted > have * 1.1) {
    const add = Math.min(12, Math.sqrt(wanted ** 2 - have ** 2)) * place.match;
    const random = mulberry32((Math.round(place.x) * 31 + Math.round(place.y)) | 0);
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 8) continue;
      const noise = (random() + random() + random() - 1.5) * 2 * add;
      pixels[i] += noise; pixels[i + 1] += noise; pixels[i + 2] += noise;
    }
  }
  octx.putImageData(data, 0, 0);

  const layer = make(width, height), lctx = context(layer);
  if (shadow && place.shadow > 0) {
    lctx.globalAlpha = Math.min(1, place.shadow);
    draw(lctx, shadow);
    lctx.globalAlpha = 1;
  }
  lctx.drawImage(object, 0, 0);
  free(ground, object);
  return { layer, x, y, ms: performance.now() - started };
}
