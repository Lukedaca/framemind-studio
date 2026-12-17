import { contain, design, random, regions, wrap, type Box, type Brief } from './graphicDesign';
import { backdrop } from './graphicScene';
import { graphicBlocked } from './graphicSafety';
import type { PortraitSet } from './portraitSet';

type Context = CanvasRenderingContext2D;
type Design = ReturnType<typeof design>;
export type Assets = { photo?: HTMLImageElement; logo?: HTMLImageElement; mark?: HTMLImageElement; portraits?: PortraitSet; cs?: boolean };

function mix(a: string, b: string, t: number) {
  return '#' + [1, 3, 5].map(i => {
    const channel = (hex: string) => parseInt(hex.slice(i, i + 2), 16);
    return Math.round(channel(a) * (1 - t) + channel(b) * t).toString(16).padStart(2, '0');
  }).join('');
}

// Draw in the coordinate system of the available negative space. No external artwork.
function drawField(ctx: Context, d: Design, box: Box, paper: string, ink: string, intensity: number) {
  if (!intensity || d.motif === 'none') return;
  const rng = random(d.seed);
  const { w, h } = box;
  const r = Math.min(w, h);
  const hue = d.accent;
  const light = mix(hue, '#ffffff', .66), deep = mix(hue, '#05091b', .72);
  const sweep = (rng() - .5) * 1.8;
  const detail = 14 + Math.round(32 * d.energy);
  ctx.save();
  ctx.globalAlpha = intensity / 100;
  ctx.translate(box.x + w * (.42 + rng() * .16), box.y + h * (.38 + rng() * .24));
  if (h > w) ctx.rotate(Math.PI / 2);
  ctx.rotate(sweep);
  const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, r * .93);
  aura.addColorStop(0, mix(paper, hue, .62));
  aura.addColorStop(1, paper);
  ctx.fillStyle = aura;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  const phase = rng() * Math.PI * 2;
  const twist = (rng() > .5 ? 1 : -1) * (.5 + rng() * 1.8);
  const count = d.motif === 'planes' ? Math.round(detail * .45) : detail * 2;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    ctx.save();
    const g = ctx.createLinearGradient(-r * .42, -r * .23, r * .48, r * .28);
    g.addColorStop(0, deep);
    g.addColorStop(.28, hue);
    g.addColorStop(.43 + Math.sin(phase + t * 5) * .11, light);
    g.addColorStop(.7, hue);
    g.addColorStop(1, deep);
    ctx.strokeStyle = g;
    ctx.fillStyle = g;
    ctx.lineWidth = r * .0024;
    ctx.beginPath();
    if (d.motif === 'rings') {
      ctx.translate((t - .5) * r * .6, Math.sin(t * Math.PI + phase) * r * .1);
      ctx.rotate(twist * (t - .5));
      ctx.ellipse(0, 0, r * (.19 + .13 * Math.sin(t * Math.PI)), r * .435, 0, 0, 2 * Math.PI);
      ctx.stroke();
    } else if (d.motif === 'waves') {
      const flow = (t - .5) * twist;
      for (let j = 0; j <= 100; j++) {
        const x = j / 100 - .5;
        const y = Math.sin(x * 7 + phase + flow) * .23 + (t - .5) * .41 +
          Math.cos(11 * x + phase - flow) * d.energy * .1;
        ctx.lineTo(x * r * 2.5, y * r);
      }
      ctx.stroke();
    } else {
      ctx.translate((t - .5) * r * 1.04, Math.sin(t * Math.PI * 1.5 + phase) * r * .16);
      ctx.rotate(twist * (t - .5) * .6);
      const rise = r * (.17 + .25 * Math.sin(t * Math.PI));
      ctx.moveTo(-.12 * r, -rise);
      ctx.lineTo(.18 * r, -rise + r * .12);
      ctx.lineTo(.11 * r, rise);
      ctx.lineTo(-.19 * r, rise - r * .12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = mix(hue, ink, .6);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  // Fade to solid paper before the text boundary, including the logo area.
  const horizontal = d.side === 'left' || d.side === 'right';
  const sign = d.side === 'left' || d.side === 'top' ? 1 : -1;
  const edge = horizontal ? box.x + (sign < 0 ? w : 0) : box.y + (sign < 0 ? h : 0);
  const end = edge + sign * .15 * r;
  const fade = horizontal ? ctx.createLinearGradient(edge, 0, end, 0) : ctx.createLinearGradient(0, edge, 0, end);
  fade.addColorStop(0, paper);
  fade.addColorStop(1, paper + '00');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, d.width, d.height);
}

function typography(ctx: Context, text: string, family: string, weight: number, size: number, width: number) {
  const font = weight + ' ' + size + 'px "' + family + '", sans-serif';
  ctx.font = font;
  const measure = (s: string) => ctx.measureText(s).width;
  let lines = wrap(text, width, measure);
  // Balance short headlines without adding lines.
  if (lines.length > 1 && weight >= 600) {
    for (const factor of [.94, .88, .82, .76]) {
      const trial = wrap(text, width * factor, measure);
      if (trial.length > lines.length) break;
      lines = trial;
    }
  }
  const metrics = lines.map(s => ctx.measureText(s));
  const ascent = Math.max(size * .82, ...metrics.map(m => m.actualBoundingBoxAscent));
  const descent = Math.max(size * .17, ...metrics.map(m => m.actualBoundingBoxDescent));
  const step = ascent + descent + size * (weight >= 600 ? .045 : .19);
  const fits = metrics.every(m => Math.max(m.width, m.actualBoundingBoxRight) + Math.max(0, m.actualBoundingBoxLeft) <= width);
  return { lines, font, step, ascent, height: step * lines.length, fits };
}

function copyLayout(ctx: Context, b: Brief, d: Design, box: Box, unit: number) {
  const gap = b.caption.trim() ? unit * .034 : 0;
  let low = 1, high = Math.round(unit * .21);
  const fit = (size: number) => {
    const head = typography(ctx, b.title, d.font, d.font === 'Georgia' ? 700 : 800, size, box.w);
    const small = Math.round(Math.min(unit * .055, Math.max(unit * .031, size * .39)));
    const sub = gap ? typography(ctx, b.caption, 'Inter Variable', 500, small, box.w) : null;
    const height = head.height + gap + (sub?.height ?? 0);
    return { head, sub, height, fits: head.fits && (!sub || sub.fits) && height <= box.h };
  };
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fit(mid).fits) low = mid;
    else high = mid - 1;
  }
  const size = Math.max(1, Math.round(low * Math.min(1, b.size / 100)));
  return { ...fit(size), gap, size };
}

export function paint(canvas: HTMLCanvasElement, b: Brief, index: number, assets: Assets, previewWidth?: number) {
  const d = design(b, index);
  const { width, height, dark, accent } = d;
  const uploadedLogo = b.scene?.agent ? undefined : assets.logo;
  const badge = uploadedLogo ?? (b.scene?.brand ? assets.mark : undefined);
  const brandOnly = b.scene?.brand && !uploadedLogo && b.title === 'FrameMind';
  const { copy, logo, art, photo, unit } = regions(d, !!badge && !brandOnly, b.logoSize);
  const ctx = canvas.getContext('2d')!;
  canvas.width = previewWidth ?? width;
  canvas.height = Math.round(canvas.width * height / width);
  if (graphicBlocked(b)) return 'blocked';
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.imageSmoothingQuality = 'high';
  const paper = mix(dark ? '#080a11' : '#fdfbf6', accent, dark ? .075 : .065);
  const ink = dark ? '#fafbff' : '#11131a';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  if (b.scene) {
    ctx.save();
    ctx.globalAlpha = b.intensity/100;
    backdrop(ctx, b.scene, d, art, paper);
    ctx.restore();
    if (b.title.trim() || badge) {
      const {x,y,w,h} = art;
      const fade = d.side === 'left' ? ctx.createLinearGradient(x,0,x+w*.75,0) :
        d.side === 'right' ? ctx.createLinearGradient(w,0,w*.25,0) :
        d.side === 'top' ? ctx.createLinearGradient(0,y,0,y+h*.75) :
        ctx.createLinearGradient(0,h,0,h*.25);
      fade.addColorStop(0,paper+'f5');
      fade.addColorStop(1,paper+'00');
      ctx.fillStyle=fade;
      ctx.fillRect(0,0,width,height);
    }
  }
  drawField(ctx, d, art, paper, ink, b.intensity);
  if (b.scene?.agent) {
    const area = !b.title.trim() && !badge ? {x:0,y:0,w:width,h:height} : art;
    if (!assets.portraits?.draw(ctx,b,index,area,d.side==='right',assets.cs ?? true)) return 'loading';
  }
  function place(image: HTMLImageElement, area: Box, scale: number) {
    const box = contain(area, image.naturalWidth / image.naturalHeight, scale);
    ctx.drawImage(image, box.x, box.y, box.w, box.h);
  }
  if (!b.scene?.agent && assets.photo) place(assets.photo, photo, b.photoSize / 100);
  if (badge && !brandOnly) {
    const fit = contain(logo, badge.naturalWidth / badge.naturalHeight);
    place(badge, d.center ? fit : { ...fit, x: logo.x }, 1);
  }
  if (brandOnly && badge) {
    const markHeight = Math.min(copy.h * .48,copy.w*.41,unit*.29) * Math.min(1.3,b.logoSize/100);
    const target = { x:copy.x, y:copy.y+(copy.h-markHeight)*.32, w:copy.w, h:markHeight };
    place(badge,target,1);
    const gap = unit*.034;
    const offset = target.y-copy.y+markHeight+gap;
    copy.y += offset;
    copy.h -= offset;
    d.center = true;
    d.align = 0;
  }
  if (!b.title.trim()) return b.scene?.noText ? 'ready' : 'empty';
  const layout = copyLayout(ctx, b, d, copy, unit);
  if (!layout.fits || layout.size < unit * .041) return 'overflow';
  let y = copy.y + (copy.h - layout.height) * d.align;
  function block(type: ReturnType<typeof typography>, color: string) {
    ctx.fillStyle = color;
    ctx.font = type.font;
    for (const line of type.lines) {
      const metrics = ctx.measureText(line);
      const x = d.center ? (copy.w - metrics.width) / 2 : 0;
      ctx.fillText(line, copy.x + Math.max(x, metrics.actualBoundingBoxLeft), y + type.ascent);
      y += type.step;
    }
  }
  block(layout.head, ink);
  y += layout.gap;
  if (layout.sub) block(layout.sub, mix(ink, paper, .22));
  return 'ready';
}
