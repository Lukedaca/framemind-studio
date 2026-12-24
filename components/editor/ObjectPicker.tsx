import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { cutOpenObject, openObject } from '../../services/localSegment';
import { takeObject } from '../../services/insertObject';
import type { ObjectSprite } from '../../types';

// Výběr objektu k přidání: hrubý rámeček na fotce → program najde obrys sám,
// výběr se přiblíží a dá se opravit tahem.

interface Box { x: number; y: number; width: number; height: number }
interface Point { x: number; y: number }

interface ObjectPickerProps {
  sourceId: string;
  /** Fotka v plném rozlišení; volá se při otevření a při změně zdroje. */
  loadSource: (id: string) => Promise<HTMLCanvasElement>;
  onPick: (sprite: ObjectSprite) => void;
  onClose: () => void;
  onError: (error: unknown) => void;
}

/** Delší strana výřezu, ve kterém se hledá obrys. */
const WORK_SIDE = 640;
const MARGIN = 0.35;
const HINT_RADIUS = 5;

const ObjectPicker: React.FC<ObjectPickerProps> = ({ sourceId, loadSource, onPick, onClose, onError }) => {
  const { t } = useTranslation();
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<{ from: Point; to: Point } | null>(null);
  const strokeRef = useRef<{ last: Point; value: 1 | 2 } | null>(null);
  const work = useRef<{ region: Box; width: number; height: number; frame: { left: number; top: number; right: number; bottom: number }; hints: Uint8Array; mask: HTMLCanvasElement; found: boolean } | null>(null);
  const request = useRef(0);
  const [stage, setStage] = useState<'loading' | 'frame' | 'finding' | 'ready' | 'taking'>('loading');

  /** Co je na ploše: celá fotka, nebo přiblížený výřez. */
  const view = () => {
    const holder = holderRef.current, source = sourceRef.current;
    if (!holder || !source) return null;
    const box = work.current?.region ?? { x: 0, y: 0, width: source.width, height: source.height };
    const scale = Math.min(holder.clientWidth / box.width, holder.clientHeight / box.height) * 0.96;
    return { box, scale, left: (holder.clientWidth - box.width * scale) / 2, top: (holder.clientHeight - box.height * scale) / 2 };
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current, holder = holderRef.current, source = sourceRef.current, v = view();
    if (!canvas || !holder || !source || !v) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(holder.clientWidth * dpr);
    canvas.height = Math.round(holder.clientHeight * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    const w = v.box.width * v.scale, h = v.box.height * v.scale;
    ctx.drawImage(source, v.box.x, v.box.y, v.box.width, v.box.height, v.left, v.top, w, h);
    const current = work.current;
    if (current?.found) {
      // Okolí ztmavne, objekt zůstane v plných barvách.
      const shade = document.createElement('canvas');
      shade.width = canvas.width; shade.height = canvas.height;
      const s = shade.getContext('2d')!;
      s.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Sytá barva, ne jen ztmavení: jinak by chybějící kus tmavého dresu nebyl vidět.
      s.fillStyle = 'rgb(96 18 72)';
      s.fillRect(v.left, v.top, w, h);
      s.globalCompositeOperation = 'destination-out';
      s.drawImage(current.mask, v.left, v.top, w, h);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.resetTransform();
      ctx.drawImage(shade, 0, 0);
      ctx.restore();
    }
    const frame = frameRef.current;
    if (frame && !current) {
      const x = v.left + (Math.min(frame.from.x, frame.to.x) - v.box.x) * v.scale, y = v.top + (Math.min(frame.from.y, frame.to.y) - v.box.y) * v.scale;
      const fw = Math.abs(frame.to.x - frame.from.x) * v.scale, fh = Math.abs(frame.to.y - frame.from.y) * v.scale;
      ctx.strokeStyle = 'rgb(0 0 0 / .6)'; ctx.lineWidth = 3; ctx.strokeRect(x, y, fw, fh);
      ctx.strokeStyle = '#35df95'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, fw, fh);
    }
  }, []);

  const reset = useCallback(() => {
    request.current += 1;
    work.current = null;
    frameRef.current = null;
    strokeRef.current = null;
    setStage('frame');
    draw();
  }, [draw]);

  const loadRef = useRef(loadSource);
  loadRef.current = loadSource;
  const errorRef = useRef(onError);
  errorRef.current = onError;
  useEffect(() => {
    let cancelled = false;
    setStage('loading');
    loadRef.current(sourceId).then(source => {
      if (cancelled) return;
      sourceRef.current = source;
      reset();
    }).catch(error => { if (!cancelled) errorRef.current(error); });
    return () => { cancelled = true; request.current += 1; };
  }, [sourceId, reset]);

  useEffect(() => {
    const observer = new ResizeObserver(draw);
    observer.observe(holderRef.current!);
    return () => observer.disconnect();
  }, [draw]);

  const find = async () => {
    const current = work.current;
    if (!current) return;
    const id = ++request.current;
    setStage('finding');
    try {
      const inside = await cutOpenObject(current.frame, current.hints);
      if (id !== request.current) return;
      const ctx = current.mask.getContext('2d')!, image = ctx.createImageData(current.width, current.height);
      current.found = !!inside;
      if (inside) for (let i = 0; i < inside.length; i++) image.data[i * 4 + 3] = inside[i] ? 255 : 0;
      ctx.putImageData(image, 0, 0);
      setStage('ready');
      draw();
    } catch (error) {
      if (id === request.current) { onError(error); reset(); }
    }
  };

  const open = async (box: Box) => {
    const source = sourceRef.current!;
    const margin = MARGIN * Math.max(box.width, box.height);
    const x = Math.max(0, Math.floor(box.x - margin)), y = Math.max(0, Math.floor(box.y - margin));
    const region = { x, y, width: Math.min(source.width, Math.ceil(box.x + box.width + margin)) - x, height: Math.min(source.height, Math.ceil(box.y + box.height + margin)) - y };
    const k = Math.min(1, WORK_SIDE / Math.max(region.width, region.height));
    const mask = document.createElement('canvas');
    mask.width = Math.max(1, Math.round(region.width * k));
    mask.height = Math.max(1, Math.round(region.height * k));
    const ctx = mask.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, mask.width, mask.height);
    const { data } = ctx.getImageData(0, 0, mask.width, mask.height);
    ctx.clearRect(0, 0, mask.width, mask.height);
    work.current = {
      region, width: mask.width, height: mask.height, mask, found: false, hints: new Uint8Array(mask.width * mask.height),
      frame: { left: (box.x - x) * k, top: (box.y - y) * k, right: (box.x + box.width - x) * k, bottom: (box.y + box.height - y) * k },
    };
    frameRef.current = null;
    setStage('finding');
    draw();
    const id = ++request.current;
    try {
      await openObject(data, mask.width, mask.height);
      if (id === request.current) await find();
    } catch (error) {
      if (id === request.current) { onError(error); reset(); }
    }
  };

  const at = (e: React.PointerEvent): Point | null => {
    const v = view(), source = sourceRef.current;
    if (!v || !source) return null;
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = (e.clientX - rect.left - v.left) / v.scale + v.box.x, y = (e.clientY - rect.top - v.top) / v.scale + v.box.y;
    return { x: Math.min(v.box.x + v.box.width, Math.max(v.box.x, x)), y: Math.min(v.box.y + v.box.height, Math.max(v.box.y, y)) };
  };

  const hint = (from: Point, to: Point, value: 1 | 2) => {
    const current = work.current!;
    const kx = current.width / current.region.width, ky = current.height / current.region.height;
    const steps = Math.max(1, Math.ceil(Math.hypot((to.x - from.x) * kx, (to.y - from.y) * ky) / 2));
    const ctx = current.mask.getContext('2d')!;
    ctx.globalCompositeOperation = value === 1 ? 'source-over' : 'destination-out';
    for (let s = 0; s <= steps; s++) {
      const cx = (from.x + (to.x - from.x) * s / steps - current.region.x) * kx, cy = (from.y + (to.y - from.y) * s / steps - current.region.y) * ky;
      ctx.beginPath(); ctx.arc(cx, cy, HINT_RADIUS, 0, Math.PI * 2); ctx.fill();
      // Do výpočtu jde jen střed tahu, ať široký tah nepřibere sousední dílky.
      const px = Math.round(cx), py = Math.round(cy);
      if (px >= 0 && py >= 0 && px < current.width && py < current.height) current.hints[py * current.width + px] = value;
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  const onDown = (e: React.PointerEvent) => {
    const p = at(e);
    if (e.button !== 0 || !p) return;
    if (stage === 'frame') frameRef.current = { from: p, to: p };
    else if (stage === 'ready') {
      const value = e.altKey ? 2 : 1;
      strokeRef.current = { last: p, value };
      hint(p, p, value);
    } else return;
    (e.target as Element).setPointerCapture(e.pointerId);
    draw();
  };
  const onMove = (e: React.PointerEvent) => {
    const p = at(e);
    if (!p) return;
    if (frameRef.current) { frameRef.current.to = p; draw(); }
    else if (strokeRef.current) { hint(strokeRef.current.last, p, strokeRef.current.value); strokeRef.current.last = p; draw(); }
  };
  const onUp = () => {
    const frame = frameRef.current;
    if (strokeRef.current) { strokeRef.current = null; void find(); return; }
    if (!frame) return;
    const box = { x: Math.min(frame.from.x, frame.to.x), y: Math.min(frame.from.y, frame.to.y), width: Math.abs(frame.to.x - frame.from.x), height: Math.abs(frame.to.y - frame.from.y) };
    const v = view();
    if (!v || Math.min(box.width, box.height) * v.scale < 8 || Math.min(box.width, box.height) < 8) { frameRef.current = null; draw(); return; }
    void open(box);
  };

  const take = async () => {
    const current = work.current, source = sourceRef.current;
    if (!current?.found || !source) return;
    const id = ++request.current;
    setStage('taking');
    try {
      const sprite = await takeObject(source, current.mask, current.region, sourceId);
      if (id !== request.current) return;
      if (sprite) onPick(sprite); else reset();
    } catch (error) { if (id === request.current) { onError(error); reset(); } }
  };

  const busy = stage === 'loading' || stage === 'finding' || stage === 'taking';
  const message = stage === 'loading' ? t.insert_loading : stage === 'finding' ? t.insert_finding : stage === 'taking' ? t.insert_taking
    : stage === 'frame' ? t.insert_frame_hint : work.current?.found ? t.insert_fix_hint : t.insert_not_found;

  return (
    <div ref={holderRef} className="object-picker" data-testid="object-picker" data-stage={stage}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" style={{ cursor: busy ? 'progress' : 'crosshair' }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      <p className="stage-hint" role="status">{busy && <span className="fm-spinner mr-2 inline-block align-[-2px]" />}{message}</p>
      <div className="picker-actions">
        {(stage === 'ready' || stage === 'finding') && <button className="fm-btn-ghost" onClick={reset}>{t.insert_new_frame}</button>}
        <button className="fm-btn-ghost" onClick={onClose}>{t.insert_close}</button>
        {stage !== 'loading' && stage !== 'frame' && <button className="fm-btn-primary" disabled={busy || !work.current?.found} onClick={take}>{t.insert_use}</button>}
      </div>
    </div>
  );
};

export default ObjectPicker;
