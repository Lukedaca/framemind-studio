import { describe, expect, it } from 'vitest';
import type { CullingResult } from '../types';
import { CULLING_ENGINE_VERSION } from '../utils/cullingEngine';
import { auditQueue } from '../utils/cullingAudit';

const result = (patch: Partial<CullingResult>) => ({
  decision: 'review', engineVersion: CULLING_ENGINE_VERSION, analysisStatus: 'done', ...patch,
} as CullingResult);
const photo = (id: string, patch: Partial<CullingResult>) => ({ id, culling: result(patch) });

describe('suggestion check', () => {
  it('keeps stable priorities and never reorders the source set', () => {
    const files = [
      photo('copy', {decision:'reject', rejectionKind:'redundant'}),
      photo('soft', {decision:'reject', rejectionKind:'technical'}),
      photo('review 1', {}), photo('error', {analysisStatus:'error'}),
      photo('review 2', {}), photo('old', {engineVersion:'old', decision:'keep'}),
    ];
    expect(auditQueue(files).map(f => f.id)).toEqual(['error','old','review 1','review 2','soft','copy']);
    expect(files[0].id).toBe('copy');
  });

  it('leaves keeps, missing results and all manual decisions alone', () => {
    expect(auditQueue([{id:'new'}, photo('ok',{decision:'keep'}), photo('later',{manualDecision:'review'}),
      photo('no',{manualDecision:'reject'}), photo('yes',{manualDecision:'keep',analysisStatus:'error'})])).toEqual([]);
  });

  it('uses the live result after a decision and restores the item on undo', () => {
    const files = [photo('a',{})];
    const map = new Map([['a',result({manualDecision:'keep'})]]);
    expect(auditQueue(files,map)).toEqual([]);
    map.set('a',files[0].culling);
    expect(auditQueue(files,map)).toEqual(files);
  });
});
