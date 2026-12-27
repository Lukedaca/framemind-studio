import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CullingGenre, CullingResult, UploadedFile } from '../types';
import { CRITERIA, type Criterion } from '../utils/cullingCriteria';
import { explain, rank, standardize } from '../utils/cullingProfile';
import { archiveShoots, pairArchive } from '../utils/archive';
import { shootEvidence } from '../utils/cullingSafeguard';
import { moments, shortlist, type MotionPreference } from '../utils/moments';
import { useTranslation } from '../contexts/LanguageContext';
import { addEvidence, archivePrint, forgetProfile, learnShoot, loadProfile, type StoredProfile } from '../services/cullingProfileStore';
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
  profile: StoredProfile;
  onProfile: (profile: StoredProfile) => void;
  /** Learning ended or the profile was forgotten: judge the open set again. */
  onProfileReady: (profile: StoredProfile) => void;
  onSelection: (picks: Map<string, { score: number; why: string[] }>) => void;
}

const criteriaOf = (result?: CullingResult) => result?.metrics.criteria?.version === 1 ? result.metrics.criteria.values as Record<Criterion, number> : undefined;

/** Automatic selection: what the profile has learned from the photographer's decisions, selecting, and learning. */
const CullingEyePanel: React.FC<Props> = ({ files, cullingMap, genre, disabled, tr, notify, profile, onProfile: setProfile, onProfileReady, onSelection }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const originalsRef = useRef<HTMLInputElement>(null), publishedRef = useRef<HTMLInputElement>(null), archiveRef = useRef<HTMLInputElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);
  const originals = useRef<File[]>([]);
  const learned = profile.genres[genre];
  const measured = files.filter(f => criteriaOf(cullingMap.get(f.id)));
  const candidates = measured.filter(f => getEffectiveDecision(cullingMap.get(f.id)) !== 'reject');
  const defaultCount = Math.max(1, Math.round(candidates.length * (profile.keepRate[genre] ?? 0.15)));
  const [count, setCount] = useState<number | null>(null);
  const cs = useTranslation().language === 'cs';
  const [byGenre, setByGenre] = useState<Partial<Record<CullingGenre, MotionPreference>>>({});
  const preference = byGenre[genre] ?? 'genre';
  const kept = files.filter(f=>cullingMap.get(f.id)?.manualDecision==='keep');
  const matched = kept.filter(f=>cullingMap.get(f.id)?.eyePick).length;
  const decided = useMemo(() => files.filter(f => {
    const d = cullingMap.get(f.id)?.manualDecision; return d === 'keep' || d === 'reject';
  }).length, [files, cullingMap]);

  const autoSelect = () => {
    const rows = candidates.map(f => criteriaOf(cullingMap.get(f.id))!);
    const scores = rank(rows, learned), z = standardize(rows);
    const groups = moments(candidates, cullingMap, new Map(candidates.map((f,i) => [f.id, scores[i]])), preference);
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

  /** Finished shoots: every original against the photos the photographer delivered from it. */
  const learnShoots = async (shoots: { originals: File[]; delivered: File[] }[]) => {
    const paired = shoots.map(s => ({ ...s, pairs: pairArchive(s.originals.map(f => f.name), s.delivered.map(f => f.name)) }));
    // One shoot the photographer pointed at must match completely; inside a whole
    // archive a stray export is normal, but ambiguous originals never teach.
    const usable = paired.filter(s => s.pairs.selected.size && !s.pairs.ambiguous && (shoots.length > 1 || !s.pairs.unresolved));
    if (!usable.length) {
      notify(`${tr('cull_eye_archive_empty')} (${paired[0]?.pairs.selected.size ?? 0}/${paired[0]?.delivered.length ?? 0})`, 'error'); return;
    }
    const fresh = usable.filter(s => !profile.measured.includes(archivePrint(genre, s.originals, s.pairs.selected.size)));
    if (!fresh.length) { notify(tr('cull_eye_nothing_new'), 'info'); return; }
    const sessions = [new CullingSession(), new CullingSession()];
    let stopped = false, done = 0, learnedShoots = 0;
    stopRef.current = () => { stopped = true; sessions.forEach(s => s.close()); };
    const total = fresh.reduce((sum, s) => sum + s.originals.length, 0);
    setBusy(`${tr('cull_eye_archive_progress')} 0 / ${total}`);
    try {
      for (const shoot of fresh) {
        const measured: ({ row: Record<Criterion, number>; metrics: CullingResult['metrics']; delivered: boolean } | undefined)[] = [];
        let next = 0;
        await Promise.all(sessions.map(async session => {
          while (!stopped && next < shoot.originals.length) {
            const i = next++, original = shoot.originals[i];
            try {
              const file = isRawFile(original) ? await processRawFile(original) : original;
              const { metrics } = await session.analyze({ id: String(i), file, originalFile: original, baseFile: file,
                cullingSource: isRawFile(original) ? 'embedded-jpeg-preview' : 'image' } as UploadedFile);
              measured[i] = { row: await session.criteria(file), metrics, delivered: shoot.pairs.selected.has(i) };
            } catch { /* unreadable file: skip it, the rest still teaches */ }
            if (!stopped) setBusy(`${tr('cull_eye_archive_progress')} ${++done} / ${total}`);
          }
        }));
        // A shoot counts only when it was measured to the end; the next run starts with it.
        if (stopped) break;
        const photos = measured.filter(m => !!m);
        learnShoot(genre, { rows: photos.map(m => m.row), picked: photos.map(m => m.delivered) });
        setProfile(addEvidence(genre, archivePrint(genre, shoot.originals, shoot.pairs.selected.size), shootEvidence(photos)));
        learnedShoots++;
      }
      if (learnedShoots || !stopped) notify(`${tr('cull_eye_learned')}: ${learnedShoots}`, 'info');
    } catch { notify(tr('cull_worker_failed'), 'error');
    } finally { sessions.forEach(s => s.close()); stopRef.current = null; setBusy(null); if (learnedShoots) onProfileReady(loadProfile()); }
  };

  const images = (list: FileList | null) => [...(list ?? [])].filter(f => isRawFile(f) || f.type.startsWith('image/'));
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
    <label className="block text-xs">{cs ? 'Pohyb při doporučení záběrů' : 'Motion in suggested picks'}
      <select className="block mt-1 p-2 w-full bg-elevated rounded" value={preference} disabled={disabled || !!busy}
        onChange={e => setByGenre({ ...byGenre, [genre]: e.target.value as MotionPreference })}>
        <option value="genre">{cs ? 'Podle žánru a záměru' : 'Follow genre and intent'}</option>
        <option value="off">{cs ? 'Bez vlivu pohybu' : 'Ignore motion'}</option>
        <option value="action">{cs ? 'Upřednostnit akci' : 'Favour action'}</option>
        <option value="still">{cs ? 'Upřednostnit klid' : 'Favour stillness'}</option>
      </select>
    </label>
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
      originals.current = images(e.target.files); e.target.value = '';
      if (originals.current.length) { notify(tr('cull_eye_pick_published'), 'info'); publishedRef.current?.click(); }
    }} />
    <input ref={publishedRef} type="file" multiple hidden {...directory} onChange={e => {
      const delivered = images(e.target.files); e.target.value = '';
      const shoot = { originals: originals.current, delivered }; originals.current = [];
      if (delivered.length) void learnShoots([shoot]);
    }} />
    <button disabled={disabled || !!busy} onClick={() => archiveRef.current?.click()} title={tr('cull_guard_layout')}
      className="w-full py-2 rounded-xl bg-elevated border border-border-subtle text-xs font-bold disabled:opacity-40">{tr('cull_guard_archive')}</button>
    <input ref={archiveRef} data-testid="culling-archive" type="file" multiple hidden {...directory} onChange={e => {
      const all = [...(e.target.files ?? [])]; e.target.value = '';
      if (!all.length) return;
      const shoots = archiveShoots(all, isRawFile);
      if (shoots.length) void learnShoots(shoots); else notify(tr('cull_guard_layout'), 'error');
    }} />
    {busy && <div className="flex items-center justify-between gap-2">
      <p role="status" className="text-[11px] text-fm-blue">{busy}</p>
      <button onClick={() => stopRef.current?.()} className="text-[11px] text-gray-400 underline hover:text-white">{tr('cull_stop')}</button>
    </div>}
    <p className="text-[11px] text-gray-500 leading-relaxed">{tr('cull_eye_hint')}</p>
    {(learned || profile.evidence[genre]) && <button disabled={disabled || !!busy} onClick={() => onProfileReady(forgetProfile(genre))}
      className="text-[11px] text-gray-500 underline hover:text-white">{tr('cull_eye_forget')}</button>}
  </details>;
};

export default CullingEyePanel;
