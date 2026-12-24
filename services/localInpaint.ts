// Retuš štětcem bez modelu: výřez kolem masky → vlastní výplň z pixelů téže
// fotky (utils/patchFill.ts) ve web workeru → doplněné pixely zpátky do fotky.
// Mimo masku zůstává fotka nedotčená. Pracovní verze je bezeztrátové PNG;
// JPEG vzniká až při exportu.

import {
  computeFillCrop,
  dilateMask,
  fillDilation,
  fillWorkScale,
  grainSigma,
  maskBoundingBox,
  missingGrain,
  mulberry32,
  type InpaintContext,
  type Rect,
} from '../utils/inpaintMath';
import { planInpaintRegions } from '../utils/inpaintRegions';
import { harmonizeInpaintBoundary } from '../utils/inpaintBlend';

interface PendingJob {
  resolve: (value: { result: Uint8ClampedArray; ms: number }) => void;
  reject: (reason: Error) => void;
}

let worker: Worker | null = null;
let seq = 0;
const jobs = new Map<number, PendingJob>();

const resetWorker = (error: Error) => {
  jobs.forEach(job => job.reject(error));
  jobs.clear();
  worker?.terminate();
  worker = null;
};

const getWorker = () => {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/fill.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data;
    const job = jobs.get(msg.id);
    if (!job) return;
    jobs.delete(msg.id);
    if (msg.type === 'error') job.reject(new Error(msg.error));
    else job.resolve({ result: msg.result, ms: msg.ms });
  };
  // Pád workeru (typicky paměť): odmítnout rozběhnuté a příště začít s čistým.
  worker.onerror = (event) => resetWorker(new Error(`FILL_WORKER_CRASHED: ${event.message || 'unknown'}`));
  return worker;
};

const runFill = (rgba: Uint8ClampedArray, width: number, height: number, hole: Uint8Array, seed: number) =>
  new Promise<{ result: Uint8ClampedArray; ms: number }>((resolve, reject) => {
    const id = ++seq;
    jobs.set(id, { resolve, reject });
    // `hole` se ještě použije na ořez výsledku → kopie; obraz se předává bez kopie.
    getWorker().postMessage({ id, rgba, width, height, hole: hole.slice(), seed }, [rgba.buffer]);
  });

const canvas = (width: number, height: number) => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
};

export const outputType = (_file: File) => 'image/png' as const;

/** Doplněný kus fotky: vrstva s průhledností mimo masku, vkládá se na (x, y). */
export interface InpaintPatch {
  layer: HTMLCanvasElement;
  x: number;
  y: number;
  ms: number;
  regions: InpaintRegionInfo[];
}

export interface InpaintRegionInfo {
  crop: Rect;
  /** 1 = plné rozlišení; menší = velká díra se počítala zmenšená. */
  scale: number;
  ms: number;
}

export interface BlendOptions {
  /** 0–1: měkký okraj bere váhu z alfy masky, tvrdý z díry s okrajem. */
  hardness: number;
  /** 0–1: kolik doplnění se použije. */
  strength: number;
  /** Kolik okolí smí výplň použít jako zdroj materiálu. */
  context?: InpaintContext;
  harmonize?: boolean;
  /** Stop before starting another region when the editor has moved to another image. */
  isCancelled?: () => boolean;
}

// Alfa masky pod touto hodnotou do díry nepatří — jen dozvuk měkkého okraje.
const HOLE_ALPHA_THRESHOLD = 12;

/** Read and label a stroke once, even when several contexts are compared. */
export const prepareInpaintMask = (source: HTMLCanvasElement, maskCanvas: HTMLCanvasElement) => {
  const mw = maskCanvas.width;
  const mh = maskCanvas.height;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!maskCtx || !mw || !mh) throw new Error('EMPTY_MASK');
  const maskRgba = maskCtx.getImageData(0, 0, mw, mh).data;
  const alpha = new Uint8Array(mw * mh);
  for (let i = 0; i < alpha.length; i++) alpha[i] = maskRgba[i * 4 + 3];
  if (!maskBoundingBox(alpha, mw, mh, HOLE_ALPHA_THRESHOLD)) throw new Error('EMPTY_MASK');

  const W = source.width;
  const H = source.height;
  if (!W || !H) throw new Error('INPAINT_EMPTY_SOURCE');
  const sx = W / mw;
  const sy = H / mh;
  // Tahy, jejichž rozšíření a okolí se překrývají, se počítají společně.
  const padding = Math.ceil(64 / Math.min(sx, sy)) + 2;
  const { labels, regions } = planInpaintRegions(alpha, mw, mh, HOLE_ALPHA_THRESHOLD, { padding });
  if (!regions.length) throw new Error('EMPTY_MASK');
  return { mw, mh, W, H, sx, sy, alpha, labels, regions };
};

type PreparedMask = ReturnType<typeof prepareInpaintMask>;

const planFillCrops = (prepared: PreparedMask, context: InpaintContext = 'auto') => {
  const { regions, sx, sy, W, H } = prepared;
  return regions.map(region => {
    const box = region.box;
    const x = Math.floor(box.x * sx);
    const y = Math.floor(box.y * sy);
    const fullBox = { x, y, width: Math.min(W, Math.ceil((box.x + box.width) * sx)) - x, height: Math.min(H, Math.ceil((box.y + box.height) * sy)) - y };
    const dilation = fillDilation(fullBox);
    const holeBox = { x: fullBox.x - dilation, y: fullBox.y - dilation, width: fullBox.width + 2 * dilation, height: fullBox.height + 2 * dilation };
    return { region, dilation, crop: computeFillCrop(holeBox, W, H, context) };
  });
};

export const inpaintVariantKey = (prepared: PreparedMask, context: InpaintContext) =>
  JSON.stringify(planFillCrops(prepared, context).map(({ crop }) => crop));

/**
 * Spočítá jen doplněné výřezy. Fotku nedekóduje ani nekóduje — zdrojem je
 * plátno, které editor už drží v paměti, a výsledek se do něj rovnou vloží.
 */
export const inpaintRegion = async (
  source: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  blend: BlendOptions = { hardness: 1, strength: 1 },
  prepared?: PreparedMask,
): Promise<InpaintPatch> => {
  if (blend.isCancelled?.()) throw new Error('INPAINT_CANCELLED');
  const mask = prepared ?? prepareInpaintMask(source, maskCanvas);
  const { mw, mh, alpha, labels } = mask;
  const plans = planFillCrops(mask, blend.context);
  const left = Math.min(...plans.map(p => p.crop.x));
  const top = Math.min(...plans.map(p => p.crop.y));
  const right = Math.max(...plans.map(p => p.crop.x + p.crop.width));
  const bottom = Math.max(...plans.map(p => p.crop.y + p.crop.height));
  const combined = plans.length > 1 ? canvas(right - left, bottom - top) : null;
  const combinedCtx = combined?.getContext('2d');
  const regionMask = canvas(mw, mh);
  const regionCtx = regionMask.getContext('2d')!;
  const measurements: InpaintRegionInfo[] = [];
  try {
    for (const { region, dilation, crop } of plans) {
      if (blend.isCancelled?.()) throw new Error('INPAINT_CANCELLED');
      const box = region.box;
      regionCtx.clearRect(0, 0, mw, mh);
      const isolated = regionCtx.createImageData(box.width, box.height);
      for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
        const index = (box.y + y) * mw + box.x + x;
        if (labels[index] === region.id) isolated.data[(y * box.width + x) * 4 + 3] = alpha[index];
      }
      regionCtx.putImageData(isolated, box.x, box.y);
      const patch = await fillCrop(source, regionMask, crop, dilation, blend);
      if (blend.isCancelled?.()) {
        patch.layer.width = patch.layer.height = 1;
        throw new Error('INPAINT_CANCELLED');
      }
      measurements.push(...patch.regions);
      if (!combined) return patch;
      combinedCtx!.drawImage(patch.layer, crop.x - left, crop.y - top);
      patch.layer.width = patch.layer.height = 1;
    }
    return {
      layer: combined!, x: left, y: top,
      ms: measurements.reduce((sum, region) => sum + region.ms, 0),
      regions: measurements,
    };
  } catch (error) {
    if (combined) combined.width = combined.height = 1;
    throw error;
  } finally {
    regionMask.width = regionMask.height = 1;
  }
};

// Velká díra se počítá zmenšená; zvětšená výplň je hladší než fotka kolem.
// Přidá se jí zrno změřené v prstenci kolem díry.
const addMissingGrain = (layer: HTMLCanvasElement, original: HTMLCanvasElement, hole: Uint8Array, holeScale: number, seed: number) => {
  const w = layer.width;
  const h = layer.height;
  const pixels = w * h;
  const blurOf = (c: HTMLCanvasElement) => {
    const b = canvas(w, h);
    const ctx = b.getContext('2d', { willReadFrequently: true })!;
    ctx.filter = 'blur(1.2px)';
    ctx.drawImage(c, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const layerCtx = layer.getContext('2d', { willReadFrequently: true })!;
  const layerData = layerCtx.getImageData(0, 0, w, h);
  const orig = original.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const hw = Math.round(w * holeScale);
  const holeAt = (i: number) => hole[Math.min(hole.length - 1, Math.floor((Math.floor(i / w) * holeScale)) * hw + Math.floor((i % w) * holeScale))];
  const step = Math.max(1, Math.floor(pixels / 400_000));
  const around = grainSigma(orig, blurOf(original), i => !holeAt(i), pixels, step);
  const filled = grainSigma(layerData.data, blurOf(layer), i => !!holeAt(i), pixels, step);
  if (!around || !filled) return;
  const add = missingGrain(around, filled);
  if (add[0] + add[1] + add[2] < 0.3) return;
  // Součet tří rovnoměrných čísel (0–1) minus 1,5 ≈ Gauss s odchylkou 0,5; ×2 = 1.
  const random = mulberry32(seed);
  const gauss = () => (random() + random() + random() - 1.5) * 2;
  const norm = 1 / Math.sqrt(0.8 ** 2 + 0.45 ** 2);
  const d = layerData.data;
  for (let i = 0; i < pixels; i++) {
    if (!holeAt(i)) continue;
    const luma = 0.8 * gauss();
    for (let c = 0; c < 3; c++) d[i * 4 + c] += (luma + 0.45 * gauss()) * norm * add[c];
  }
  layerCtx.putImageData(layerData, 0, 0);
};

/** One coherent hole per crop. */
const fillCrop = async (
  source: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  crop: Rect,
  dilation: number,
  blend: BlendOptions,
): Promise<InpaintPatch> => {
  const sx = source.width / maskCanvas.width;
  const sy = source.height / maskCanvas.height;
  const maskCrop = { x: crop.x / sx, y: crop.y / sy, width: crop.width / sx, height: crop.height / sy };

  // Odhad plochy díry v plném rozlišení → případné zmenšení výřezu.
  const probe = canvas(crop.width, crop.height);
  const probeCtx = probe.getContext('2d', { willReadFrequently: true })!;
  probeCtx.drawImage(maskCanvas, maskCrop.x, maskCrop.y, maskCrop.width, maskCrop.height, 0, 0, crop.width, crop.height);
  const probeAlpha = probeCtx.getImageData(0, 0, crop.width, crop.height).data;
  let holePixels = 0;
  for (let i = 3; i < probeAlpha.length; i += 4) if (probeAlpha[i] > HOLE_ALPHA_THRESHOLD) holePixels++;
  probe.width = probe.height = 1;
  const scale = fillWorkScale(holePixels * 1.3);
  const w = Math.max(1, Math.round(crop.width * scale));
  const h = Math.max(1, Math.round(crop.height * scale));

  const work = canvas(w, h);
  const workCtx = work.getContext('2d', { willReadFrequently: true })!;
  workCtx.imageSmoothingQuality = 'high';
  workCtx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
  const originalPixels = workCtx.getImageData(0, 0, w, h).data;

  const maskWork = canvas(w, h);
  const maskCtx = maskWork.getContext('2d', { willReadFrequently: true })!;
  maskCtx.drawImage(maskCanvas, maskCrop.x, maskCrop.y, maskCrop.width, maskCrop.height, 0, 0, w, h);
  const maskData = maskCtx.getImageData(0, 0, w, h).data;
  const binary = new Uint8Array(w * h);
  for (let i = 0; i < binary.length; i++) binary[i] = maskData[i * 4 + 3] > HOLE_ALPHA_THRESHOLD ? 1 : 0;
  const hole = dilateMask(binary, w, h, Math.max(1, Math.round(dilation * scale)));

  const seed = (crop.x * 31 + crop.y) | 0;
  const { result, ms } = await runFill(originalPixels.slice(), w, h, hole, seed);
  if (blend.harmonize !== false) harmonizeInpaintBoundary(result, originalPixels, hole, w, h);
  workCtx.putImageData(new ImageData(result, w, h), 0, 0);

  const holeRgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < hole.length; i++) holeRgba[i * 4 + 3] = hole[i] ? 255 : 0;
  maskCtx.clearRect(0, 0, w, h);
  maskCtx.putImageData(new ImageData(holeRgba, w, h), 0, 0);

  const layer = canvas(crop.width, crop.height);
  const layerCtx = layer.getContext('2d')!;
  layerCtx.imageSmoothingQuality = 'high';
  layerCtx.drawImage(work, 0, 0, w, h, 0, 0, crop.width, crop.height);

  if (scale < 1) {
    const originalCrop = canvas(crop.width, crop.height);
    originalCrop.getContext('2d')!.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    try {
      addMissingGrain(layer, originalCrop, hole, scale, seed);
    } catch (error) {
      // Zrno je doladění — když selže (např. paměť), výsledek platí i bez něj.
      console.warn('Grain matching skipped:', error);
    }
    originalCrop.width = originalCrop.height = 1;
  }

  // Váha retuše. Tvrdý štětec: díra s okrajem a měkkým přechodem ~1,5 px.
  // Měkký štětec: přímo alfa masky, retuš se k okraji plynule vytrácí.
  layerCtx.globalCompositeOperation = 'destination-in';
  layerCtx.globalAlpha = Math.min(1, Math.max(0, blend.strength));
  if (blend.hardness >= 0.99) {
    layerCtx.filter = `blur(${Math.max(1, 1.5 / scale)}px)`;
    layerCtx.drawImage(maskWork, 0, 0, w, h, 0, 0, crop.width, crop.height);
  } else {
    layerCtx.drawImage(maskCanvas, maskCrop.x, maskCrop.y, maskCrop.width, maskCrop.height, 0, 0, crop.width, crop.height);
  }
  layerCtx.globalAlpha = 1;
  layerCtx.globalCompositeOperation = 'source-over';
  layerCtx.filter = 'none';
  work.width = work.height = 1;
  maskWork.width = maskWork.height = 1;

  return { layer, x: crop.x, y: crop.y, ms, regions: [{ crop, scale, ms }] };
};

/** Uloží plátno do souboru. Běží až po zobrazení výsledku, uživatel na něj nečeká. */
export const encodeCanvas = async (source: HTMLCanvasElement, name: string, _type?: string): Promise<File> => {
  const blob = await new Promise<Blob | null>((resolve) => source.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('INPAINT_ENCODE_FAILED');
  const stem = name.replace(/\.[^.]+$/, '');
  return new File([blob], `${stem}.png`, { type: 'image/png', lastModified: Date.now() });
};
