import { describe, expect, it } from 'vitest';
import type { CullingFocusMeasurement, CullingMetrics } from '../types';
import { CULLING_SUBJECT_SOURCE } from '../utils/cullingAutomatic';
import { buildCullingResult, getEffectiveDecision } from '../utils/cullingEngine';
import { readMetrics, summarizeNativeSamples } from '../utils/cullingMetrics';
import { summarizeOptics } from '../utils/cullingOptics';

function measured(soft = false, flat = false) {
  const data = new Uint8ClampedArray(128 ** 2 * 4);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const value = flat ? 128 : soft ? 128 + 45 * Math.sin(x / 6) + 45 * Math.cos(y / 7) :
      (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 190 : 60;
    data.set([value, value, value, 255], (y * 128 + x) * 4);
  }
  return readMetrics(data, 128, 128);
}
const background = measured();
function withAutomatic(samples: CullingMetrics[]): CullingMetrics {
  return { ...background, automatic: { model: CULLING_SUBJECT_SOURCE, status: 'measured', coverage: .1,
    summary: summarizeNativeSamples(samples, 3200, 2400), samples: samples.map((m, i): CullingFocusMeasurement => ({
      region: { x: .1 + i * .05, y: .2, width: .04, height: 128 / 2400 }, technical: m.technical!,
      sharpnessScore: m.sharpnessScore, sourceWidth: 3200, sourceHeight: 2400,
    })) } };
}
function result(metrics: CullingMetrics, intent: 'standard' | 'motion' | 'creative' | 'stack' = 'standard') {
  return buildCullingResult({ metrics, source: 'image', aspectRatio: 4 / 3 }, 'other', intent);
}

describe('automatic rejection without marking subjects', () => {
  it('rejects consistently soft automatically measured objects despite a sharp background', () => {
    const metrics = withAutomatic(Array.from({ length: 3 }, () => measured(true)));
    expect(result(background).decision).toBe('keep');
    const r = result(metrics);
    expect(r.decision).toBe('reject'); expect(r.reasons).toContain('cull_reason_auto_blur');
    expect(r.rejectionKind).toBe('technical');
    expect(getEffectiveDecision({ ...r, manualDecision: 'keep' })).toBe('keep');
  });
  it('any measured sharp object detail vetoes automatic blur rejection', () => {
    const r = result(withAutomatic([measured(true), measured(true), measured()]));
    expect(r.decision).toBe('keep'); expect(r.reasons).toContain('cull_reason_auto_detail');
  });
  it('reviews contradictory sharp edges and consistently blurred object samples', () => {
    const metrics = withAutomatic(Array.from({ length: 3 }, () => measured(true)));
    metrics.optics = summarizeOptics([.7, .98, ...Array(22).fill(5)].map((blur, i) => ({
      x: 400 + (i % 8) * 128, y: 500 + Math.floor(i / 8) * 128, subject: 1, blur, edges: 200, level: 1 as const,
      noise: .5, bins: [blur, blur, blur, blur],
    })), 3200, 2400, 128, 96);
    const r = result(metrics);
    expect(r.decision).toBe('review');
    expect(r.risks).toContain('cull_risk_sharpness_conflict');
    expect(r.reasons).not.toContain('cull_reason_optics_sharp');
    expect(r.rejectionKind).toBeUndefined();
    expect(getEffectiveDecision({ ...r, manualDecision: 'keep' })).toBe('keep');
    for (const intent of ['motion', 'creative', 'stack'] as const)
      expect(result(metrics, intent).risks).not.toContain('cull_risk_sharpness_conflict');
    // A genuinely blurred source becoming sharp at web size is consistent.
    metrics.optics = { ...metrics.optics, subjectBlur: 1.5, frameBlur: 1.5 };
    const web = buildCullingResult({ metrics, source: 'image', aspectRatio: 4 / 3 }, 'other', 'standard', 'web');
    expect(web.risks).not.toContain('cull_risk_sharpness_conflict');
    expect(web.reasons).toContain('cull_reason_optics_sharp');
  });
  it('low texture, insufficient coverage and noisy evidence cannot establish blur rejection', () => {
    const noisy = measured(true); noisy.technical!.noiseEstimate = 20;
    for (const samples of [[measured(true)], Array.from({ length: 3 }, () => measured(false, true)),
      [noisy, noisy, noisy]]) expect(result(withAutomatic(samples)).decision).not.toBe('reject');
    const metrics = withAutomatic(Array.from({ length: 3 }, () => measured(true)));
    metrics.automatic!.coverage = .8;
    expect(result(metrics).decision).not.toBe('reject');
  });
  it('manual selections override automatic object estimates', () => {
    const metrics = withAutomatic(Array.from({ length: 3 }, () => measured(true)));
    const sharp = measured();
    metrics.focusRegions = [{ region: { x: .1, y: .1, width: .04, height: 128 / 2400 },
      technical: sharp.technical!, sharpnessScore: sharp.sharpnessScore, sourceWidth: 3200, sourceHeight: 2400 }];
    expect(result(metrics).decision).toBe('keep');
  });
  it('intentional motion and protected creative/stacking modes retain priority', () => {
    const metrics = withAutomatic(Array.from({ length: 3 }, () => measured(true)));
    for (const intent of ['motion', 'creative', 'stack'] as const) expect(result(metrics, intent).decision).not.toBe('reject');
  });
  it('missing or corrupt model evidence is visible as review, not a silent approval', () => {
    expect(result({ ...background, automatic: { model: CULLING_SUBJECT_SOURCE, status: 'unavailable', coverage: 0, samples: [] } }).risks)
      .toContain('cull_risk_auto_unavailable');
    const invalid = withAutomatic(Array.from({ length: 3 }, () => measured(true)));
    invalid.automatic!.summary!.maxSharpnessScore = NaN;
    expect(result(invalid).decision).toBe('review');
    expect(result(invalid).finalScore).toBe(0);
  });
});
