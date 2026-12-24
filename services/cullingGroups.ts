import type { UploadedFile, CullingResult, CullingGenre, CullingOutputTarget, CullingStrictnessMode, CullingStrictnessLevel } from '../types';
import { CULLING_ENGINE_VERSION, getEffectiveDecision, recommendCullingStrictness, rescoreCullingResult } from '../utils/cullingEngine';
import { rank, type GenreProfile } from '../utils/cullingProfile';
import { MIN_THIN_PHOTOS, standardScores, thin } from '../utils/cullingThin';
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
  /** Share of the shoot to keep; 1 rejects only defects and copies. The profile adds the photographer's own weights. */
  keepShare = 1,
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
  const measured = files.flatMap(file => {
    const result = workMap.get(file.id);
    return result?.engineVersion === CULLING_ENGINE_VERSION && result.analysisStatus === 'done' ? [{ id: file.id, result }] : [];
  });
  if (!(keepShare < 1) || measured.length < MIN_THIN_PHOTOS) return;
  // Defects and frames rejected by hand are already out and cannot stand in for a moment.
  const staying = measured.filter(({ result }) => getEffectiveDecision(result) !== 'reject');
  const scores = standardScores(staying.map(({ result }) => result.finalScore));
  const rows = staying.map(({ result }) => result.metrics.criteria?.values);
  const personal = rows.every(row => !!row) ? standardScores(rank(rows as Parameters<typeof rank>[0], profile)) : scores.map(() => 0);
  const removed = thin(staying.map(({ result }, i) => ({
    time: result.exif?.captureTimeMs, quality: scores[i] + personal[i], luma: result.metrics.signature?.luma,
    locked: !!result.manualDecision || result.intent === 'stack',
  })), Math.round(measured.length * keepShare));
  for (const i of removed) {
    const { id, result } = staying[i];
    workMap.set(id, rescoreCullingResult({ ...result, seriesExtra: true }, selectedGenre, selectedTarget, effectiveStrictness, blurLimit));
  }
}
