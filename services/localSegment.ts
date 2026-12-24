// Chytré laso na hlavním vlákně: zmenšení fotky pro rozklad na dílky, kliky
// v souřadnicích fotky a výběry zpátky v rozlišení masky editoru.

import { REGION_SIDE } from '../utils/regionSelect';
import type { Frame } from '../utils/objectCut';

export interface SegmentCandidate {
  /** Kladné uvnitř výběru, záporné mimo; `width`×`height` přes celou fotku. */
  logits: Float32Array;
  width: number;
  height: number;
  area: number;
}

interface PendingJob {
  resolve: (value: any) => void;
  reject: (reason: Error) => void;
}

let worker: Worker | null = null;
let seq = 0;
const jobs = new Map<number, PendingJob>();

const getWorker = () => {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/segment.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data;
    const job = jobs.get(msg.id);
    if (!job) return;
    jobs.delete(msg.id);
    if (msg.type === 'error') job.reject(new Error(msg.error));
    else job.resolve(msg);
  };
  worker.onerror = (event) => {
    const error = new Error(`SEGMENT_WORKER_CRASHED: ${event.message || 'unknown'}`);
    jobs.forEach((job) => job.reject(error));
    jobs.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
};

const send = <T>(message: Record<string, unknown>, transfer: Transferable[] = []) =>
  new Promise<T>((resolve, reject) => {
    const id = ++seq;
    jobs.set(id, { resolve, reject });
    getWorker().postMessage({ ...message, id }, transfer);
  });

/**
 * „Přečte" fotku: rozklad na dílky jednou na verzi obsahu (u stejného `key` nic nedělá).
 * @param key musí se změnit, kdykoli se změní obsah plátna (retuš, jiná fotka).
 */
export const encodeForSegment = async (source: HTMLCanvasElement, key: string) => {
  const scale = Math.min(1, REGION_SIDE / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  c.width = c.height = 1;
  const msg = await send<{ ms: number }>({ type: 'prepare', key, rgba, width, height }, [rgba.buffer]);
  return msg.ms;
};

/**
 * Oblast pod kliknutým bodem. Vrací až tři výběry seřazené od nejmenšího
 * (část, objekt, celek) a index toho s nejvýraznější hranicí.
 */
export const segmentAt = async (
  key: string,
  point: { x: number; y: number },
  imageWidth: number,
  imageHeight: number,
): Promise<{ candidates: SegmentCandidate[]; best: number }> => {
  const msg = await send<{ width: number; height: number; best: number; candidates: { logits: Float32Array; area: number }[] }>({
    type: 'select', key, fx: point.x / imageWidth, fy: point.y / imageHeight,
  });
  return {
    best: msg.best,
    candidates: msg.candidates.map(c => ({ logits: c.logits, area: c.area, width: msg.width, height: msg.height })),
  };
};

/**
 * Výběr → binární maska v rozlišení `width`×`height`. Zvětšují se hodnoty
 * (hladce), ne už prahovaná maska — okraj se pak zaoblí místo schodů.
 */
export const renderSegmentMask = (candidate: SegmentCandidate, width: number, height: number): HTMLCanvasElement => {
  const small = document.createElement('canvas');
  small.width = candidate.width;
  small.height = candidate.height;
  const data = new ImageData(candidate.width, candidate.height);
  const { logits } = candidate;
  for (let i = 0; i < logits.length; i++) data.data[i * 4 + 3] = Math.round(255 / (1 + Math.exp(-logits[i])));
  small.getContext('2d')!.putImageData(data, 0, 0);

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, width, height);
  small.width = small.height = 1;
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const on = d[i + 3] > 127;
    // Barva jako u štětce, ať výběr vypadá stejně jako namalovaná maska.
    d[i] = 214;
    d[i + 1] = 92;
    d[i + 2] = 255;
    d[i + 3] = on ? 255 : 0;
  }
  ctx.putImageData(img, 0, 0);
  return out;
};

/** Připraví výřez fotky pro hledání obrysu objektu (nástroj Přidat). */
export const openObject = (rgba: Uint8ClampedArray, width: number, height: number) =>
  send<unknown>({ type: 'object-open', rgba, width, height }, [rgba.buffer]);

/** Obrys objektu v rámečku připraveného výřezu; 1 = objekt. Null, když v něm nic zřetelného není. */
export const cutOpenObject = async (frame: Frame, hints: Uint8Array): Promise<Uint8Array | null> =>
  (await send<{ inside: Uint8Array | null }>({ type: 'object-cut', frame, hints })).inside;
