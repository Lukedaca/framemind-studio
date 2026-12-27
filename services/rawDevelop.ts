import type { RawRecipe } from '../types';
import { DEFAULT_TONE, fitTone, lightShares, toLinear, toneTable, whiteLevel } from '../utils/rawTone';
export type { RawRecipe } from '../types';

/** Brightness of the camera's own JPEG; undefined when it cannot be read. */
async function previewShares(preview?:Blob) {
  if (!preview) return undefined;
  try {
    const bitmap=await createImageBitmap(preview,{resizeWidth:480,resizeQuality:'medium'});
    try {
      const ctx=new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d')!;
      ctx.drawImage(bitmap,0,0);
      return lightShares(ctx.getImageData(0,0,bitmap.width,bitmap.height).data,4,v=>toLinear(v/255));
    } finally { bitmap.close(); }
  } catch { return undefined; }
}

/** `preview` is the JPEG stored in the RAW: the development starts at its brightness and contrast. */
export async function decodeRaw(file:File, recipe:RawRecipe, preview?:Blob) {
  const {default:LibRaw} = await import('libraw-wasm');
  const raw = new LibRaw();
  const timeout = setTimeout(()=>raw.dispose(), 90000);
  try {
    await raw.open(new Uint8Array(await file.arrayBuffer()), {
      outputBps:16, outputColor:1, useCameraMatrix:1, useCameraWb:recipe.cameraWB,
      useAutoWb:!recipe.cameraWB, highlight:recipe.recover?3:0, noAutoBright:true
    });
    const rgb = await raw.imageData();
    if (!rgb || rgb.colors!==3 || rgb.bits!==16 || !rgb.width || !rgb.height ||
        rgb.width*rgb.height>80000000 || rgb.data.byteLength!==rgb.width*rgb.height*6) throw Error('Unsupported RAW RGB');
    const data=new Uint16Array(rgb.data.buffer,rgb.data.byteOffset,rgb.data.byteLength/2);
    // The decoder returns linear light whatever gamma it is asked for.
    const white=recipe.recover ? whiteLevel(data,65535) : undefined, shown=await previewShares(preview);
    const tone=shown ? fitTone(lightShares(data,3,v=>v/65535),shown,white)
      // Without recovery the decoder scales light to the least amplified channel, usually 1.7x brighter.
      : {...DEFAULT_TONE,mid:DEFAULT_TONE.mid*(recipe.recover?1:1.7)};
    return { width:rgb.width, height:rgb.height, data, tone, white };
  } finally { clearTimeout(timeout); raw.dispose(); }
}

export async function developRaw(file:File, recipe:RawRecipe, preview?:Blob):Promise<File> {
    const rgb = await decodeRaw(file,recipe,preview);
    const { data, tone, white } = rgb;
    const table=toneTable(tone,recipe.ev,white);
    const canvas=new OffscreenCanvas(rgb.width,rgb.height);
    const ctx=canvas.getContext('2d');
    if (!ctx) throw Error('Canvas');
    // Reduce to the editor's 8-bit sRGB working copy in strips to cap peak memory.
    for(let y=0;y<rgb.height;y+=128) {
      const strip=ctx.createImageData(rgb.width,Math.min(128,rgb.height-y));
      for(let i=0,j=y*rgb.width*3;i<strip.data.length;i+=4) {
        strip.data[i]=table[data[j++]];
        strip.data[i+1]=table[data[j++]];
        strip.data[i+2]=table[data[j++]];
        strip.data[i+3]=255;
      }
      ctx.putImageData(strip,0,y);
    }
    const blob=await canvas.convertToBlob({type:'image/png'});
    return new File([blob],file.name.replace(/\.[^.]+$/,'.png'),{type:'image/png'});
}
