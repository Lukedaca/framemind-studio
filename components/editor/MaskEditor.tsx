import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import type { ManualEdits } from '../../types';
import { maskWeights, type LocalMask } from '../../utils/localMasks';
import { EditorPreviewRenderer } from '../../utils/editorPreview';
import { Range, Segmented } from './ui';

interface Props {
  file: File;
  edits: ManualEdits;
  onClose: () => void;
  onSave: (masks: LocalMask[]) => void;
}

const createMask = (): LocalMask => ({
  kind: 'brush', paths: [], radius: 5, feather: 60, exposure: 0, saturation: 0, temperature: 0,
});

export default function MaskEditor({ file, edits, onClose, onSave }: Props) {
  const cs = useTranslation().language === 'cs';
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number | null>(null);
  const renderer = useRef<EditorPreviewRenderer | null>(null);
  const [masks, setMasks] = useState(() => edits.masks?.length ? edits.masks : [createMask()]);
  const [index, setIndex] = useState(0);
  const [show, setShow] = useState(true);
  const [preview, setPreview] = useState('');
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const mask = masks[index];
  const change = (patch: Partial<LocalMask>) => setMasks(prev => prev.map((m, i) => i === index ? { ...m, ...patch } : m));
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    renderer.current = new EditorPreviewRenderer();
    return () => { renderer.current?.dispose(); node.close(); };
  }, []);
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const blob = await renderer.current!.render(file, 'mask', { ...edits, masks });
        if (!stale) { setFailed(false); setPreview(URL.createObjectURL(blob)); }
      } catch { if (!stale) setFailed(true); }
    }, 70);
    return () => { stale = true; clearTimeout(timer); };
  }, [file, edits, masks]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!show || !canvas.current) return;
    const ctx = canvas.current.getContext('2d')!;
    const { w, h } = size;
    const overlay = ctx.createImageData(w, h);
    const weights = maskWeights(mask, w, h);
    for (let i = 0; i < weights.length; i++) {
      overlay.data[i*4] = 255;
      overlay.data[i*4+2] = 80;
      overlay.data[i*4+3] = weights[i] * .46;
    }
    ctx.putImageData(overlay, 0, 0);
  }, [mask, show, size]);
  const draw = (e: React.PointerEvent<HTMLCanvasElement>, start: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const unit = (v: number) => Math.min(1, Math.max(0, v));
    const point = { x: unit((e.clientX-rect.left)/rect.width), y: unit((e.clientY-rect.top)/rect.height) };
    setMasks(prev => prev.map((m, i) => {
      if (i !== index) return m;
      const paths = m.paths.slice();
      if (start) {
        if (m.kind !== 'brush') paths.length = 0;
        paths.push([point]);
      } else {
        const path = paths[paths.length-1];
        if (!path) return m;
        paths[paths.length-1] = m.kind === 'brush' ? [...path, point] : [path[0], point];
      }
      return { ...m, paths };
    }));
  };
  const remove = () => {
    setMasks(masks.length === 1 ? [createMask()] : masks.filter((_, i) => i !== index));
    setIndex(Math.max(0, index-1));
  };
  const label = cs ? 'Lokální masky' : 'Local masks';
  return <dialog ref={dialog} onCancel={onClose} aria-label={label}
    className="m-auto w-[94vw] max-w-[1500px] max-h-[94vh] overflow-auto bg-ink-950 text-ink-100 border border-hairline rounded-lg backdrop:bg-black/80">
    <div className="grid lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 bg-black grid place-items-center min-h-48">
        {failed && <p role="alert">{cs ? 'Náhled se nezdařil' : 'Preview failed'}</p>}
        {preview && <div className="relative">
          <img alt="" src={preview} className="max-w-full max-h-[80vh] block" style={{ width:'auto', height:'auto' }} draggable={false}
            onLoad={e => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}/>
          <canvas ref={canvas} width={size.w} height={size.h} aria-label={label}
            className="absolute inset-0 w-full h-full cursor-crosshair touch-none" style={{ opacity: show ? 1 : 0 }}
            onPointerDown={e => {
              if (e.button !== 0 || drag.current !== null) return;
              drag.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); draw(e, true);
            }}
            onPointerMove={e => { if (drag.current === e.pointerId) draw(e, false); }}
            onLostPointerCapture={() => { drag.current = null; }}/>
        </div>}
      </div>
      <section className="p-4 space-y-4">
        <h2 className="font-semibold">{label}</h2>
        <div className="flex gap-2 flex-wrap">
          {masks.map((_, i) => <button key={i} aria-pressed={i === index} className={i === index ? 'fm-btn-primary' : 'fm-btn-ghost'}
            onClick={() => setIndex(i)}>{i+1}</button>)}
          <button className="fm-btn-ghost" onClick={() => { setIndex(masks.length); setMasks([...masks, createMask()]); }}>{cs ? '+ Maska' : '+ Mask'}</button>
        </div>
        <Segmented value={mask.kind} onChange={kind => {
          if (mask.kind === kind) return;
          if (!mask.paths.length) change({ kind });
          else {
            setIndex(masks.length);
            setMasks([...masks, { ...createMask(), kind }]);
          }
        }} options={[
          { value: 'brush', label: cs ? 'Štětec' : 'Brush' }, { value: 'radial', label: cs ? 'Kruh' : 'Radial' },
          { value: 'linear', label: cs ? 'Přechod' : 'Linear' },
        ]} />
        <p className="text-xs text-ink-300">{cs ? 'Táhni po fotce. U kruhu začni uprostřed, u přechodu na silnější straně. Maska se vztahuje k aktuálnímu ořezu.' : 'Drag on the image. Start at the centre of a circle or the strong end of a gradient. Masks follow the output crop.'}</p>
        <label className="fm-check"><input type="checkbox" checked={show} onChange={() => setShow(!show)}/>{cs ? 'Ukázat oblast' : 'Show overlay'}</label>
        {mask.kind === 'brush' && <Range label={cs ? 'Poloměr' : 'Radius'} min={1} max={40} value={mask.radius} onChange={radius => change({ radius })}/>}
        {mask.kind !== 'linear' && <Range label={cs ? 'Měkkost' : 'Feather'} min={0} value={mask.feather} onChange={feather => change({ feather })}/>}
        <Range label={cs ? 'Expozice' : 'Exposure'} min={-2} max={2} step={.1} unit=" EV" value={mask.exposure} onChange={exposure => change({ exposure })}/>
        <Range label={cs ? 'Sytost' : 'Saturation'} value={mask.saturation} onChange={saturation => change({ saturation })}/>
        <Range label={cs ? 'Teplota' : 'Temperature'} value={mask.temperature} onChange={temperature => change({ temperature })}/>
        <Range label={cs ? 'Ostrost' : 'Sharpness'} min={0} value={mask.sharpness ?? 0} onChange={sharpness => change({ sharpness })}/>
        <div className="flex gap-2">
          <button className="fm-btn-ghost" disabled={!mask.paths.length} onClick={() => change({ paths: mask.paths.slice(0,-1) })}>{cs ? 'Zpět tah' : 'Undo stroke'}</button>
          <button className="fm-btn-ghost" onClick={remove}>{cs ? 'Odebrat masku' : 'Remove mask'}</button>
        </div>
        <div className="flex gap-2 border-t border-hairline pt-4">
          <button className="fm-btn-ghost" onClick={onClose}>{cs ? 'Zrušit' : 'Cancel'}</button>
          <button className="fm-btn-primary" disabled={failed || !preview} onClick={() => {
            onSave(masks.filter(m => m.paths.some(path => path.length >= (m.kind === 'brush' ? 1 : 2))));
            onClose();
          }}>{cs ? 'Použít masky' : 'Apply masks'}</button>
        </div>
      </section>
    </div>
  </dialog>;
}
