import type { CullingResult, CullingGenre, CullingIntent, CullingOutputTarget, CullingStrictnessLevel } from '../types';
import type { PhotoAnalysis, SimilarityInput, SimilarityAssignment } from './cullingEngine';
import type { CullingInspection, InspectionPoint } from './cullingInspection';

/**
 * Raise with every change of what is measured from the pixels. Photos saved with another
 * version are measured again; judgements over the same measurement do not need it.
 */
export const MEASUREMENT_VERSION = 1;

export type CullingRequest =
  | { id: number; kind: 'analyze'; file: File; metadataFile: File; source: NonNullable<CullingResult['source']>; focusRegion?: CullingResult['focusRegion']; focusRegions?: CullingResult['focusRegions']; automatic?: boolean }
  | { id: number; kind: 'verify-duplicate'; file: File; reference: File; bytesOnly?: boolean }
  | { id: number; kind: 'inspect'; file: File; point: InspectionPoint }
  | { id: number; kind: 'group'; items: SimilarityInput[] }
  | { id: number; kind: 'criteria'; file: Blob }
  | { id: number; kind: 'score'; analysis: PhotoAnalysis; genre: CullingGenre | null; intent?: CullingIntent; target?: CullingOutputTarget; strictness?: CullingStrictnessLevel };
export interface CullingResponse { id: number; value?: PhotoAnalysis | CullingInspection | [string, SimilarityAssignment][] | CullingResult | Record<string, number> | boolean; error?: string }
