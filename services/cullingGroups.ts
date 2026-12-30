import type { UploadedFile, CullingResult, CullingGenre, CullingOutputTarget, CullingStrictnessMode, CullingStrictnessLevel } from '../types';
import { CULLING_ENGINE_VERSION, getEffectiveDecision, recommendCullingStrictness, rescoreCullingResult, subjectBlur } from '../utils/cullingEngine';
import { rank, type GenreProfile } from '../utils/cullingProfile';
import { REPEAT_LIMIT, repeats, standardScores } from '../utils/cullingThin';
import { moments } from '../utils/moments';
import type { CullingSession } from './cullingSession';

// The archive audit and interactive culling must use the same series and duplicate checks.
export async function applySimilarity(
  files: UploadedFile[],
  workMap: Map<string, CullingResult>,
  session: CullingSession,
  selectedGenre: CullingGenre,
  selectedTarget: CullingOutputTarget,
  selectedStrictnessMode: CullingStrictnessMode,
  cancelled: () => boolean = () => false,
  /** Learned from the photographer's own shoots; overrides the strictness level's blur limit. */
  blurLimit?: number,
  /** Learned weights only help to choose which frame of a repeated moment stays. */
  profile?: GenreProfile,
) {
  const assignments = await session.group(files.flatMap(file => {
    const r = workMap.get(file.id);
    return r?.engineVersion === CULLING_ENGINE_VERSION && r.analysisStatus === 'done' ? [{
      id: file.id, filename: file.file.name, signature: r.metrics.signature, aspectRatio: r.aspectRatio,
      finalScore: r.finalScore, sharpness: r.metrics.technical?.laplacianVariance ?? 0,
      detailConfidence: r.metrics.technical?.detailConfidence ?? 0, exif: r.exif,
      native: r.metrics.native, optics: r.metrics.optics, target: selectedTarget,
      focusRegions: r.metrics.focusRegions, intent: r.intent,
    }] : [];
  }));
  const byId = new Map(files.map(file => [file.id, file]));
  const representatives = new Map([...assignments].filter(([, a]) => a.isBestInGroup && a.duplicateGroupId).map(([id, a]) => [a.duplicateGroupId!, id]));
  const groupedPreview: CullingResult[] = [];
  for (const [id, result] of workMap) {
    if (result.engineVersion !== CULLING_ENGINE_VERSION || result.analysisStatus !== 'done') continue;
    const assignment = assignments.get(id);
    groupedPreview.push({ ...result, ...assignment });
  }
  const effectiveStrictness: CullingStrictnessLevel = selectedStrictnessMode === 'auto'
    ? recommendCullingStrictness(groupedPreview, selectedTarget).level
    : selectedStrictnessMode;
  for (const [id, result] of workMap) {
    if (result.engineVersion !== CULLING_ENGINE_VERSION || result.analysisStatus !== 'done') continue;
    const { duplicateGroupId, isBestInGroup, groupRank, groupKind, similarityToBest, relativeSharpness, scoreGap,
      referenceDetailConfidence, relativeNativeSharpness, referenceNativeSharpness, duplicateVerified,
      focusComparisonVerified, relativeFocusSharpness, referenceFocusSharpness,
      opticalSeriesBlur, referenceOpticalBlur, opticalSeriesRatio, seriesExtra, repeatOf, ...base } = result;
    const assignment = assignments.get(id);
    let verified = false;
    if (assignment?.groupKind === 'near-duplicate' && assignment.isBestInGroup === false && (assignment.similarityToBest ?? 0) >= 0.965) {
      const candidate = byId.get(id), reference = byId.get(representatives.get(assignment.duplicateGroupId!) ?? '');
      if (candidate && reference) {
        try { verified = await session.verifyDuplicate(candidate, reference); }
        catch (error) { if ((error as Error).name === 'AbortError' || cancelled()) throw error; }
      }
    }
    workMap.set(id, rescoreCullingResult({ ...base, ...assignment, duplicateVerified: verified }, selectedGenre, selectedTarget, effectiveStrictness, blurLimit));
  }
  markRepeats(files, workMap, selectedGenre, selectedStrictnessMode, profile);
}

/** Marks frames that only repeat a moment. With `only`, all other frames stay as they are. */
function markRepeats(files: UploadedFile[], map: Map<string, CullingResult>, genre: CullingGenre, mode: CullingStrictnessMode, profile?: GenreProfile, only?: Set<string>) {
  // Defects and frames rejected by hand are already out and cannot stand in for a moment.
  const staying = files.flatMap(({ id, file }) => {
    const result = map.get(id);
    return result?.engineVersion === CULLING_ENGINE_VERSION && result.analysisStatus === 'done' &&
      result.intent !== 'creative' && result.intent !== 'stack' && getEffectiveDecision(result) !== 'reject'
      ? [{ id, name: file.name, result }] : [];
  });
  const scores = standardScores(staying.map(({ result }) => result.finalScore));
  const rows = staying.map(({ result }) => result.metrics.criteria?.values);
  // An older photo without criteria must not disable the profile for the whole shoot.
  const personal = profile ? standardScores(rank(rows, profile).map((score, i) => rows[i] ? score : NaN)) : scores.map(() => 0);
  // Use the sequence before thinning. A frame outside the shortlist can
  // still show how the action developed. A learned profile takes precedence.
  const action = new Map<string, number>();
  if (genre === 'sport' && !profile && (mode === 'auto' || mode === 'balanced')) {
    const sequence = files.filter(({ id }) => {
      const r = map.get(id);
      return r?.engineVersion === CULLING_ENGINE_VERSION && r.analysisStatus === 'done' &&
        (r.intent ?? 'standard') === 'standard' && r.manualDecision !== 'reject';
    });
    for (const group of moments(sequence, map)) {
      for (const frame of group.ranked) action.set(frame.file.id, frame.action);
    }
  }
  const removed = repeats(staying.map(({ id, name, result }, i) => ({
    time: result.exif?.captureTimeMs, name, luma: result.metrics.signature?.luma,
    quality: scores[i] + personal[i],
    needsReview: result.decision === 'review',
    separation: rows[i]?.subjectArea ? rows[i]?.clarity : undefined,
    sport: action.has(id) && Number.isFinite(rows[i]?.subjectSharpness)
      ? { detail: rows[i]!.subjectSharpness, action: action.get(id)! } : undefined,
    histogram: result.metrics.signature?.histogram, intent: result.intent,
    blur: result.intent === 'motion' ? undefined : subjectBlur(result.metrics, result.target ?? 'full'),
    locked: !!result.manualDecision || (only && !only.has(id)),
  })), REPEAT_LIMIT[mode === 'auto' ? 'balanced' : mode]);
  for (const [i, stays] of removed) {
    const { id, result } = staying[i];
    map.set(id, rescoreCullingResult({ ...result, seriesExtra: true, repeatOf: staying[stays].id }, genre, result.target, result.strictness, result.blurLimit));
  }
}

/** The repeat stays and the frame that stood for it goes; the other repeats of that moment are judged again. */
export function swapRepeat(files: UploadedFile[], map: Map<string, CullingResult>, id: string, genre: CullingGenre, mode: CullingStrictnessMode, profile?: GenreProfile): Map<string, CullingResult> {
  const result = map.get(id), staysId = result?.repeatOf, stays = staysId ? map.get(staysId) : undefined;
  if (!result || !staysId || !stays) return map;
  const next = new Map(map);
  next.set(id, { ...result, manualDecision: 'keep' });
  next.set(staysId, { ...stays, manualDecision: 'reject' });
  const released = releaseRepeats(files, next, genre, mode, profile);
  // The pair stays together, so the same key swaps it back.
  const gone = released.get(staysId)!;
  released.set(staysId, rescoreCullingResult({ ...gone, seriesExtra: true, repeatOf: id }, genre, gone.target, gone.strictness, gone.blurLimit));
  return released;
}

/** A frame rejected by hand cannot stand for its moment: the frames it replaced are judged again, nothing else changes. */
export function releaseRepeats(files: UploadedFile[], map: Map<string, CullingResult>, genre: CullingGenre, mode: CullingStrictnessMode, profile?: GenreProfile): Map<string, CullingResult> {
  const next = new Map(map), released = new Set<string>();
  for (const [id, result] of map) {
    if (!result.repeatOf || (map.has(result.repeatOf) && getEffectiveDecision(map.get(result.repeatOf)) !== 'reject')) continue;
    released.add(id);
    next.set(id, rescoreCullingResult({ ...result, seriesExtra: undefined, repeatOf: undefined }, genre, result.target, result.strictness, result.blurLimit));
  }
  if (released.size) markRepeats(files, next, genre, mode, profile, released);
  return next;
}
