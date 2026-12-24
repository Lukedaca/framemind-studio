// Přenos retuše a ořezu na nové vyvolání téhož RAW. Nic nezapisuje do historie:
// vrací hotovou revizi, kterou editor potvrdí jedním krokem, nebo skončí chybou.

import type { CropCoordinates, RetouchLayer, RetouchOp } from '../types';
import { encodeCanvas, inpaintRegion } from './localInpaint';
import { sampleRetouch } from './sampleRetouch';
import { storePatch } from './retouchStack';
import { loadSprite, renderInsert, type LoadedSprite } from './insertObject';
import { IDENTITY, isIdentity, registerImages, type Gray, type Mapping } from '../utils/registerImage';
import { MAX_MASK_SIDE } from '../utils/inpaintMath';

const make = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  return canvas;
};

const decode = async (blob: Blob) => {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = make(bitmap.width, bitmap.height);
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0);
    return canvas;
  } finally { bitmap.close(); }
};

const gray = async (blob: Blob): Promise<Gray> => {
  const canvas = await decode(blob);
  const { width, height } = canvas, ctx = canvas.getContext('2d')!;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 256) {
    const strip = ctx.getImageData(0, y, width, Math.min(256, height - y)).data;
    for (let i = 0, p = y * width; i < strip.length; i += 4, p++) data[p] = (54 * strip[i] + 183 * strip[i + 1] + 19 * strip[i + 2]) >> 8;
  }
  canvas.width = canvas.height = 1;
  return { data, width, height };
};

/**
 * Kde leží stará kopie v nové. `sameDecoder` = obě vznikly vyvoláním téhož RAW,
 * tam rozhodují rozměry. Jinak se poloha ověřuje z obrazu. Null = neověřeno.
 */
export async function matchGeometry(from: File, to: File, sameDecoder: boolean): Promise<Mapping | null> {
  if (sameDecoder) {
    const [a, b] = await Promise.all([createImageBitmap(from), createImageBitmap(to)]);
    const equal = a.width === b.width && a.height === b.height;
    a.close(); b.close();
    return equal ? IDENTITY : null;
  }
  const old = await gray(from);
  return registerImages(old, await gray(to));
}

export function mapCrop(crop: CropCoordinates, map: Mapping, width: number, height: number): CropCoordinates {
  const x = Math.min(width - 1, Math.max(0, Math.round(crop.x * map.scale + map.dx)));
  const y = Math.min(height - 1, Math.max(0, Math.round(crop.y * map.scale + map.dy)));
  return {
    x, y,
    width: Math.max(1, Math.min(width - x, Math.round(crop.width * map.scale))),
    height: Math.max(1, Math.min(height - y, Math.round(crop.height * map.scale))),
  };
}

/** Přepočte uložený tah do souřadnic nového základu. */
async function mapOp(op: RetouchOp, map: Mapping, width: number, height: number): Promise<{ op: RetouchOp; mask: HTMLCanvasElement }> {
  const mask = await decode(op.mask);
  if (isIdentity(map) && op.width === width && op.height === height) return { op, mask };
  const fit = Math.min(1, MAX_MASK_SIDE / Math.max(width, height));
  const next = make(Math.max(1, Math.round(width * fit)), Math.max(1, Math.round(height * fit)));
  const ctx = next.getContext('2d', { willReadFrequently: true })!;
  const kx = next.width / width, ky = next.height / height;
  ctx.setTransform(op.width / mask.width * map.scale * kx, 0, 0, op.height / mask.height * map.scale * ky, map.dx * kx, map.dy * ky);
  ctx.drawImage(mask, 0, 0);
  ctx.resetTransform();
  mask.width = mask.height = 1;
  const blob = await new Promise<Blob>((resolve, reject) => next.toBlob(b => b ? resolve(b) : reject(new Error('PNG'))));
  const point = (p: { x: number; y: number }) => ({ x: p.x * map.scale + map.dx, y: p.y * map.scale + map.dy });
  const moved = { ...op, mask: blob, width, height };
  if (moved.tool === 'sample') moved.stroke = { source: point(moved.stroke.source), target: point(moved.stroke.target) };
  if (moved.tool === 'insert') moved.place = { ...moved.place, ...point(moved.place), scale: moved.place.scale * map.scale };
  return { op: moved, mask: next };
}

async function insertAgain(canvas: HTMLCanvasElement, op: Extract<RetouchOp, { tool: 'insert' }>) {
  let loaded: LoadedSprite | null = null;
  try {
    loaded = await loadSprite(op.sprite);
    return renderInsert(canvas, loaded, op.place);
  } finally { loaded?.image.close(); loaded?.shadow?.close(); }
}

export interface ReplayOptions {
  isCancelled: () => boolean;
  onProgress: (current: number, total: number) => void;
}

/**
 * Znovu spočítá tahy v původním pořadí a s původním krytím. Vrstvy bez uloženého
 * postupu (před 0.2.4) zůstávají bajtově stejné; volat s nimi jen při shodné geometrii.
 */
export async function replayRetouch(base: File, layers: RetouchLayer[], map: Mapping, options: ReplayOptions) {
  const canvas = await decode(base), ctx = canvas.getContext('2d')!;
  const stop = () => { if (options.isCancelled()) throw new DOMException('Stopped', 'AbortError'); };
  const next: RetouchLayer[] = [];
  try {
    for (const [index, layer] of layers.entries()) {
      stop();
      options.onProgress(index + 1, layers.length);
      ctx.globalAlpha = layer.opacity / 100;
      if (!layer.op) {
        if (!isIdentity(map)) throw new Error('RETOUCH_NOT_REPLAYABLE');
        const patch = await createImageBitmap(layer.patch);
        ctx.drawImage(patch, layer.x, layer.y);
        patch.close();
        next.push(layer);
        continue;
      }
      const { op, mask } = await mapOp(layer.op, map, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
      try {
        const patch = op.tool === 'sample'
          ? sampleRetouch(canvas, mask, op.stroke, op.heal, op.strength, op.perspective)
          : op.tool === 'insert' ? await insertAgain(canvas, op)
          : await inpaintRegion(canvas, mask, { hardness: op.hardness, strength: op.strength, context: op.context, harmonize: op.harmonize, isCancelled: options.isCancelled });
        stop();
        if (!patch) throw new Error('RETOUCH_OUTSIDE_PHOTO');
        next.push({ ...await storePatch(patch.layer, patch.x, patch.y), opacity: layer.opacity, op });
        ctx.globalAlpha = layer.opacity / 100;
        ctx.drawImage(patch.layer, patch.x, patch.y);
        patch.layer.width = patch.layer.height = 1;
      } finally { mask.width = mask.height = 1; }
    }
    ctx.globalAlpha = 1;
    stop();
    return { file: layers.length ? await encodeCanvas(canvas, base.name) : base, layers: next, width: canvas.width, height: canvas.height };
  } catch (error) {
    stop(); // Zrušení uvnitř výplně hlásit jako zrušení, ne jako chybu.
    throw error;
  } finally { canvas.width = canvas.height = 1; }
}
