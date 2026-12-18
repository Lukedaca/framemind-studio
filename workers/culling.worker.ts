import exifr from 'exifr';
import type { CullingExif } from '../types';
import { readMetrics } from '../utils/cullingMetrics';
import { buildCullingResult, computeSimilarityGroups, type PhotoAnalysis } from '../utils/cullingEngine';
import type { CullingRequest } from '../utils/cullingProtocol';
import { inspectionRect, type CullingInspection } from '../utils/cullingInspection';
import { analyzePixels, type PixelSource } from '../utils/cullingAnalyze';
import { measureCriteria } from '../utils/cullingCriteria';

/** Reads scaled rectangles of the decoded original through one reusable canvas; never a full-size pixel buffer. */
function bitmapSource(bitmap: ImageBitmap): PixelSource {
  const canvas = new OffscreenCanvas(1, 1), context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Culling canvas unavailable');
  return { width: bitmap.width, height: bitmap.height, read(x, y, width, height, outWidth, outHeight) {
    // Reuse the same backing store for alternating edge and texture crops.
    // Always clear and read exactly the requested rectangle.
    if (canvas.width < outWidth) canvas.width = outWidth;
    if (canvas.height < outHeight) canvas.height = outHeight;
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
    context.clearRect(0, 0, outWidth, outHeight);
    context.drawImage(bitmap, x, y, width, height, 0, 0, outWidth, outHeight);
    return context.getImageData(0, 0, outWidth, outHeight).data;
  } };
}

async function readExif(file: File): Promise<CullingExif | undefined> {
  try {
    const values = await exifr.parse(file, { pick: ['DateTimeOriginal', 'SubSecTimeOriginal', 'ExposureTime', 'ISO', 'FNumber', 'FocalLength'] });
    if (!values) return undefined;
    const exif: CullingExif = {};
    if (values.DateTimeOriginal instanceof Date && Number.isFinite(values.DateTimeOriginal.getTime())) {
      const fraction = /^\d+$/.test(String(values.SubSecTimeOriginal ?? '')) ? Number(`0.${values.SubSecTimeOriginal}`) * 1000 : 0;
      exif.captureTimeMs = values.DateTimeOriginal.getTime() + (values.DateTimeOriginal.getMilliseconds() ? 0 : fraction);
    }
    for (const [key, field] of [['exposureTime', 'ExposureTime'], ['iso', 'ISO'], ['aperture', 'FNumber'], ['focalLength', 'FocalLength']] as const) {
      const value = Number(values[field]);
      if (Number.isFinite(value) && value > 0) exif[key] = value;
    }
    return Object.keys(exif).length ? exif : undefined;
  } catch { return undefined; } // Missing EXIF never prevents pixel analysis.
}

async function analyze(request: Extract<CullingRequest, { kind: 'analyze' }>): Promise<PhotoAnalysis> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
    throw new Error('Local culling needs worker image decoding and OffscreenCanvas');
  }
  const exif = readExif(request.metadataFile);
  const bitmap = await createImageBitmap(request.file);
  try {
    const regions = request.focusRegions ?? (request.focusRegion ? [request.focusRegion] : []);
    const metrics = analyzePixels(bitmapSource(bitmap), {
      focusRegions: regions,
      onWarning: message => console.warn('[Culling]', message),
    });
    return { metrics, focusRegion: metrics.focus?.region, focusRegions: metrics.focusRegions?.map(f => f.region),
      aspectRatio: bitmap.width / bitmap.height, source: request.source, exif: await exif };
  } finally { bitmap.close(); }
}

/** Inspect every decoded source pixel in bounded tiles; tiny changed moments veto duplication. */
async function verifyDuplicate(file: File, reference: File, bytesOnly = false): Promise<boolean> {
  if (bytesOnly) {
    if (file.size !== reference.size || !self.crypto?.subtle) return false;
    const a = new Uint8Array(await self.crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    const b = new Uint8Array(await self.crypto.subtle.digest('SHA-256', await reference.arrayBuffer()));
    return a.every((value, index) => value === b[index]);
  }
  const a = await createImageBitmap(file);
  let b: ImageBitmap | undefined;
  try {
    if (a.width * a.height > 64_000_000) return false;
    b = await createImageBitmap(reference);
    if (a.width !== b.width || a.height !== b.height) return false;
    const first = new OffscreenCanvas(512, 128), second = new OffscreenCanvas(512, 128);
    const ac = first.getContext('2d', { willReadFrequently: true })!, bc = second.getContext('2d', { willReadFrequently: true })!;
    for (let y = 0; y < a.height; y += 128) for (let x = 0; x < a.width; x += 512) {
      const w = Math.min(512, a.width - x), h = Math.min(128, a.height - y);
      ac.clearRect(0, 0, 512, 128); bc.clearRect(0, 0, 512, 128);
      ac.drawImage(a, x, y, w, h, 0, 0, w, h); bc.drawImage(b, x, y, w, h, 0, 0, w, h);
      const av = ac.getImageData(0, 0, w, h).data, bv = bc.getImageData(0, 0, w, h).data;
      for (let i = 0; i < av.length; i++) if (av[i] !== bv[i]) return false;
    }
    return true;
  } finally { a.close(); b?.close(); }
}

async function inspect(request: Extract<CullingRequest, { kind: 'inspect' }>): Promise<CullingInspection> {
  const bitmap = await createImageBitmap(request.file);
  try {
    const region = inspectionRect(bitmap.width, bitmap.height, request.point);
    const canvas = new OffscreenCanvas(region.width, region.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Inspection canvas unavailable');
    context.drawImage(bitmap, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
    const metrics = readMetrics(context.getImageData(0, 0, region.width, region.height).data, region.width, region.height, false);
    // PNG preserves the decoded crop exactly; the original is never re-encoded.
    return { region, sourceWidth: bitmap.width, sourceHeight: bitmap.height, metrics,
      image: await canvas.convertToBlob({ type: 'image/png' }) };
  } finally { bitmap.close(); }
}

/** Selection criteria only, for learning the photographer's profile from a finished shoot. */
async function criteria(file: Blob) {
  const bitmap = await createImageBitmap(file, { resizeWidth: 768, resizeQuality: 'high' });
  try { return measureCriteria(bitmapSource(bitmap)); } finally { bitmap.close(); }
}

// Requests are awaited sequentially; duplicate verification owns at most two bitmaps.
self.onmessage = async ({ data }: MessageEvent<CullingRequest>) => {
  try {
    const value = data.kind === 'analyze' ? await analyze(data)
      : data.kind === 'inspect' ? await inspect(data)
      : data.kind === 'verify-duplicate' ? await verifyDuplicate(data.file, data.reference, data.bytesOnly)
      : data.kind === 'group' ? [...computeSimilarityGroups(data.items)]
      : data.kind === 'criteria' ? await criteria(data.file)
      : buildCullingResult(data.analysis, data.genre, data.intent, data.target, data.strictness);
    self.postMessage({ id: data.id, value });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
