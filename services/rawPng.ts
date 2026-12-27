import type { ManualEdits } from '../types';
import { decodeRaw } from './rawDevelop';
import { displayTable } from '../utils/rawTone';
import { getRenderGeometry, sharpen } from '../utils/imageRenderer';
import { denoise } from '../utils/denoise';
import { applyTone } from '../utils/toneCurve';
import { grade } from '../utils/darkroom';
import { applyMasks } from '../utils/localMasks';

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let k = 0; k < 8; k++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
  return i;
});

function chunk(type: string, payload = new Uint8Array(0)) {
  const block = new Uint8Array(12 + payload.length);
  const view = new DataView(block.buffer);
  view.setUint32(0, payload.length);
  block.set(new TextEncoder().encode(type), 4);
  block.set(payload, 8);
  let crc = -1;
  for (let i = 4; i < block.length-4; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ block[i]) & 255];
  view.setUint32(block.length-4, ~crc);
  return block;
}

/** One continuous zlib stream, one IDAT per compressed block. Never pass the pixels through canvas. */
export async function renderRawPng(raw: Awaited<ReturnType<typeof decodeRaw>>, ev: number, edits: ManualEdits) {
  if (edits.noiseReduction || edits.watermark?.enabled) throw Error('Unsupported 8-bit effect');
  const { finalWidth: w, finalHeight: h, srcX, srcY } = getRenderGeometry(raw.width, raw.height, edits, { scale: 1 });
  const table = displayTable(raw.tone, ev, raw.white);
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, w); view.setUint32(4, h); head[8] = 16; head[9] = 2;
  const blocks: BlobPart[] = [new Uint8Array([137,80,78,71,13,10,26,10]), chunk('IHDR', head), chunk('sRGB', new Uint8Array([0]))];
  let y = 0;
  const strips = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (y >= h) { controller.close(); return; }
      // One row each for denoising, local sharpening and final sharpening.
      const count = Math.min(128, h-y);
      const top = Math.max(0, y-3), bottom = Math.min(h, y+count+3);
      const strip = new Float32Array((bottom-top)*w*4);
      for (let row = top; row < bottom; row++) {
        let j = ((Math.floor(srcY)+row)*raw.width+Math.floor(srcX))*3;
        for (let i = (row-top)*w*4; i < (row-top+1)*w*4; i+=4) {
          strip[i] = table[raw.data[j++]]; strip[i+1] = table[raw.data[j++]]; strip[i+2] = table[raw.data[j++]]; strip[i+3] = 255;
        }
      }
      denoise(strip, w, bottom-top, edits.darkroom?.lumaNoise, edits.darkroom?.chromaNoise);
      applyTone(strip, edits);
      if (edits.darkroom) grade(strip, w, h, edits.darkroom, false, top);
      applyMasks(strip, w, h, edits.masks, top);
      if (edits.sharpness || edits.clarity) sharpen(strip, w, bottom-top, edits);
      const bytes = new Uint8Array(count * (1 + w*6));
      const out = new DataView(bytes.buffer);
      for (let row = 0; row < count; row++) {
        let j = row*(1+w*6)+1; // PNG filter 0
        for (let i = (row+y-top)*w*4; i < (row+y-top+1)*w*4; i+=4) {
          for (let c = 0; c < 3; c++, j+=2) out.setUint16(j, Math.round(257 * Math.max(0, Math.min(255, strip[i+c]))));
        }
      }
      controller.enqueue(bytes);
      y += count;
    },
  });
  const reader = strips.pipeThrough(new CompressionStream('deflate')).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    blocks.push(chunk('IDAT', new Uint8Array(value)));
  }
  blocks.push(chunk('IEND'));
  return new Blob(blocks, { type: 'image/png' });
}
