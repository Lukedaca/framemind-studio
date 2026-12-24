import React from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import type { ObjectPlacement, UploadedFile } from '../../types';
import { Range } from './ui';

export interface InsertProps {
  files: UploadedFile[];
  activeFileId: string;
  sourceId: string;
  onSource: (id: string) => void;
  picking: boolean;
  onPick: () => void;
  place: ObjectPlacement | null;
  /** Měřítko, při kterém má objekt stejnou velikost jako na své fotce. */
  baseScale: number;
  hasShadow: boolean;
  onPlace: (place: ObjectPlacement) => void;
  onInsert: () => void;
  onDiscard: () => void;
}

const DEGREE = Math.PI / 180;

/** Panel nástroje Přidat: odkud objekt je a jak sedí na novém místě. */
const InsertControls: React.FC<InsertProps> = (props) => {
  const { t } = useTranslation();
  const { place } = props;
  if (!place) return (
    <>
      <p className="text-[12px] text-ink-200">{t.insert_source}</p>
      <div className="insert-sources custom-scrollbar" role="radiogroup" aria-label={t.insert_source}>
        {props.files.map(file => (
          <button key={file.id} role="radio" aria-checked={file.id === props.sourceId} onClick={() => props.onSource(file.id)} title={file.file.name} aria-label={file.file.name}>
            <img src={file.previewUrl} alt="" loading="lazy" decoding="async" />
            {file.id === props.activeFileId && <span>{t.insert_this_photo}</span>}
          </button>
        ))}
      </div>
      {!props.picking && <button className="fm-btn-primary w-full" onClick={props.onPick}>{t.insert_pick}</button>}
    </>
  );
  const set = (patch: Partial<ObjectPlacement>) => props.onPlace({ ...place, ...patch });
  return (
    <>
      <Range label={t.insert_size} value={Math.round(place.scale / props.baseScale * 100)} min={10} max={300} unit=" %" defaultValue={100} onChange={v => set({ scale: v / 100 * props.baseScale })} />
      <Range label={t.insert_rotation} value={Math.round(place.rotation / DEGREE)} min={-180} max={180} unit="°" onChange={v => set({ rotation: v * DEGREE })} />
      <label className="fm-check"><input type="checkbox" checked={place.flip} onChange={e => set({ flip: e.target.checked })} />{t.insert_flip}</label>
      <Range label={t.insert_match} value={Math.round(place.match * 100)} min={0} max={100} unit=" %" defaultValue={100} onChange={v => set({ match: v / 100 })} />
      <p className="text-[12px] leading-relaxed text-ink-300">{t.insert_match_hint}</p>
      <Range label={t.insert_brightness} value={place.brightness} min={-100} max={100} onChange={v => set({ brightness: v })} />
      {props.hasShadow && <Range label={t.insert_shadow} value={Math.round(place.shadow * 100)} min={0} max={100} unit=" %" defaultValue={100} onChange={v => set({ shadow: v / 100 })} />}
      <div className="flex gap-2">
        <button className="fm-btn-primary flex-1" onClick={props.onInsert}>{t.insert_apply}</button>
        <button className="fm-btn-ghost" onClick={props.onDiscard}>{t.insert_discard}</button>
      </div>
    </>
  );
};

export default InsertControls;
