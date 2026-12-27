import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import type { ManualEdits, UploadedFile } from '../../types';
import { GLOBAL_SECTIONS, LOOK_KEYS, lookKey } from '../../utils/editControls';
import { applyLook, editsEqual, INITIAL_EDITS } from '../../utils/editorHistory';
import { confirmAction } from '../../utils/confirmAction';

type Style = { name: string; keys: string[]; edits: ManualEdits };
const storage = 'fm.styles.v1';
function loadStyles(): Style[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? '[]');
    return saved.filter((s: Style) => s && typeof s.name === 'string' && Array.isArray(s.keys)
      && s.keys.every(key => LOOK_KEYS.has(key)) && s.edits && GLOBAL_SECTIONS.every(section =>
        section.items.every(c => {
          const value = c.basic ? s.edits[c.basic] : s.edits.darkroom?.[c.tone!] ?? 0;
          return Number.isFinite(value) && value >= (c.min ?? -100) && value <= 100;
        })));
  } catch { return []; }
}

interface Props {
  files: UploadedFile[];
  active: UploadedFile;
  onClose: () => void;
  onApply: (updates: Record<string, ManualEdits>, label: string) => void;
}

export default function StyleDialog({ files, active, onClose, onApply }: Props) {
  const cs = useTranslation().language === 'cs';
  const dialog = useRef<HTMLDialogElement>(null);
  const [styles, setStyles] = useState(loadStyles);
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  const [style, setStyle] = useState<Style>();
  const source = style?.edits ?? active.edits ?? INITIAL_EDITS;
  const [keys, setKeys] = useState(() => new Set([...LOOK_KEYS].filter(key =>
    !editsEqual(applyLook(source, INITIAL_EDITS, new Set([key])), INITIAL_EDITS))));
  const [ids, setIds] = useState(new Set<string>());
  const targets = style ? files : files.filter(f => f.id !== active.id);
  const toggle = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  };
  const updates: Record<string, ManualEdits> = {};
  for (const f of targets) if (ids.has(f.id)) {
    const next = applyLook(source, f.edits, keys);
    if (!editsEqual(next, f.edits)) updates[f.id] = next;
  }
  const count = Object.keys(updates).length;
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const select = (s?: Style) => {
    setStyle(s);
    setKeys(new Set(s?.keys ?? LOOK_KEYS));
    setIds(new Set(s ? [active.id] : []));
  };
  function persist(next: Style[]) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setStyles(next);
      setError(false);
      return true;
    } catch { setError(true); return false; }
  }
  const fileName = (f: UploadedFile) => f.originalFile?.name ?? f.file.name;
  const save = () => {
    const next = { name: name.trim(), keys: [...keys], edits: applyLook(source, INITIAL_EDITS, keys) };
    if (persist([...styles, next])) { setName(''); select(next); }
  };
  const remove = async () => {
    if (style && await confirmAction((cs ? 'Smazat styl ' : 'Delete style ') + style.name + '?')
      && persist(styles.filter(s => s !== style))) select();
  };
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="style-title"
    className="m-auto w-[840px] max-w-[94vw] max-h-[92vh] overflow-y-auto rounded-xl border border-hairline bg-ink-950 p-5 text-ink-100 backdrop:bg-black/70">
    <div className="flex items-center justify-between gap-3">
      <h2 id="style-title" className="text-lg font-semibold">{cs ? 'Moje styly a přenos úprav' : 'My styles and sync'}</h2>
      <button className="fm-btn-ghost" onClick={onClose}>{cs ? 'Zrušit' : 'Cancel'}</button>
    </div>
    <div className="flex gap-2 my-3">
      <select className="fm-input min-w-0 flex-1" aria-label={cs ? 'Zdroj úprav' : 'Source'} value={style ? styles.indexOf(style) : -1}
        onChange={e => select(styles[+e.target.value])}>
        <option value={-1}>{fileName(active)}</option>
        {styles.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
      </select>
      {style && <button className="fm-btn-ghost" onClick={remove}>{cs ? 'Smazat styl' : 'Delete style'}</button>}
    </div>
    <div className="grid gap-5 md:grid-cols-[1.3fr_1fr]">
      <section>
        <div className="flex items-center gap-3 mb-2 text-sm">
          <strong>{cs ? 'Úpravy' : 'Adjustments'}</strong>
          <button onClick={() => setKeys(new Set(style?.keys ?? LOOK_KEYS))}>{cs ? 'Vše' : 'All'}</button>
          <button onClick={() => setKeys(new Set())}>{cs ? 'Nic' : 'None'}</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {GLOBAL_SECTIONS.map(s => {
            const items = (s.id === 'hsl' ? s.items.slice(0, 1) : s.items).filter(c => !style || style.keys.includes(lookKey(c)));
            return items.length > 0 && <fieldset key={s.id} className="space-y-1">
              <legend className="text-xs font-semibold text-ink-300 mb-1">{cs ? s.cs : s.en}</legend>
              {items.map(c => {
                const key = lookKey(c);
                const value = c.basic ? source[c.basic] : source.darkroom?.[c.tone!] ?? 0;
                return <label key={key} className="fm-check">
                  <input type="checkbox" checked={keys.has(key)} onChange={() => setKeys(toggle(keys, key))}/>
                  {key === 'hsl' ? (cs ? 'Celé pásmo HSL' : 'Entire HSL band') : cs ? c.cs : c.en}
                  {key !== 'hsl' && <span className="ml-auto font-mono">{value}</span>}
                </label>;
              })}
            </fieldset>;
          })}
        </div>
        <div className="flex gap-2 mt-4">
          <input className="fm-input flex-1 min-w-0" maxLength={60} placeholder={cs ? 'Název nového stylu' : 'New style name'}
            aria-label={cs ? 'Název stylu' : 'Style name'} value={name} onChange={e => setName(e.target.value)}/>
          <button className="fm-btn-ghost" disabled={!keys.size || !name.trim() || styles.some(s => s.name === name.trim())}
            onClick={save}>{cs ? 'Uložit styl' : 'Save style'}</button>
        </div>
        {error && <p role="alert">{cs ? 'Styly nelze uložit' : 'Cannot save styles'}</p>}
      </section>
      <section>
        <div className="flex gap-3 text-sm mb-2">
          <strong>{cs ? 'Fotky' : 'Photos'} ({ids.size})</strong>
          <button onClick={() => setIds(new Set(targets.map(f => f.id)))}>{cs ? 'Vše' : 'All'}</button>
          <button onClick={() => setIds(new Set(targets.filter(f => f.culling?.manualDecision === 'keep').map(f => f.id)))}>{cs ? 'Ruční K' : 'Manual K'}</button>
          <button onClick={() => setIds(new Set())}>{cs ? 'Nic' : 'None'}</button>
        </div>
        {!targets.length && <p className="text-sm">{cs ? 'Ulož styl pro další focení nebo vyber uložený styl' : 'Save a style for another shoot or choose a saved style'}</p>}
        <div className="max-h-[42vh] overflow-y-auto custom-scrollbar">
          {targets.map(f => <label key={f.id} className="fm-check py-1">
            <input type="checkbox" checked={ids.has(f.id)} onChange={() => setIds(toggle(ids, f.id))}/>
            <img className="w-14 h-10 object-contain bg-black" src={f.previewUrl} loading="lazy" alt=""/>
            <span className="truncate" title={fileName(f)}>{fileName(f)}</span>
          </label>)}
        </div>
      </section>
    </div>
    <footer className="mt-4 flex flex-wrap gap-3 items-center border-t border-hairline pt-4">
      <p className="flex-1 text-xs text-ink-300">{cs ? 'Zaškrtnuté hodnoty včetně nul přepíšou původní nastavení. Masky, ořez, retuš a vodoznak zůstanou. Celou změnu vrátíš přes Ctrl+Z.' : 'Checked values including zeros replace existing settings. Masks, crop, retouching and watermark stay. Undo with Ctrl+Z.'}</p>
      <button className="fm-btn-primary" disabled={!count} onClick={() => {
        onApply(updates, style?.name ?? (cs ? 'Přenos úprav' : 'Sync adjustments')); onClose();
      }}>{cs ? 'Použít změny' : 'Apply changes'} ({count})</button>
    </footer>
  </dialog>;
}
