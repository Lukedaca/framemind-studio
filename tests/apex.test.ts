import { describe,it,expect } from 'vitest';
import { pairArchive } from '../utils/archive';
import { motion,moments,shortlist } from '../utils/moments';
import { grade,matchTone } from '../utils/darkroom';
import { INITIAL_EDITS,applyFileEdits } from '../utils/editorHistory';
import { deliveryEdits,presets } from '../utils/delivery';
import type {UploadedFile,CullingResult} from '../types';

describe('selection and delivery',()=>{
  it('pairs Studio output, reporting ambiguous RAW and image stems',()=>{
    expect(pairArchive(['a.CR2','b.jpg'],['edited_A.jpg']).selected.has(0)).toBe(true);
    expect(pairArchive(['a.CR2','a.jpg'],['edited_a.jpg']).ambiguous).toBe(true);
    expect(pairArchive(['a.CR2'],['other.jpg']).unresolved).toBe(1);
  });
  it('counts multiple delivery variants once and refuses ambiguous names',()=>{
    const names=['img_1.CR2','img_2.CR2'];
    const batch=pairArchive(names,['edited_IMG_1.png','Web_edited_IMG_1.jpg','Tisk žlutá_edited_IMG_2.jpg','Contact_1.jpg']);
    expect([...batch.selected]).toEqual([0,1]);
    expect(batch.unresolved).toBe(0);
    expect(pairArchive([...names,'Web_edited_img_1.CR2'],['Web_edited_IMG_1.jpg']).unresolved).toBe(1);
    expect(pairArchive(['Contact_1.CR2'],['Contact_1.jpg']).unresolved).toBe(1);
    expect(pairArchive(names,['edited_IMG_1_2.png']).unresolved).toBe(1);
    expect(pairArchive(names,['edited_autopilot_IMG_1.jpg']).selected.has(0)).toBe(true);
    expect(pairArchive([...names,'edited_IMG_1.CR2'],['edited_edited_IMG_1.jpg']).unresolved).toBe(1);
  });
  it('orders different moments first without mutating decisions',()=>{
    const files=['a','b','c'].map(id=>({id}) as UploadedFile);
    const results=new Map(files.map((f,i)=>[f.id,{metrics:{signature:{luma:Array(1024).fill(.5)}},
      exif:{captureTimeMs:[500,600,3000][i]},finalScore:[92,95,60][i],manualDecision:'review'} as CullingResult]));
    const groups=moments(files,results);
    expect(groups).toHaveLength(2);
    expect(shortlist(groups,2).map(f=>f.id)).toEqual(['b','c']);
    expect(results.get('a')?.manualDecision).toBe('review');
    expect(moments(files,new Map())).toHaveLength(3);
  });
  it('fills extra places by score across bursts while preserving the filmstrip order',()=>{
    const files=['a','b','c','d','e'].map(id=>({id}) as UploadedFile);
    const results=new Map(files.map((file,i)=>[file.id,{
      metrics:{signature:{luma:Array(1024).fill(.5)}},
      exif:{captureTimeMs:[500,600,700,4000,4100][i]},finalScore:[12,99,66,85,81][i]
    } as CullingResult]));
    const groups=moments(files,results);
    expect(shortlist(groups,3).map(f=>f.id)).toEqual(['b','d','e']);
    expect(shortlist(groups,9).map(f=>f.id)).toEqual(['b','d','e','c','a']);
    expect(groups[0].frames.map(f=>f.id)).toEqual(['a','b','c']);
    expect(shortlist(groups,0)).toEqual([]);
  });
  it('estimates small shifts with a deterministic zero for a flat field',()=>{
    const a=Array.from({length:1024},(_,i)=>Number(i%32>=12 && i%32<16));
    expect(motion(a,[0,...a.slice(0,-1)]).dx).toBe(1);
    expect(motion(Array(1024).fill(.1),Array(1024).fill(.1)).dx).toBe(0);
  });
  it('preserves neutral pixels and alpha, marks clipping only in preview',()=>{
    const d=new Uint8ClampedArray([255,124,80,200,40,130,100,255]),copy=d.slice();
    grade(d,2,1,{});
    expect(d).toEqual(copy);
    grade(d,2,1,{},true);
    expect(d[1]).toBe(60); expect(d[3]).toBe(200);
  });
  it('keeps darkened saturated colours when HSL leaves the 0-255 range',()=>{
    const shade=(rgb:number[],band:number,extra={})=>{
      const d=new Uint8ClampedArray([...rgb,255]); grade(d,1,1,{band,light:-50,...extra}); return [...d];
    };
    expect(shade([0,0,200],4)).toEqual([0,0,170,255]);
    expect(shade([32,0,0],0)).toEqual([2,0,0,255]);
    // A lifted black point still reaches these pixels.
    expect(shade([0,0,200],4,{black:50})[0]).toBeGreaterThan(0);
  });
  it('keeps individual crops on the original and commits darkroom changes',()=>{
    const original={...INITIAL_EDITS,cropRect:{x:1,y:2,width:50,height:50}};
    const file={id:'a',edits:original} as UploadedFile;
    const updated=applyFileEdits([file],{a:{...original,darkroom:{radial:40}}});
    expect(updated[0]).not.toBe(file);
    expect(deliveryEdits(original,presets[1]).cropRect).toBeUndefined();
    expect(original.cropRect.width).toBe(50);
    const stats={mean:100,spread:30,mg:0,rb:0};
    expect(matchTone(stats,{...stats,mean:60}).brightness).toBeGreaterThan(0);
  });
});
