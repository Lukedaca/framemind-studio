import type { RetouchLayer, RetouchOp } from '../types';
import { encodeCanvas } from './localInpaint';

type Params<T>=T extends unknown ? Omit<T,'mask'|'width'|'height'> : never;
export type RetouchParams=Params<RetouchOp>;

export function storePatch(layer:HTMLCanvasElement,x:number,y:number):Promise<RetouchLayer> {
  // toBlob snapshots before the caller releases the temporary canvas.
  return new Promise((resolve,reject)=>layer.toBlob(blob=>blob ? resolve({patch:blob,x,y,opacity:100}) : reject(Error('PNG')), 'image/png'));
}

/** Snapshot of the painted mask. Without it the layer still works, it just cannot be recomputed. */
export const storeMask=(mask:HTMLCanvasElement)=>
  new Promise<Blob|null>(resolve=>{ try { mask.toBlob(resolve,'image/png'); } catch { resolve(null); } });

export async function withOp(layer:Promise<RetouchLayer>,mask:Promise<Blob|null>,op:RetouchParams,size:{width:number;height:number}):Promise<RetouchLayer> {
  const [item,blob]=await Promise.all([layer,mask]);
  return blob ? {...item,op:{...op,...size,mask:blob}} : item;
}

export async function flatten(base:File,layers:RetouchLayer[]) {
  if(!layers.length) return base;
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')!;
  const source=await createImageBitmap(base);
  try { canvas.width=source.width; canvas.height=source.height; ctx.drawImage(source,0,0); }
  finally { source.close(); }
  for(const item of layers) {
    if(!item.opacity) continue;
    const bmp=await createImageBitmap(item.patch);
    try { ctx.globalAlpha=item.opacity/100; ctx.drawImage(bmp,item.x,item.y); }
    finally { bmp.close(); }
  }
  return encodeCanvas(canvas,base.name,'image/png');
}

/** Zelená mapa všech míst, která retuš změnila, a jejich podíl na ploše fotky. */
export async function changedAreas(layers:RetouchLayer[],width:number,height:number) {
  const scale=Math.min(1,1600/Math.max(width,height));
  const map=document.createElement('canvas');
  map.width=Math.max(1,Math.round(width*scale)); map.height=Math.max(1,Math.round(height*scale));
  const ctx=map.getContext('2d',{willReadFrequently:true})!;
  for(const item of layers) {
    if(!item.opacity) continue;
    const bmp=await createImageBitmap(item.patch);
    try { ctx.drawImage(bmp,item.x*scale,item.y*scale,bmp.width*scale,bmp.height*scale); }
    finally { bmp.close(); }
  }
  const {data}=ctx.getImageData(0,0,map.width,map.height);
  let sum=0;
  for(let i=3;i<data.length;i+=4) sum+=data[i];
  ctx.globalCompositeOperation='source-in';
  ctx.fillStyle='#1fe07a'; ctx.fillRect(0,0,map.width,map.height);
  return {map,share:sum/255/(map.width*map.height)};
}

// Limit detection to the photographer's painted region. A line must contrast
// consistently with both sides and persist along its tangent.
export function thinMask(source:HTMLCanvasElement,mask:HTMLCanvasElement) {
  const temp=document.createElement('canvas');
  const w=temp.width=mask.width,h=temp.height=mask.height;
  const ctx=temp.getContext('2d')!;
  ctx.drawImage(source,0,0,w,h);
  const a=ctx.getImageData(0,0,w,h).data;
  const selection=mask.getContext('2d')!.getImageData(0,0,w,h);
  const lum=(p:number)=>.3*a[4*p]+.6*a[4*p+1]+.1*a[4*p+2];
  let hits=0;
  for(let i=0;i<w*h;i++) {
    if(!selection.data[4*i+3]) continue;
    let found=false;
    if(i%w>=6 && i%w<w-6 && i>=6*w && i<w*(h-6)) {
      for(const [across,along] of [[1,w],[w,1],[w+1,w-1],[w-1,w+1]]) {
        const c=lum(i),l=lum(i-3*across),r=lum(i+3*across);
        if(Math.abs(l-r)<28 && Math.abs(c-(l+r)/2)>32 &&
          Math.abs(c-lum(i-2*along))<22 && Math.abs(c-lum(i+2*along))<22) { found=true; break; }
      }
    }
    if(found) hits++; else selection.data[4*i+3]=0;
  }
  if(!hits) return null;
  ctx.putImageData(selection,0,0);
  return temp;
}
