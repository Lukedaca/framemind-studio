import React, { useState } from 'react';
import type { ManualEdits } from '../../types';
import MaskEditor from './MaskEditor';
import type { RawRecipe } from '../../services/rawDevelop';
import { useTranslation } from '../../contexts/LanguageContext';
import Histogram from '../Histogram';
import { Fold, Range, Segmented } from './ui';

// Jeden panel pro všechny úpravy: nahoře to, co se používá na každé fotce,
// níž složené pokročilé nástroje. Hledání prochází i složené oddíly.
import { SECTIONS, type Control } from '../../utils/editControls';

const BANDS: [string, string, string][] = [
  ['#e5484d', 'Červená', 'Red'], ['#e8c63c', 'Žlutá', 'Yellow'], ['#46b45e', 'Zelená', 'Green'],
  ['#3bbcc8', 'Azurová', 'Cyan'], ['#4c74e8', 'Modrá', 'Blue'], ['#c04ad0', 'Purpurová', 'Magenta'],
];

const RATIOS: { value: string; ratio: number | undefined; label: string }[] = [
  { value: 'orig', ratio: undefined, label: '' },
  { value: '1:1', ratio: 1, label: '1:1' },
  { value: '4:5', ratio: 4 / 5, label: '4:5' },
  { value: '3:2', ratio: 3 / 2, label: '3:2' },
  { value: '16:9', ratio: 16 / 9, label: '16:9' },
];

/** Hledání bez ohledu na velikost písmen a diakritiku. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface AdjustPanelProps {
  edits: ManualEdits;
  file: File;
  previewUrl: string | null;
  onChange: <K extends keyof ManualEdits>(key: K, value: ManualEdits[K]) => void;
  onAuto: () => void;
  onReset: () => void;
  onSync: () => void;
  onApplyToAll: () => void;
  /** Sjednotí tón celé sady podle této fotky; chybí u jediné fotky. */
  onMatch?: () => void;
  fileCount: number;
  onChangeStart: () => void;
  onChangeEnd: () => void;
  isAutoRunning: boolean;
  busy: boolean;
  zebra: boolean;
  onZebra: () => void;
  recipe?: RawRecipe;
  onDevelop?: (recipe: RawRecipe) => void;
}

const AdjustPanel: React.FC<AdjustPanelProps> = (props) => {
  const { edits, onChange, onChangeStart, onChangeEnd } = props;
  const { t, language } = useTranslation();
  const cs = language === 'cs';
  const [query, setQuery] = useState('');
  const [maskOpen, setMaskOpen] = useState(false);
  const [raw, setRaw] = useState<RawRecipe>(props.recipe ?? { ev: 0, cameraWB: true, recover: true });
  const tone = edits.darkroom ?? {};
  const needle = plain(query.trim());
  const ratioValue = RATIOS.find((r) => r.ratio === edits.aspectRatio)?.value ?? 'orig';

  const initial = (c: Control) => c.initial ?? 0;
  const read = (c: Control) => (c.basic ? edits[c.basic] : tone[c.tone!]) ?? initial(c);
  const write = (c: Control, value: number) => {
    if (c.basic) onChange(c.basic, value);
    else onChange('darkroom', { ...tone, [c.tone!]: value });
  };
  const reset = (items: Control[]) => {
    onChangeStart();
    const next = { ...tone };
    for (const c of items) {
      if (c.basic) onChange(c.basic, 0);
      else delete next[c.tone!];
    }
    if (items.some((c) => c.tone)) onChange('darkroom', next);
    onChangeEnd();
  };

  const visible = SECTIONS
    .map((section) => {
      const title = cs ? section.cs : section.en;
      const items = !needle || plain(title).includes(needle)
        ? section.items
        : section.items.filter((c) => plain(cs ? c.cs : c.en).includes(needle));
      return { ...section, title, shown: items };
    })
    .filter((section) => section.shown.length > 0);
  const cropShown = !needle || plain(t.adjust_crop).includes(needle);
  const masksShown = !needle || plain(cs ? 'Lokální masky štětec kruh přechod' : 'Local masks brush radial linear').includes(needle);

  return (
    <fieldset className="adjust min-w-0" disabled={props.busy}>
      <div className="adjust-top">
        <Histogram imageUrl={props.previewUrl} />
        <div className="flex gap-2">
          <button onClick={props.onAuto} disabled={props.isAutoRunning} title={t.adjust_auto_hint} className="fm-btn-primary flex-1">
            {t.adjust_auto}
          </button>
          <button onClick={props.onZebra} aria-pressed={props.zebra} title={t.adjust_zebra_hint} className="fm-btn-ghost">Zebra</button>
          <button onClick={props.onReset} title={t.adjust_reset_hint} className="fm-btn-ghost">{t.manual_reset}</button>
        </div>
        <button type="button" className="fm-btn-ghost w-full" disabled={props.isAutoRunning} onClick={props.onSync}>
          {cs ? 'Moje styly a přenos úprav' : 'My styles and sync'}
        </button>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
          placeholder={t.adjust_search}
          aria-label={t.adjust_search}
          className="fm-input"
        />
      </div>

      {masksShown &&
        <button className="fm-btn-ghost w-full" disabled={props.isAutoRunning} onClick={() => setMaskOpen(true)}>
          {cs ? 'Lokální masky' : 'Local masks'} ({edits.masks?.length ?? 0})
        </button>}
      {maskOpen && <MaskEditor file={props.file} edits={edits} onClose={() => setMaskOpen(false)} onSave={masks => onChange('masks', masks)} />}

      {props.onDevelop && !needle && (
        <Fold id="raw" title={`RAW · ${props.recipe ? 'sRGB' : 'JPEG'}`}>
          <Range label={cs ? 'Expozice (EV)' : 'Exposure (EV)'} min={-2} max={2} step={0.1} value={raw.ev} onChange={(ev) => setRaw({ ...raw, ev })} />
          <label className="fm-check"><input type="checkbox" checked={raw.cameraWB} onChange={() => setRaw({ ...raw, cameraWB: !raw.cameraWB })} />{cs ? 'Vyvážení z fotoaparátu' : 'Camera white balance'}</label>
          <label className="fm-check"><input type="checkbox" checked={raw.recover} onChange={() => setRaw({ ...raw, recover: !raw.recover })} />{cs ? 'Obnova světel' : 'Recover highlights'}</label>
          <button className="fm-btn-ghost w-full" onClick={() => props.onDevelop!(raw)}>{cs ? 'Vyvolat z originálu' : 'Develop from original'} · 16 → 8 bit</button>
        </Fold>
      )}

      {visible.map((section) => (
        <Fold
          key={section.id + (needle ? ':search' : '')}
          id={needle ? undefined : section.id}
          title={section.title}
          defaultOpen={!!needle || section.open}
          changed={section.items.some((c) => read(c) !== initial(c))}
          onReset={() => reset(section.items)}
        >
          {section.id === 'hsl' && (
            <div className="flex gap-2" role="radiogroup" aria-label={section.title}>
              {BANDS.map(([color, cz, en], band) => (
                <button key={color} role="radio" aria-checked={band === (tone.band ?? 0)} aria-label={cs ? cz : en} title={cs ? cz : en}
                  className="fm-swatch" style={{ background: color }} onClick={() => onChange('darkroom', { ...tone, band })} />
              ))}
            </div>
          )}
          {section.id === 'curves' && !needle && (
            <svg viewBox="0 0 256 128" className="w-full rounded bg-black/30" aria-hidden>
              <path d="M0 128 L256 0" stroke="#42454a" />
              <polyline stroke="#a2bcff" fill="none" strokeWidth="2" points={[0, 64, 128, 192, 255].map((x, i) => x + ',' + (128 - (x + 0.6 * ([tone.black, tone.low, tone.mid, tone.high, tone.white][i] ?? 0)) / 2)).join(' ')} />
            </svg>
          )}
          {section.shown.map((c) => (
            <Range key={c.basic ?? c.tone} label={cs ? c.cs : c.en} value={read(c)} min={c.min ?? -100} defaultValue={initial(c)}
              onChange={(v) => write(c, v)} onChangeStart={onChangeStart} onChangeEnd={onChangeEnd} />
          ))}
        </Fold>
      ))}

      {cropShown && (
        <Fold id="crop" title={t.adjust_crop} defaultOpen>
          <Segmented
            size="sm"
            value={ratioValue}
            onChange={(v) => {
              onChangeStart();
              onChange('aspectRatio', RATIOS.find((r) => r.value === v)?.ratio);
              onChange('cropRect', undefined);
              onChangeEnd();
            }}
            options={RATIOS.map((r) => ({ value: r.value, label: r.value === 'orig' ? t.export_original : r.label }))}
          />
        </Fold>
      )}

      {needle && !visible.length && !cropShown && !masksShown && <p className="px-4 py-6 text-center text-[13px] text-ink-300">{t.adjust_search_empty}</p>}

      {props.fileCount > 1 && !needle && (
        <Fold id="set" title={t.adjust_set} defaultOpen>
          <button type="button" onClick={props.onApplyToAll} className="fm-btn-ghost w-full">
            {t.adjust_apply_all.replace('{count}', String(props.fileCount))}
          </button>
          {props.onMatch && <button type="button" onClick={props.onMatch} className="fm-btn-ghost w-full">{cs ? 'Sjednotit podle této fotky' : 'Match this frame'}</button>}
        </Fold>
      )}
    </fieldset>
  );
};

export default AdjustPanel;
