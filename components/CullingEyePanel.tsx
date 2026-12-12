import React, { useMemo, useRef, useState } from 'react';
import type { CullingGenre, CullingResult, UploadedFile } from '../types';
import { CRITERIA, type Criterion } from '../utils/cullingCriteria';
import { explain, rank, standardize } from '../utils/cullingProfile';
import { pairArchive } from '../utils/archive';
import { moments, shortlist } from '../utils/moments';
import { forgetProfile, learnShoot, loadProfile } from '../services/cullingProfileStore';
import { CullingSession } from '../services/cullingSession';
import { isRawFile, processRawFile } from '../utils/rawProcessor';
import { getEffectiveDecision } from '../utils/cullingEngine';

interface Props {
  files: UploadedFile[];
  cullingMap: Map<string, CullingResult>;
  genre: CullingGenre;
  disabled: boolean;
  tr: (key: string) => string;
  notify: (message: string, type?: 'info' | 'error') => void;
  /** Marks the automatic selection (and its reasons) on the results; never changes a decision. */
  onSelection: (picks: Map<string, { score: number; why: string[] }>) => void;
}

const criteriaOf = (result?: CullingResult) => result?.metrics.criteria?.version === 1 ? result.metrics.criteria.values as Record<Criterion, number> : undefined;

/** Automatic selection: what the profile has learned from the photographer's decisions, selecting, and learning. */
const CullingEyePanel: React.FC<Props> = ({ files, cullingMap, genre, disabled, tr, notify, onSelection }) => {
  const [profile, setProfile] = useState(loadProfile);
  const [busy, setBusy] = useState<string | null>(null);
  const originalsRef = useRef<HTMLInputElement>(null), publishedRef = useRef<HTMLInputElement>(null);
  const originals = useRef<File[]>([]);
  const learned = profile.genres[genre];
  const measured = files.filter(f => criteriaOf(cullingMap.get(f.id)));
  const candidates = measured.filter(f => getEffectiveDecision(cullingMap.get(f.id)) !== 'reject');
  const defaultCount = Math.max(1, Math.round(candidates.length * (profile.keepRate[genre] ?? 0.15)));
  const [count, setCount] = useState<number | null>(null);
  const kept = files.filter(f=>cullingMap.get(f.id)?.manualDecision==='keep');
  const matched = kept.filter(f=>cullingMap.get(f.id)?.eyePick).length;
  const decided = useMemo(() => files.filter(f => {
    const d = cullingMap.get(f.id)?.manualDecision; return d === 'keep' || d === 'reject';
  }).length, [files, cullingMap]);

  const autoSelect = () => {
    const rows = candidates.map(f => criteriaOf(cullingMap.get(f.id))!);
    const scores = rank(rows, learned), z = standardize(rows);
    const groups = moments(candidates, cullingMap, new Map(candidates.map((f,i) => [f.id, scores[i]])));
    const chosen = shortlist(groups, count ?? defaultCount);
    const indexes = new Map(candidates.map((f,i) => [f.id, i]));
    onSelection(new Map(chosen.map(f => indexes.get(f.id)!).map(i => [candidates[i].id, {
      score: scores[i], why: learned ? explain(z[i], learned).filter(c => c.contribution > 0 && z[i][CRITERIA.indexOf(c.criterion)] > 0).map(c => c.criterion) : [],
    }])));
    notify(`${tr('cull_eye_selected')}: ${chosen.length}`, 'info');
  };

  const learnHere = () => {
    const ids = new Map(moments(measured, cullingMap).flatMap(g => g.frames.map(f => [f.id, g.frames[0].id] as const)));
    const shoot = { moments: measured.map(f => ids.get(f.id)), rows: measured.map(f => criteriaOf(cullingMap.get(f.id))!), picked: measured.map(f => {
      const d = cullingMap.get(f.id)?.manualDecision; return d === 'keep' ? true : d === 'reject' ? false : null;
    }) };
    const next = learnShoot(genre, shoot);
    if (next) { setProfile(next); notify(tr('cull_eye_learned'), 'info'); } else notify(tr('cull_eye_nothing_new'), 'info');
  };

  /** A finished shoot: every original against the photos the photographer published from it. */
  const learnArchive = async (published: File[]) => {
    const sources = originals.current.filter(f => isRawFile(f) || f.type.startsWith('image/'));
    const output = published.filter(f => f.type.startsWith('image/') || isRawFile(f));
    const pairs = pairArchive(sources.map(f => f.name), output.map(f => f.name));
    if (!pairs.selected.size || pairs.ambiguous || pairs.unresolved) {
      originals.current = [];
      notify(tr('cull_eye_archive_empty') + ' (' + pairs.selected.size + '/' + output.length + ')', 'error'); return;
    }
    const session = new CullingSession(), rows: Record<Criterion, number>[] = [], picked: boolean[] = [];
    try {
      for (const [i, file] of sources.entries()) {
        setBusy(`${tr('cull_eye_archive_progress')} ${i + 1} / ${sources.length}`);
        try {
          const image = isRawFile(file) ? await processRawFile(file) : file;
          rows.push(await session.criteria(image)); picked.push(pairs.selected.has(i));
        } catch { /* unreadable file: skip it, the rest still teaches */ }
      }
      const next = learnShoot(genre, { rows, picked });
      if (next) { setProfile(next); notify(`${tr('cull_eye_learned')} (${picked.filter(Boolean).length} / ${rows.length})`, 'info'); }
      else notify(tr('cull_eye_nothing_new'), 'info');
    } finally { session.close(); setBusy(null); originals.current = []; }
  };

  const directory = { webkitdirectory: '', directory: '' } as Record<string, string>;
  return <details className="rounded-2xl border border-border-subtle bg-elevated/40 p-3.5 space-y-3" data-testid="culling-eye">
    <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-widest text-ink-300 select-none">{tr('cull_eye_title')}</summary>
    <p className="text-[11px] text-gray-400 leading-relaxed pt-2">
      {learned ? `${tr('cull_eye_status')} ${learned.shoots} ${tr('cull_eye_shoots')} (${tr('cull_genre_' + genre)})` : tr('cull_eye_empty')}
    </p>
    {!!kept.length && files.some(f=>cullingMap.get(f.id)?.eyePick) && <p className="text-xs">{tr('cull_eye_match')} {matched} / {kept.length}</p>}
    {learned && <ul className="text-[11px] text-gray-300 space-y-0.5">
      {CRITERIA.map((c, k) => ({ c, w: learned.weights[k] })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 4)
        .map(({ c, w }) => <li key={c}>{w > 0 ? '+' : '−'} {tr('cull_crit_' + c)}</li>)}
    </ul>}
    <div className="flex items-center gap-2">
      <input type="number" min={1} max={Math.max(1, candidates.length)} value={count ?? defaultCount} aria-label={tr('cull_eye_count')}
        onChange={e => setCount(Math.max(1, Number(e.target.value) || 1))}
        className="w-16 bg-elevated border border-border-subtle rounded-lg px-2 py-1.5 text-xs text-white" />
      <button disabled={disabled || !!busy || !candidates.length} onClick={autoSelect}
        className="flex-1 py-2 rounded-xl bg-fm-blue text-white text-xs font-bold disabled:opacity-40">{tr('cull_eye_select')}</button>
    </div>
    <button disabled={disabled || !!busy || !decided} onClick={learnHere}
      className="w-full py-2 rounded-xl bg-elevated border border-border-subtle text-xs font-bold disabled:opacity-40">
      {tr('cull_eye_learn_here')} ({decided})</button>
    <button disabled={disabled || !!busy} onClick={() => originalsRef.current?.click()}
      className="w-full py-2 rounded-xl bg-elevated border border-border-subtle text-xs font-bold disabled:opacity-40">{tr('cull_eye_learn_archive')}</button>
    <input ref={originalsRef} type="file" multiple hidden {...directory} onChange={e => {
      originals.current = [...(e.target.files ?? [])]; e.target.value = '';
      if (originals.current.length) { notify(tr('cull_eye_pick_published'), 'info'); publishedRef.current?.click(); }
    }} />
    <input ref={publishedRef} type="file" multiple hidden {...directory} onChange={e => {
      const published = [...(e.target.files ?? [])]; e.target.value = ''; void learnArchive(published);
    }} />
    {busy && <p role="status" className="text-[11px] text-fm-blue">{busy}</p>}
    <p className="text-[11px] text-gray-500 leading-relaxed">{tr('cull_eye_hint')}</p>
    {learned && <button disabled={disabled || !!busy} onClick={() => setProfile(forgetProfile(genre))}
      className="text-[11px] text-gray-500 underline hover:text-white">{tr('cull_eye_forget')}</button>}
  </details>;
};

export default CullingEyePanel;
