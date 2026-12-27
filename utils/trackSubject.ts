import type { CullingFocusRegion } from '../types';

interface Frame { width: number; height: number; grey: Uint8Array }

/** Find a translated patch by normalized correlation. Reject weak texture and competing peaks. */
export function locateSubject(source: Frame, target: Frame, region: CullingFocusRegion): CullingFocusRegion | undefined {
  const { width, height } = source;
  if (width !== target.width || height !== target.height) return;
  const w = Math.floor(region.width*width), h = Math.floor(region.height*height);
  const x = Math.floor(region.x*width), y = Math.floor(region.y*height);
  if (w < 8 || h < 8 || x < 0 || y < 0 || x+w > width || y+h > height) return;
  const offsets: number[] = [];
  for (let j = 0; j < h; j += Math.ceil(h/14)) {
    for (let i = 0; i < w; i += Math.ceil(w/14)) offsets.push(j*width+i);
  }
  const values = offsets.map(i => source.grey[y*width+x+i]);
  const mean = values.reduce((a,b) => a+b, 0) / values.length;
  const template = values.map(v => v-mean);
  const energy = template.reduce((sum,v) => sum + v*v, 0);
  if (energy < values.length * 64) return;
  const score = (a: number, b: number) => {
    let cross = 0, sum = 0, square = 0;
    const base = b*width+a;
    for (let i = 0; i < offsets.length; i++) {
      const v = target.grey[base + offsets[i]];
      sum += v; square += v*v; cross += template[i]*v;
    }
    const variance = square - sum*sum/offsets.length;
    return variance < values.length * 36 ? 0 : cross / Math.sqrt(variance*energy);
  };
  let best = 0, left = 0, top = 0;
  const scores = new Float32Array(width*height);
  for (let b = 0; b <= height-h; b++) for (let a = 0; a <= width-w; a++) {
    const value = scores[b*width+a] = score(a,b);
    if (value > best) { best = value; left = a; top = b; }
  }
  if (best < .78) return;
  for (let b = 0; b <= height-h; b++) for (let a = 0; a <= width-w; a++) {
    if (Math.abs(left-a) < w/2 && Math.abs(top-b) < h/2) continue;
    if (scores[b*width+a] > best-.08) return;
  }
  return { ...region, x: Math.min(1-region.width, left/width), y: Math.min(1-region.height, top/height) };
}

export function trackingFrame(img: HTMLImageElement): Frame {
  const ratio = Math.min(1, 480/Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth*ratio)), height = Math.max(1, Math.round(img.naturalHeight*ratio));
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
  ctx.drawImage(img, 0, 0, width, height);
  const pixels = ctx.getImageData(0,0,width,height).data;
  const grey = new Uint8Array(width*height);
  for (let i = 0; i < grey.length; i++) grey[i] = (pixels[i*4] + 2*pixels[i*4+1] + pixels[i*4+2])/4;
  return { width, height, grey };
}
