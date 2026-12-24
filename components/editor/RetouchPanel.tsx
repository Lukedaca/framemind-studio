import React from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import type { InpaintContext } from '../../utils/inpaintMath';
import type { RetouchLayer } from '../../types';
import type { ActiveRetouchTool } from './ToolDock';
import InsertControls, { type InsertProps } from './InsertControls';
import { Fold, PanelSection, Range, Segmented } from './ui';

export type LassoStatus =
  | { state: 'idle' }
  | { state: 'reading' }
  | { state: 'ready' }
  | { state: 'error'; message: string };

interface LassoProps {
  status: LassoStatus;
  busy: boolean;
  objectCount: number;
  /** Zvolená velikost posledního objektu (index do seřazených kandidátů). */
  level: number | null;
  levelCount: number;
  onLevelChange: (level: number) => void;
  onRemove: () => void;
  onClear: () => void;
}

interface RetouchPanelProps {
  tool: ActiveRetouchTool;
  lasso: LassoProps;
  insert: InsertProps;
  context: InpaintContext;
  onContextChange: (context: InpaintContext) => void;
  compareVariants: boolean;
  onCompareVariantsChange: (enabled: boolean) => void;
  harmonize: boolean;
  onHarmonizeChange: (enabled: boolean) => void;
  linesOnly: boolean;
  onLinesOnlyChange: (enabled: boolean) => void;
  perspective: number;
  onPerspectiveChange: (value: number) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  brushHardness: number;
  onBrushHardnessChange: (value: number) => void;
  /** Měkkost okraje výběru v pixelech fotky. */
  feather: number;
  onFeatherChange: (value: number) => void;
  strength: number;
  onStrengthChange: (value: number) => void;
  layers: RetouchLayer[];
  onLayersChange: (layers: RetouchLayer[]) => void;
  showChanges: boolean;
  onShowChanges: (show: boolean) => void;
  /** Podíl fotky, do kterého retuš zasáhla (0–1); null, dokud se nepočítá. */
  changedShare: number | null;
}

const LassoControls: React.FC<LassoProps> = (props) => {
  const { t } = useTranslation();
  const { status } = props;
  const levelLabels = [t.lasso_level_part, t.lasso_level_object, t.lasso_level_whole];
  return (
    <>
      {(status.state === 'reading' || props.busy) && (
        <p className="flex items-center gap-2 text-[12px] text-ink-300">
          <span className="fm-spinner" />
          {status.state === 'reading' ? t.lasso_reading : t.lasso_finding}
        </p>
      )}
      {status.state === 'error' && <p className="text-[12px] leading-relaxed text-fm-red">{status.message}</p>}
      {props.objectCount > 0 && props.level !== null && props.levelCount > 1 && (
        <div className="space-y-2">
          <p className="text-[12px] text-ink-200">{t.lasso_level}</p>
          <Segmented
            value={String(props.level)}
            onChange={(v) => props.onLevelChange(Number(v))}
            options={Array.from({ length: props.levelCount }, (_, i) => ({
              value: String(i),
              label: levelLabels[Math.round((i * (levelLabels.length - 1)) / Math.max(1, props.levelCount - 1))],
            }))}
          />
        </div>
      )}
      <div className="flex gap-2">
        <button onClick={props.onRemove} disabled={props.objectCount === 0 || props.busy} className="fm-btn-primary flex-1">{t.lasso_remove}</button>
        <button onClick={props.onClear} disabled={props.objectCount === 0} className="fm-btn-ghost">{t.lasso_clear}</button>
      </div>
    </>
  );
};

const RetouchPanel: React.FC<RetouchPanelProps> = (props) => {
  const { t, language } = useTranslation();
  const { tool, layers } = props;
  const samples = tool === 'clone' || tool === 'heal';
  const heading = { brush: t.retouch_title, lasso: t.retouch_tool_lasso, clone: t.retouch_tool_clone, heal: t.retouch_tool_heal, insert: t.insert_title }[tool];
  const lead = { brush: t.retouch_lead, lasso: t.lasso_hint, clone: t.retouch_sample_hint, heal: t.retouch_heal_desc, insert: props.insert.place ? t.insert_place_lead : t.insert_lead }[tool];
  const contextHint = { auto: t.retouch_context_auto_desc, detail: t.retouch_context_detail_desc, wide: t.retouch_context_wide_desc }[props.context];
  const layerName = (layer: RetouchLayer) => !layer.op ? t.retouch_layer_plain
    : layer.op.tool === 'fill' ? t.retouch_layer_fill
    : layer.op.tool === 'insert' ? t.retouch_layer_insert
    : layer.op.heal ? t.retouch_tool_heal : t.retouch_tool_clone;

  return (
    <div>
      <section className="panel-section">
        <h2 className="font-display text-[17px] text-ink-50">{heading}</h2>
        <p className="mb-4 mt-1.5 text-[13px] leading-relaxed text-ink-300">{lead}</p>
        <div className="space-y-3">
          {tool === 'insert' && <InsertControls {...props.insert} />}
          {tool !== 'lasso' && tool !== 'insert' && <>
            <Range label={t.retouch_brush_size} value={props.brushSize} min={8} max={240} unit=" px" defaultValue={48} onChange={props.onBrushSizeChange} />
            <Range label={t.retouch_brush_hardness} value={props.brushHardness} min={0} max={100} unit=" %" defaultValue={85} onChange={props.onBrushHardnessChange} />
          </>}
          {tool !== 'insert' && <Range label={t.retouch_strength} value={props.strength} min={10} max={100} unit=" %" defaultValue={100} onChange={props.onStrengthChange} />}
          {samples && <Range label={t.retouch_perspective} value={props.perspective} min={-80} max={80} unit=" %" onChange={props.onPerspectiveChange} />}
          {tool === 'brush' && <label className="fm-check"><input type="checkbox" checked={props.linesOnly} onChange={() => props.onLinesOnlyChange(!props.linesOnly)} />{t.retouch_lines_only}</label>}
          {tool === 'lasso' && <Range label={t.lasso_feather} value={props.feather} min={0} max={60} unit=" px" onChange={props.onFeatherChange} />}
          {tool === 'lasso' && <LassoControls {...props.lasso} />}
        </div>
      </section>

      {!samples && tool !== 'insert' && (
        <Fold id="retouch-fill" title={t.retouch_context}>
          <Segmented<InpaintContext>
            size="sm"
            value={props.context}
            onChange={props.onContextChange}
            options={[
              { value: 'auto', label: t.retouch_context_auto },
              { value: 'detail', label: t.retouch_context_detail },
              { value: 'wide', label: t.retouch_context_wide },
            ]}
          />
          <p className="text-[12px] leading-relaxed text-ink-300">{contextHint}</p>
          <label className="fm-check"><input type="checkbox" checked={props.harmonize} onChange={(e) => props.onHarmonizeChange(e.target.checked)} />{t.retouch_harmonize}</label>
          <label className="fm-check" title={t.retouch_compare_variants_desc}><input type="checkbox" checked={props.compareVariants} onChange={(e) => props.onCompareVariantsChange(e.target.checked)} />{t.retouch_compare_variants}</label>
        </Fold>
      )}

      {layers.length > 0 && (
        <Fold id="retouch-layers" title={`${t.retouch_layers} · ${layers.length}`} defaultOpen>
          <label className="fm-check"><input type="checkbox" checked={props.showChanges} onChange={(e) => props.onShowChanges(e.target.checked)} />{t.retouch_show_changes}</label>
          {props.showChanges && props.changedShare !== null && (
            <p className="text-[12px] text-ink-300">{t.retouch_changed_share.replace('{share}', (props.changedShare * 100).toLocaleString(language === 'cs' ? 'cs-CZ' : 'en-GB', { maximumFractionDigits: props.changedShare < 0.01 ? 2 : 1 }))}</p>
          )}
          {layers.map((layer, i) => (
            <div key={i} className="layer-row">
              <span className="min-w-0 flex-1 truncate">{i + 1}. {layerName(layer)}</span>
              <select value={layer.opacity} aria-label={`${t.retouch_layer_opacity} ${i + 1}`}
                onChange={(e) => props.onLayersChange(layers.map((v, k) => (k === i ? { ...v, opacity: +e.target.value } : v)))}>
                {[0, 25, 50, 75, 100].map((n) => <option key={n} value={n}>{n} %</option>)}
              </select>
              <button onClick={() => props.onLayersChange(layers.filter((_, k) => k !== i))}>{t.retouch_layer_remove}</button>
            </div>
          ))}
        </Fold>
      )}

      <PanelSection title={t.retouch_controls}>
        <p className="text-[12px] leading-relaxed text-ink-300">{tool === 'insert' ? t.insert_shortcuts : t.retouch_shortcuts}</p>
        <p className="text-[12px] leading-relaxed text-ink-300">{tool === 'insert' ? t.insert_privacy : t.retouch_privacy}</p>
      </PanelSection>
    </div>
  );
};

export default RetouchPanel;
