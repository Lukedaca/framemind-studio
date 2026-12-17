import type { Box, Brief, Scene } from './graphicDesign';

const women = [3,0,2,1,4,10,11,12,13,14];
const men = [5,7,6,9,8,15,16,17,18,19];

export function castFor(person: Scene['person']) {
  if (person === 'man') return men;
  if (person === 'woman' || !person) return women;
  return women.slice(0,5).flatMap((id,i)=>[id,men[i]]);
}

export function portraitId(b:Brief,index:number) {
  const members=castFor(b.scene?.person);
  const position=(b.seed + index + (b.scene?.offset ?? 0)) % members.length;
  return members[position];
}

async function exposure(id:number, mode:'adult'|'edge') {
  const image = new Image();
  image.src = '/portraits/'+mode+'-'+String(id).padStart(2,'0')+'.webp';
  await image.decode();
  if (image.naturalWidth !== 1152 || image.naturalHeight !== 1152) throw Error('Incomplete portrait');
  return image;
}

// Only the bundled, fully clothed adult renders are inputs. No photo, path or text argument.
export class PortraitSet {
  private lights = new Map<number, [HTMLImageElement, HTMLImageElement]>();

  static async load(person:Scene['person']) {
    const set = new PortraitSet();
    await Promise.all(castFor(person).map(async id => {
      const pair = await Promise.all([exposure(id,'adult'), exposure(id,'edge')]);
      set.lights.set(id,pair);
    }));
    return set;
  }

  draw(ctx:CanvasRenderingContext2D,b:Brief,index:number,area:Box,flip:boolean,cs:boolean) {
    const pair = this.lights.get(portraitId(b,index));
    if (!pair) return false;
    const scene=b.scene!;
    const size = Math.min(area.w*1.04,area.h) * Math.max(1,Math.min(1.3,(scene.crop ?? 100)/100));
    const top = area.y + area.h - size;
    const y = Math.max(area.y - size*.04,top);
    const x = area.x + (area.w-size)*.5;
    const mix = Math.max(0,Math.min(1,(scene.light ?? (12+index*8))/100));
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x,area.y,area.w,area.h);
    ctx.clip();
    ctx.save();
    if (flip) { ctx.translate(area.x*2+area.w,0); ctx.scale(-1,1); }
    ctx.drawImage(pair[0],x,y,size,size);
    ctx.globalAlpha=mix;
    ctx.drawImage(pair[1],x,y,size,size);
    ctx.restore();

    const font=Math.max(12,Math.min(22,Math.min(area.w,area.h)*.028));
    const label=cs?'3D  /  Fiktivní postava':'3D  /  Fictional character';
    ctx.font='600 '+font+'px "Inter Variable", sans-serif';
    const width=Math.min(area.w-font,ctx.measureText(label).width+font*1.4);
    const left=area.x+(area.w-width)/2;
    const bottom=area.y+area.h-font*.72;
    ctx.fillStyle='rgba(8,11,18,.84)';
    ctx.fillRect(left,bottom-font*1.95,width,font*1.95);
    ctx.textAlign='center';
    ctx.fillStyle='#fff';
    ctx.fillText(label,area.x+area.w/2,bottom-font*.6,width-font*.75);
    ctx.restore();
    return true;
  }
}
