import React, { useEffect, useRef, useState } from 'react';

// Sdílené prvky panelů editoru. Vzhled drží třídy fm-* ve styles.css.

export const PanelSection: React.FC<{ title: string; action?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  action,
  children,
}) => (
  <section className="panel-section">
    <div className="mb-3 flex items-center justify-between">
      <h3>{title}</h3>
      {action}
    </div>
    <div className="space-y-3">{children}</div>
  </section>
);

const FOLDS_KEY = 'fm.folds';
const loadFolds = (): Record<string, boolean> => {
  try { return JSON.parse(localStorage.getItem(FOLDS_KEY) || '{}') || {}; } catch { return {}; }
};

interface FoldProps {
  /** Pod tímto klíčem si studio pamatuje, jestli je oddíl otevřený. */
  id?: string;
  title: string;
  defaultOpen?: boolean;
  /** V oddílu je něco nastavené: ukáže se to i na složeném nadpisu. */
  changed?: boolean;
  onReset?: () => void;
  children: React.ReactNode;
}

/** Skládací oddíl panelu. */
export const Fold: React.FC<FoldProps> = ({ id, title, defaultOpen = false, changed = false, onReset, children }) => {
  const [open, setOpen] = useState(() => (id ? loadFolds()[id] : undefined) ?? defaultOpen);
  return (
    <details
      className="fold"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (next === open) return;
        setOpen(next);
        if (id) try { localStorage.setItem(FOLDS_KEY, JSON.stringify({ ...loadFolds(), [id]: next })); } catch { /* jen preference */ }
      }}
    >
      <summary>
        <svg viewBox="0 0 12 12" aria-hidden><path d="m4 2.5 4 3.5-4 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span>{title}</span>
        {changed && onReset && (
          <button type="button" className="fold-reset" aria-label={`${title}: vrátit`} title="Vrátit oddíl na výchozí hodnoty"
            onClick={(e) => { e.preventDefault(); onReset(); }} />
        )}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
};

interface RangeProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Hodnota po dvojkliku; bez ní 0, u jednostranného posuvníku minimum. */
  defaultValue?: number;
  onChange: (value: number) => void;
  onChangeStart?: () => void;
  onChangeEnd?: () => void;
}

// Posuvník s nulou uprostřed (−100…100) vybarvuje od středu, jednostranný od kraje.
// Dvojklik na popisek vrací výchozí hodnotu.
export const Range: React.FC<RangeProps> = ({ label, value, min = -100, max = 100, step = 1, unit = '', defaultValue, onChange, onChangeStart, onChangeEnd }) => {
  const interacting = useRef(false);
  const endRef = useRef(onChangeEnd);
  endRef.current = onChangeEnd;
  const begin = () => { if (!interacting.current) { interacting.current = true; onChangeStart?.(); } };
  const end = () => { if (interacting.current) { interacting.current = false; endRef.current?.(); } };
  useEffect(() => {
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      end();
    };
  }, []);
  const origin = min < 0 ? 0 : min;
  const reset = defaultValue ?? origin;
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const from = Math.min(pct(origin), pct(value));
  const to = Math.max(pct(origin), pct(value));
  return (
    <label className="fm-control">
      <span className="fm-control-label" onDoubleClick={() => onChange(reset)} title="Dvojklik = výchozí">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={begin}
        onBlur={end}
        onKeyDown={e => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) begin(); }}
        onKeyUp={end}
        onChange={(e) => onChange(Number(e.target.value))}
        className="fm-range"
        style={{ '--from': `${from}%`, '--to': `${to}%` } as React.CSSProperties}
      />
      <span className={`fm-control-value ${value === reset ? '' : 'is-set'}`}>{value > 0 && min < 0 ? '+' : ''}{value}{unit}</span>
    </label>
  );
};

interface SegmentedProps<T extends string | number> {
  value: T;
  options: { value: T; label: React.ReactNode; hint?: string }[];
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
}

export function Segmented<T extends string | number>({ value, options, onChange, size = 'md' }: SegmentedProps<T>) {
  return (
    <div className={`fm-seg fm-seg--stretch ${size === 'sm' ? 'fm-seg--sm' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={o.value === value ? 'is-active' : ''}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
