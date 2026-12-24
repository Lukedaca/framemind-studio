import type { UploadedFile, CullingResult, CullingGenre, CullingOutputTarget, CullingStrictnessMode, CullingStrictnessLevel } from '../types';
import { CULLING_ENGINE_VERSION, getEffectiveDecision, recommendCullingStrictness, rescoreCullingResult } from '../utils/cullingEngine';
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
  /** Suggest rejecting every frame of a series except the best one that is not rejected itself. */
  onePerSeries = false,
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
      opticalSeriesBlur, referenceOpticalBlur, opticalSeriesRatio, seriesExtra, ...base } = result;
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
  if (!onePerSeries) return;
  const series = new Map<string, [string, CullingResult][]>();
  for (const entry of workMap) {
    const id = entry[1].duplicateGroupId;
    // Frames already rejected for a defect must not stand in for the whole moment.
    if (id && getEffectiveDecision(entry[1]) !== 'reject') series.set(id, [...(series.get(id) ?? []), entry]);
  }
  for (const members of series.values()) {
    // A frame the photographer kept by hand represents the series before any measured one.
    const kept = members.filter(([, r]) => r.manualDecision === 'keep');
    const stays = kept.length ? kept : [members.reduce((best, m) => (m[1].groupRank ?? 0) < (best[1].groupRank ?? 0) ? m : best)];
    for (const [id, result] of members) if (!stays.some(([stay]) => stay === id))
      workMap.set(id, rescoreCullingResult({ ...result, seriesExtra: true }, selectedGenre, selectedTarget, effectiveStrictness, blurLimit));
  }
}
