import type { CullingResult, UploadedFile } from '../types';
import { CULLING_ENGINE_VERSION, getEffectiveDecision } from './cullingEngine';

// Do not change the photographer's order within a priority group.
export function auditQueue<T extends Pick<UploadedFile, 'id' | 'culling'>>(
  files: T[], results?: ReadonlyMap<string, CullingResult>,
): T[] {
  const failed: T[] = [], uncertain: T[] = [], rejects: T[] = [], duplicates: T[] = [];
  for (const file of files) {
    const result = results ? results.get(file.id) : file.culling;
    if (!result || result.manualDecision) continue;
    if (result.engineVersion !== CULLING_ENGINE_VERSION || result.analysisStatus === 'error') {
      failed.push(file);
    } else if (getEffectiveDecision(result) === 'review') {
      uncertain.push(file);
    } else if (result.decision === 'reject') {
      (result.rejectionKind === 'technical' ? rejects : duplicates).push(file);
    }
  }
  return [...failed, ...uncertain, ...rejects, ...duplicates];
}
