import type { ManualEdits } from '../types';

export type Delivery = { name:string; prefix?:string; size:number; ratio?:number; quality:number; sharp:number; mark:boolean };
export const presets:Delivery[]=[
  {name:'Web',size:2048,quality:88,sharp:12,mark:true},
  {name:'Instagram',size:1350,ratio:.8,quality:92,sharp:16,mark:true},
  {name:'Facebook',size:2048,quality:90,sharp:10,mark:true},
  {name:'Sponsor',size:2400,quality:94,sharp:6,mark:true},
  {name:'Print',size:0,quality:100,sharp:0,mark:false},
  {name:'Club',size:2400,quality:90,sharp:0,mark:true},
  {name:'Press',size:3600,quality:95,sharp:0,mark:false},
  {name:'Archive',size:0,quality:100,sharp:0,mark:false}
];

export function deliveryEdits(edits:ManualEdits, profile:Delivery):ManualEdits {
  return {...edits, ...(profile.ratio ? {cropRect:undefined,aspectRatio:profile.ratio}:{}),
    sharpness:Math.min(100,edits.sharpness+profile.sharp),
    watermark:profile.mark ? edits.watermark : undefined};
}

export async function sheet(frames:File[], offset:number, render:(index:number)=>Promise<Blob>) {
  const page=document.createElement('canvas');
  page.width=2400; page.height=6*332+40;
  const ctx=page.getContext('2d')!;
  ctx.fillStyle='#171819';ctx.fillRect(0,0,page.width,page.height);
  ctx.fillStyle='white';ctx.font='20px monospace';
  for(let i=0;i<frames.length;i++) {
    const bitmap=await createImageBitmap(await render(offset+i));
    try {
      const x=20+(i%5)*474, y=20+Math.floor(i/5)*332;
      const scale=Math.min(450/bitmap.width,286/bitmap.height);
      const w=bitmap.width*scale,h=bitmap.height*scale;
      ctx.drawImage(bitmap,x+(450-w)/2,y+(286-h)/2,w,h);
      ctx.fillText(frames[i].name,x,y+313,450);
    } finally { bitmap.close(); }
  }
  return new Promise<Blob>((resolve,reject)=>page.toBlob(b=>b?resolve(b):reject(Error('JPEG')), 'image/jpeg',.92));
}
