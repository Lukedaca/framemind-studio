import type { RawRecipe } from '../types';
export type { RawRecipe } from '../types';

export async function developRaw(file:File, recipe:RawRecipe):Promise<File> {
  const {default:LibRaw} = await import('libraw-wasm');
  const raw = new LibRaw();
  const timeout = setTimeout(()=>raw.dispose(), 90000);
  try {
    await raw.open(new Uint8Array(await file.arrayBuffer()), {
      outputBps:16, outputColor:1, useCameraMatrix:1, useCameraWb:recipe.cameraWB,
      useAutoWb:!recipe.cameraWB, highlight:recipe.recover?3:0,
      expCorrec:true, expShift:2**recipe.ev, expPreser:recipe.recover?.8:0, noAutoBright:true
    });
    const rgb = await raw.imageData();
    if (!rgb || rgb.colors!==3 || rgb.bits!==16 || !rgb.width || !rgb.height ||
        rgb.width*rgb.height>80000000 || rgb.data.byteLength!==rgb.width*rgb.height*6) throw Error('Unsupported RAW RGB');
    const data=new Uint16Array(rgb.data.buffer,rgb.data.byteOffset,rgb.data.byteLength/2);
    const canvas=new OffscreenCanvas(rgb.width,rgb.height);
    const ctx=canvas.getContext('2d');
    if (!ctx) throw Error('Canvas');
    // Reduce to the editor's 8-bit sRGB working copy in strips to cap peak memory.
    for(let y=0;y<rgb.height;y+=128) {
      const strip=ctx.createImageData(rgb.width,Math.min(128,rgb.height-y));
      for(let i=0,j=y*rgb.width*3;i<strip.data.length;i+=4) {
        strip.data[i]=data[j++]/257;
        strip.data[i+1]=data[j++]/257;
        strip.data[i+2]=data[j++]/257;
        strip.data[i+3]=255;
      }
      ctx.putImageData(strip,0,y);
    }
    const blob=await canvas.convertToBlob({type:'image/png'});
    return new File([blob],file.name.replace(/\.[^.]+$/,'.png'),{type:'image/png'});
  } finally { clearTimeout(timeout); raw.dispose(); }
}
