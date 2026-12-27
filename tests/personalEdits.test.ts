import { expect, it } from 'vitest';
import { inflateSync, crc32 } from 'node:zlib';
import { renderRawPng } from '../services/rawPng';
import { DEFAULT_TONE } from '../utils/rawTone';
import { applyLook, INITIAL_EDITS, editsEqual } from '../utils/editorHistory';
import { applyMasks, type LocalMask, maskWeights } from '../utils/localMasks';
import { denoise } from '../utils/denoise';
import { locateSubject } from '../utils/trackSubject';
import { toXmp, emptyCaption } from '../utils/xmp';
import { moments } from '../utils/moments';
import type { UploadedFile, CullingResult } from '../types';

it('keeps XMP opt-in, escapes text and excludes image-specific data', () => {
  const xmp = toXmp({ ...emptyCaption, creator:'A & B', description:'<photo>', keywords:'sport, sport', rating:'3' },
    { ...INITIAL_EDITS, masks:[], darkroom:{ radial:9, tint:10 }, watermark:{ ...INITIAL_EDITS.watermark!, text:'secret' } });
  expect(xmp).toContain('A &amp; B');
  expect(xmp).toContain('&lt;photo&gt;');
  expect(xmp.match(/<rdf:li>sport/g)).toHaveLength(1);
  expect(xmp).toContain('<xmp:Rating>3</xmp:Rating>');
  expect(xmp).toContain('"tint":10');
  expect(xmp).not.toMatch(/secret|radial|masks/);
  expect(toXmp(emptyCaption)).not.toMatch(/<fm:Look>|<xmp:Rating>/);
});

it('lets the photographer override motion preferences without changing manual decisions', () => {
  const files = ['a','b','c'].map(id => ({id} as UploadedFile));
  const results = new Map(files.map((file,i) => [file.id, {
    genre:'sport', duplicateGroupId:'one', finalScore:i === 0 ? 51 : 50, manualDecision:'keep',
    metrics:{ signature:{ luma:Array(1024).fill(i*.15) } },
  } as CullingResult]));
  expect(moments(files,results,undefined,'action')[0].best.id).toBe('b');
  expect(moments(files,results,undefined,'off')[0].best.id).toBe('a');
  expect(moments(files,results,undefined,'still')[0].best.id).toBe('a');
  expect([...results.values()].every(r => r.manualDecision === 'keep')).toBe(true);
});

const mask: LocalMask = {
  kind: 'brush', paths: [[{ x:.25,y:.5 }, { x:.75,y:.5 }]], radius: 10, feather: 50,
  exposure: 1, temperature: 0, saturation: 0,
};

it('copies only chosen sliders including zeros, preserving the target masks and other corrections', () => {
  const target = { ...INITIAL_EDITS, masks: [mask], brightness: 12, contrast: 45,
    darkroom: { temperature: 32, radial: 13, sat: 9, band: 2 } };
  const result = applyLook({ ...INITIAL_EDITS, darkroom: { tint: -5, band: 1 } }, target, new Set(['tint', 'brightness', 'radial']));
  expect(result).toEqual({ ...target, brightness: 0, darkroom: { ...target.darkroom, tint: -5 } });
  expect(applyLook(INITIAL_EDITS, target, new Set(['hsl'])).darkroom).toEqual({ temperature:32, radial:13 });
  expect(editsEqual(result, { ...result, masks: [] })).toBe(false);
  expect(applyLook(target).masks).toBeUndefined();
});

it('paints continuous strokes and preserves outside pixels and alpha', () => {
  const data = new Uint8ClampedArray(100*100*4).fill(60);
  applyMasks(data, 100, 100, [mask]);
  expect([...data.slice(5050*4,5051*4)]).toEqual([85,85,85,60]);
  expect(data[0]).toBe(60);
  expect(data[5850*4]).toBeGreaterThan(60);
  expect(data[5850*4]).toBeLessThan(85);
  data[5050*4] = 100;
  applyMasks(data, 100, 100, [{ ...mask, exposure:0, sharpness:100 }]);
  expect(data[5050*4]).toBe(115);
});

it.each(['radial','linear','brush'] as const)('keeps %s mask coordinates across strip boundaries', kind => {
  const m = { ...mask, kind };
  const full = maskWeights(m,100,100);
  expect(maskWeights(m,100,100,40,30)).toEqual(full.slice(4000,7000));
  expect(full[5025]).toBeGreaterThan(full[5075] - (kind === 'brush' ? 1 : 0));
});

it('separates chroma from luminance and avoids hard edges and transparent neighbours', () => {
  const rgb = new Uint8ClampedArray([80,80,80,255,100,74,80,255,80,80,80,255,255,255,255,255,240,240,240,0]);
  const colour = rgb.slice();
  denoise(colour,5,1,0,100);
  expect(colour[4]-colour[5]).toBeLessThan(12);
  expect([...colour.slice(12)]).toEqual([...rgb.slice(12)]);
  const grey = new Uint8ClampedArray([90,90,90,255,105,105,105,255,90,90,90,255]);
  const before = grey.slice();
  denoise(grey,3,1,0,100);
  expect(grey).toEqual(before);
  denoise(grey,3,1,100,0);
  expect(grey[4]).toBeLessThan(105);
});

it('suggests a unique shifted patch and declines repeats and flat scenes', () => {
  const frame = () => ({width:64,height:32,grey:new Uint8Array(64*32)});
  const a = frame(), b = frame(), region = { x:0, y:0, width:.25, height:.5 };
  expect(locateSubject(a,b,region)).toBeUndefined();
  const stamp = (f: ReturnType<typeof frame>, x: number) => {
    for(let i=0;i<256;i++) f.grey[Math.floor(i/16)*64+x+i%16] = (i*i*31 + i*7)%239;
  };
  stamp(a,0); stamp(b,36);
  expect(locateSubject(a,b,region)).toEqual({ ...region, x:36/64 });
  stamp(b,8);
  expect(locateSubject(a,b,region)).toBeUndefined();
});

it('encodes genuine RGB16 and a continuous gradient with valid chunk checksums across strips', async () => {
  const width = 8, height = 260;
  const data = Uint16Array.from({ length:width*height*3 }, (_,i) => 6000 + Math.floor(i/3));
  const blob = await renderRawPng({ width,height,data,tone:DEFAULT_TONE,white:undefined }, 0,
    { ...INITIAL_EDITS, brightness: 12, darkroom:{ gradient:15 } });
  const png = Buffer.from(await blob.arrayBuffer());
  expect([...png.subarray(24,26)]).toEqual([16,2]);
  const parts: Buffer[] = [];
  for(let i=8;i<png.length;) {
    const end = i+8+png.readUInt32BE(i);
    expect(crc32(png.subarray(i+4,end))).toBe(png.readUInt32BE(end));
    if(png.toString('ascii',i+4,i+8)==='IDAT') parts.push(png.subarray(i+8,end));
    i = end+4;
  }
  const bytes = inflateSync(Buffer.concat(parts)), stride = 1+width*6;
  expect(bytes.length).toBe(stride*height);
  const values = Array.from({length:height}, (_,y) => bytes.readUInt16BE(y*stride+1));
  expect(new Set(values).size).toBeGreaterThan(128);
  expect(values.some(v => v%257 !== 0)).toBe(true);
  for (const i of [128,256]) expect(Math.abs(values[i] - values[i-1])).toBeLessThan(50);
});
