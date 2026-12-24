import { describe, expect, it } from 'vitest';
import type { CullingMetrics, CullingOutputTarget, CullingResult, CullingStrictnessLevel, UploadedFile } from '../types';
import { applySimilarity } from '../services/cullingGroups';
import type { CullingSession } from '../services/cullingSession';
import {
  buildCullingResult,
  computeSimilarityGroups,
  recommendCullingStrictness,
  rescoreCullingResult,
  type SimilarityInput,
} from '../utils/cullingEngine';
import { readMetrics, summarizeNativeSamples } from '../utils/cullingMetrics';
import { summarizeOptics, type MeasuredTile } from '../utils/cullingOptics';

const WIDTH = 128;
const HEIGHT = 96;

function pixels(pixel: (x: number, y: number) => number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const v = pixel(x, y);
      data.set([v, v, v, 255], (y * WIDTH + x) * 4);
    }
  }
  return data;
}

const baseScene = (offset = 0) =>
  readMetrics(
    pixels(
      (x, y) =>
        85 +
        offset +
        Math.sin(x / 9) * 24 +
        Math.cos(y / 8) * 30 +
        ((Math.floor(x / 16) + Math.floor(y / 16)) % 2) * 32
    ),
    WIDTH,
    HEIGHT
  );

function makeOptics(
  subjectBlur: number,
  backgroundBlur: number,
  options: {
    noise?: number;
    subjectBins?: [number, number, number, number];
    straySharpTile?: boolean;
    subjectTileCount?: number;
  } = {}
) {
  const { noise = 1.2, subjectBins, straySharpTile = false, subjectTileCount = 6 } = options;
  const tiles: MeasuredTile[] = [
    ...Array.from({ length: 30 }, (_, i) => {
      const blur = straySharpTile && i === 0 ? 0.5 : backgroundBlur;
      return {
        x: 64 + (i % 10) * 512,
        y: 64 + Math.floor(i / 10) * 1200,
        blur,
        subject: 0,
        edges: 200,
        level: 1 as const,
        noise,
        bins: [blur, blur, blur, blur],
      };
    }),
    ...Array.from({ length: subjectTileCount }, (_, i) => ({
      x: 2400 + i * 128,
      y: 1800,
      blur: subjectBlur,
      subject: 1,
      edges: 200,
      level: 1 as const,
      noise,
      bins: subjectBins ?? [subjectBlur, subjectBlur, subjectBlur, subjectBlur],
    })),
  ];
  return summarizeOptics(tiles, 5616, 3744, 128, 96);
}

function evaluate(
  metrics: CullingMetrics,
  strictness: CullingStrictnessLevel = 'balanced',
  target: CullingOutputTarget = 'full',
  intent: 'standard' | 'motion' | 'creative' | 'stack' = 'standard'
) {
  return buildCullingResult({ metrics, aspectRatio: 1.5, source: 'image' }, 'sport', intent, target, strictness);
}

describe('local culling strictness and real-world blur rejection', () => {
  it('catches directional motion blur even when one orientation looks sharp, while honoring intentional motion', () => {
    const metrics: CullingMetrics = {
      ...baseScene(),
      optics: makeOptics(0.8, 1.4, { subjectBins: [0.7, 1.5, 2.8, 1.6] }),
    };

    const conservative = evaluate(metrics, 'conservative');
    expect(conservative.decision).toBe('review');
    expect(conservative.risks).toContain('cull_risk_optics_motion');
    expect(conservative.reasons).not.toContain('cull_reason_optics_sharp');

    const balanced = evaluate(metrics, 'balanced');
    expect(balanced.decision).toBe('reject');
    expect(balanced.reasons).toContain('cull_reason_optics_motion_blur');
    expect(balanced.reasons).not.toContain('cull_reason_optics_sharp');

    const intentionalMotion = evaluate(metrics, 'strict', 'full', 'motion');
    expect(intentionalMotion.decision).not.toBe('reject');
    expect(intentionalMotion.reasons).not.toContain('cull_reason_optics_motion_blur');
  });

  it('rejects a frame blurred everywhere, but never one with a sharp place in it', () => {
    const blurryHighContrast = {
      ...baseScene(),
      sharpnessScore: 0.64,
      technical: { ...baseScene().technical!, laplacianVariance: 18 },
      optics: makeOptics(2.3, 2.5, { straySharpTile: true }),
    };

    // A sharp player in front of a soft background measures like this.
    for (const level of ['conservative', 'balanced', 'strict'] as const)
      expect(evaluate(blurryHighContrast, level).reasons).not.toContain('cull_reason_optics_blur');
    const balanced = evaluate({ ...blurryHighContrast, optics: makeOptics(2.3, 2.5) }, 'balanced');
    expect(balanced.decision).toBe('reject');
    expect(balanced.reasons).toContain('cull_reason_optics_blur');
  });

  it('does not mistake an unevenly defocused background for motion', () => {
    const tiles = Array.from({ length: 30 }, (_, i): MeasuredTile => ({ x: 64 + (i % 10) * 512, y: 64 + Math.floor(i / 10) * 1200,
      blur: i ? 1.9 : 0.6, subject: 0, edges: 200, level: 1, noise: 1, bins: [0.9, 1.6, 3.4, 1.8] }));
    const result = evaluate({ ...baseScene(), optics: summarizeOptics(tiles, 5616, 3744, 128, 96) }, 'strict');
    expect(result.decision).not.toBe('reject');
    expect(result.risks).not.toContain('cull_risk_optics_motion');
  });

  it('lets the limit learned from the archive override the strictness level', () => {
    const soft = evaluate({ ...baseScene(), optics: makeOptics(1.25, 1.25) }, 'balanced');
    expect(soft.reasons).toContain('cull_reason_optics_blur');
    const spared = rescoreCullingResult(soft, 'sport', 'full', 'balanced', 1.4);
    expect(spared.reasons).not.toContain('cull_reason_optics_blur');
    expect(rescoreCullingResult(spared, 'sport', 'full', 'balanced').reasons).toContain('cull_reason_optics_blur');
  });

  it('separates conservative, balanced and strict thresholds on subject back-focus', () => {
    const mildBackFocus: CullingMetrics = { ...baseScene(), optics: makeOptics(1.65, 0.45) };
    expect(evaluate(mildBackFocus, 'conservative').decision).toBe('review');
    expect(evaluate(mildBackFocus, 'balanced').decision).toBe('review');
    expect(evaluate(mildBackFocus, 'strict').decision).toBe('reject');
    expect(evaluate(mildBackFocus, 'strict').reasons).toContain('cull_reason_optics_subject_blur');

    const heavyBackFocus: CullingMetrics = { ...baseScene(), optics: makeOptics(2.5, 0.45) };
    expect(evaluate(heavyBackFocus, 'conservative').decision).toBe('review');
    expect(evaluate(heavyBackFocus, 'balanced').decision).toBe('reject');
    expect(evaluate(heavyBackFocus, 'strict').decision).toBe('reject');
  });

  it('allows moderate higher-ISO noise (e.g. 5.5) to still reject soft native blur, while protecting extreme noise (20)', () => {
    const softPatch = readMetrics(
      pixels((x, y) => 128 + 45 * Math.sin(x / 6) + 45 * Math.cos(y / 7)),
      WIDTH,
      HEIGHT
    );
    const baseNative = summarizeNativeSamples(Array.from({ length: 9 }, () => softPatch), 6000, 4000);
    const iso3200: CullingMetrics = { ...baseScene(), native: { ...baseNative, maxNoiseEstimate: 5.5 } };
    const extremeNoise: CullingMetrics = { ...baseScene(), native: { ...baseNative, maxNoiseEstimate: 20 } };

    expect(evaluate(iso3200, 'balanced').decision).toBe('reject');
    expect(evaluate(iso3200, 'balanced').reasons).toContain('cull_reason_native_blur');
    expect(evaluate(extremeNoise, 'strict').decision).not.toBe('reject');
  });

  it('ranks burst series by optical subject sharpness and rejects optically softer alternatives', () => {
    const sharpMetrics: CullingMetrics = { ...baseScene(), optics: makeOptics(0.65, 1.8) };
    const softMetrics: CullingMetrics = { ...baseScene(6), optics: makeOptics(1.75, 1.1) };

    const sharpResult = evaluate(sharpMetrics, 'balanced');
    const softResult = evaluate(softMetrics, 'balanced');
    const inputs: SimilarityInput[] = [
      {
        id: 'soft',
        filename: 'IMG_0001.jpg',
        signature: softMetrics.signature,
        aspectRatio: 1.5,
        finalScore: 88, // artificially higher global score to verify optical preference
        sharpness: softMetrics.technical!.laplacianVariance,
        detailConfidence: softMetrics.technical!.detailConfidence,
        optics: softMetrics.optics,
        target: 'full',
      },
      {
        id: 'sharp',
        filename: 'IMG_0002.jpg',
        signature: sharpMetrics.signature,
        aspectRatio: 1.5,
        finalScore: 84,
        sharpness: sharpMetrics.technical!.laplacianVariance,
        detailConfidence: sharpMetrics.technical!.detailConfidence,
        optics: sharpMetrics.optics,
        target: 'full',
      },
    ];
    const groups = computeSimilarityGroups(inputs);
    expect(groups.get('sharp')!.isBestInGroup).toBe(true);
    expect(groups.get('soft')!.isBestInGroup).toBe(false);

    const rescoredBalanced = rescoreCullingResult({ ...softResult, ...groups.get('soft') }, 'sport', 'full', 'balanced');
    expect(rescoredBalanced.decision).toBe('reject');
    expect(rescoredBalanced.reasons).toContain('cull_reason_optics_series_blur');

    const rescoredConservative = rescoreCullingResult({ ...softResult, ...groups.get('soft') }, 'sport', 'full', 'conservative');
    expect(rescoredConservative.decision).toBe('review');
  });

  it('rejects severely blown-out frames with unsharp optics while keeping sharp galleries at zero false rejects', () => {
    const sharpSet = Array.from({ length: 18 }, () => evaluate({ ...baseScene(), optics: makeOptics(0.55, 1.5) }, 'strict'));
    expect(sharpSet.every(r => r.decision === 'keep')).toBe(true);

    const base = baseScene();
    const ruinedBlowout: CullingMetrics = {
      ...base,
      highlightClipping: 0.9,
      technical: { ...base.technical!, p5: 225, darkShare: 0, redClip: 0.9, greenClip: 0.9, blueClip: 0.9 },
      optics: makeOptics(2.6, 2.8),
    };
    const balanced = evaluate(ruinedBlowout, 'balanced');
    expect(balanced.decision).toBe('reject');
    expect(balanced.reasons).toContain('cull_reason_severe_exposure');
    // A bird against a burnt-out sky is a photo, not a ruined exposure.
    const bird = evaluate({ ...ruinedBlowout, technical: { ...ruinedBlowout.technical!, darkShare: 0.002 } }, 'balanced');
    expect(bird.reasons).not.toContain('cull_reason_severe_exposure');
  });

  it('keeps a small lit object on a black frame (the Moon) and still rejects an empty black frame', () => {
    const base = baseScene();
    const black: CullingMetrics = {
      ...base, shadowClipping: 0.97, highlightClipping: 0,
      technical: { ...base.technical!, p5: 1, p95: 5, p99: 6, lightShare: 0 }, optics: makeOptics(2.6, 2.8),
    };
    expect(evaluate(black, 'balanced').reasons).toContain('cull_reason_severe_exposure');
    const moon = evaluate({ ...black, technical: { ...black.technical!, lightShare: 0.001 } }, 'balanced');
    expect(moon.reasons).not.toContain('cull_reason_severe_exposure');
  });
});

describe('automatic batch-adaptive strictness recommendation', () => {
  it('stays balanced for a sharp, low-noise shoot: strict is only the photographer\'s choice', () => {
    const batch = Array.from({ length: 18 }, (_, i) =>
      evaluate({ ...baseScene(), optics: makeOptics(i < 14 ? 0.5 : 1.7, 1.5, { noise: 1.4 }) }, 'balanced')
    );
    const recommendation = recommendCullingStrictness(batch, 'full');
    expect(recommendation.level).toBe('balanced');
    expect(recommendation.reason).toBe('cull_strict_auto_balanced');

    const rescored = batch.map(r => rescoreCullingResult(r, 'sport', 'full', recommendation.level));
    // All 14 sharp photos remain keep; the 4 soft ones are cleanly rejected.
    expect(rescored.slice(0, 14).every(r => r.decision === 'keep')).toBe(true);
    expect(rescored.slice(14).every(r => r.decision === 'reject')).toBe(true);
  });

  it('drops to conservative for noisy high-ISO sets, tiny unique sets, or soft-lens shoots', () => {
    const noisySet = Array.from({ length: 20 }, () =>
      evaluate({ ...baseScene(), optics: makeOptics(0.7, 1.2, { noise: 8.5 }) }, 'balanced')
    );
    expect(recommendCullingStrictness(noisySet, 'full').level).toBe('conservative');
    expect(recommendCullingStrictness(noisySet, 'full').reason).toBe('cull_strict_auto_conservative_noise');

    const tinySet = Array.from({ length: 4 }, () =>
      evaluate({ ...baseScene(), optics: makeOptics(0.5, 1.2, { noise: 1.0 }) }, 'balanced')
    );
    expect(recommendCullingStrictness(tinySet, 'full').level).toBe('conservative');
    expect(recommendCullingStrictness(tinySet, 'full').reason).toBe('cull_strict_auto_conservative_small');

    const softLensSet = Array.from({ length: 16 }, () =>
      evaluate({ ...baseScene(), optics: makeOptics(1.25, 1.4, { noise: 1.5 }) }, 'balanced')
    );
    expect(recommendCullingStrictness(softLensSet, 'full').level).toBe('conservative');
    expect(recommendCullingStrictness(softLensSet, 'full').reason).toBe('cull_strict_auto_conservative_soft');
  });

  it('chooses balanced for mixed-condition sets', () => {
    const mixedSet = Array.from({ length: 16 }, (_, i) =>
      evaluate({ ...baseScene(), optics: makeOptics(i < 7 ? 0.85 : 1.35, 1.5, { noise: 3.0 }) }, 'balanced')
    );
    expect(recommendCullingStrictness(mixedSet, 'full').level).toBe('balanced');
    expect(recommendCullingStrictness(mixedSet, 'full').reason).toBe('cull_strict_auto_balanced');
  });
});

describe('focus behind the subject', () => {
  const depth = (soft: number, sharp: number) => ({ version: 1 as const, edges: 400, softFront: soft, sharpFront: sharp, sharpEdges: 200, softEdges: soft });
  const judge = (blur: number, soft: number, sharp: number, level: CullingStrictnessLevel = 'balanced', target: CullingOutputTarget = 'full',
    intent: 'standard' | 'motion' = 'standard') => {
    const metrics = { ...baseScene(), optics: makeOptics(blur, blur, { subjectTileCount: 0 }), depth: depth(soft, sharp) } as CullingMetrics;
    return buildCullingResult({ metrics, aspectRatio: 1.5, source: 'image' }, 'sport', intent, target, level);
  };

  it('rejects soft outlines before a background that is not fully sharp either', () => {
    const result = judge(0.7, 85, 15);
    expect(result.decision).toBe('reject');
    expect(result.reasons).toContain('cull_reason_focus_behind');
    expect(result.reasons).not.toContain('cull_reason_optics_sharp');
    expect(result.rejectionKind).toBe('technical');
  });

  it('keeps frames with a sharp place, few outlines, small delivery or intended motion', () => {
    for (const result of [judge(0.4, 85, 15), judge(0.7, 60, 40), judge(0.7, 15, 1), judge(0.7, 85, 15, 'balanced', 'web'), judge(0.7, 85, 15, 'balanced', 'full', 'motion')])
      expect(result.reasons).not.toContain('cull_reason_focus_behind');
    expect(judge(0.7, 82, 18, 'conservative').reasons).not.toContain('cull_reason_focus_behind');
    expect(judge(0.55, 77, 23, 'strict').reasons).toContain('cull_reason_focus_behind');
  });
});

describe('soft subject', () => {
  const judge = (blur: number, aroundBlur: number, level: CullingStrictnessLevel = 'balanced', target: CullingOutputTarget = 'full',
    intent: 'standard' | 'motion' = 'standard', edges = 60) => buildCullingResult({ metrics: { ...baseScene(),
      optics: makeOptics(0.4, 0.4, { subjectTileCount: 0 }), subject: { version: 1, edges, blur, aroundEdges: 80, aroundBlur } } as CullingMetrics,
    aspectRatio: 1.5, source: 'image' }, 'sport', intent, target, level);

  it('rejects a soft subject although the background is sharp', () => {
    const result = judge(2, 0.7);
    expect(result).toMatchObject({ decision: 'reject', rejectionKind: 'technical' });
    expect(result.reasons).toContain('cull_reason_subject_soft');
    expect(result.reasons).not.toContain('cull_reason_optics_sharp');
  });

  it('keeps a sharp subject, softer surroundings, few outlines, small delivery and intended motion', () => {
    for (const result of [judge(1.1, 0.3), judge(2, 2.1), judge(2, 0.7, 'balanced', 'full', 'standard', 8), judge(2, 0.7, 'balanced', 'web'), judge(2, 0.7, 'balanced', 'full', 'motion')])
      expect(result.reasons).not.toContain('cull_reason_subject_soft');
  });
});

describe('one frame per series', () => {
  const frame = (blur: number) => buildCullingResult({ metrics: { ...baseScene(), optics: makeOptics(blur, blur, { subjectTileCount: 0 }) } as CullingMetrics,
    aspectRatio: 1.5, source: 'image' }, 'sport');
  const run = async (results: Record<string, CullingResult>, order: string[], one: boolean) => {
    const map = new Map(Object.entries(results)), files = Object.keys(results).map(id => ({ id, file: { name: id + '.jpg' } }) as UploadedFile);
    const session = { verifyDuplicate: async () => false, group: async () => new Map(order.map((id, i) =>
      [id, { duplicateGroupId: 's', isBestInGroup: i === 0, groupRank: i + 1, groupKind: 'burst', similarityToBest: 0.8 }])) } as unknown as CullingSession;
    await applySimilarity(files, map, session, 'sport', 'full', 'balanced', undefined, undefined, one);
    return map;
  };

  it('is off by default and otherwise leaves the best frame', async () => {
    const set = { a: frame(0.5), b: frame(0.5), c: frame(0.5) };
    expect([...(await run(set, ['a', 'b', 'c'], false)).values()].some(r => r.decision === 'reject')).toBe(false);
    const one = await run(set, ['b', 'a', 'c'], true);
    expect(one.get('b')!.decision).not.toBe('reject');
    for (const id of ['a', 'c']) expect(one.get(id)).toMatchObject({ decision: 'reject', rejectionKind: 'series' });
    // Turning the choice off again leaves no trace.
    expect((await run(Object.fromEntries(one), ['b', 'a', 'c'], false)).get('a')!.decision).not.toBe('reject');
  });

  it('never loses the whole moment: a defective or hand-rejected best frame hands over', async () => {
    const blurred = await run({ a: frame(2), b: frame(0.5), c: frame(0.5) }, ['a', 'b', 'c'], true);
    expect(blurred.get('a')!.rejectionKind).toBe('technical');
    expect(blurred.get('b')!.decision).not.toBe('reject');
    const byHand = await run({ a: { ...frame(0.5), manualDecision: 'reject' }, b: frame(0.5), c: frame(0.5) }, ['a', 'b', 'c'], true);
    expect(byHand.get('b')!.decision).not.toBe('reject'); expect(byHand.get('c')!.decision).toBe('reject');
  });

  it('respects the frame kept by hand', async () => {
    const map = await run({ a: frame(0.5), b: frame(0.5), c: { ...frame(0.5), manualDecision: 'keep' } }, ['a', 'b', 'c'], true);
    expect(map.get('c')!.reasons).not.toContain('cull_reason_series_extra');
    expect(map.get('a')!.decision).toBe('reject'); expect(map.get('b')!.decision).toBe('reject');
  });
});
