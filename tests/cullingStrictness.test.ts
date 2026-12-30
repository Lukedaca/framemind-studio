import { describe, expect, it } from 'vitest';
import type { CullingMetrics, CullingOutputTarget, CullingResult, CullingStrictnessLevel, UploadedFile } from '../types';
import { applySimilarity, releaseRepeats, swapRepeat } from '../services/cullingGroups';
import type { CullingSession } from '../services/cullingSession';
import {
  buildCullingResult,
  computeSimilarityGroups,
  getEffectiveDecision,
  recommendCullingStrictness,
  rescoreCullingResult,
  subjectNotSharp,
  type SimilarityInput,
} from '../utils/cullingEngine';
import { readMetrics, summarizeNativeSamples } from '../utils/cullingMetrics';
import { REPEAT_LIMIT, repeats } from '../utils/cullingThin';
import { CRITERIA } from '../utils/cullingCriteria';
import type { GenreProfile } from '../utils/cullingProfile';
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

describe('subject in front of a softer background', () => {
  const judge = (blur: number, aroundBlur: number, edges = 14) => buildCullingResult({ metrics: { ...baseScene(),
    optics: makeOptics(1, 1, { subjectTileCount: 0 }), depth: { version: 1, edges: 500, softFront: 90, sharpFront: 10, sharpEdges: 41, softEdges: 323 },
    subject: { version: 1, edges, blur, aroundEdges: 408, aroundBlur } } as CullingMetrics, aspectRatio: 1.5, source: 'image' }, 'sport');

  it('is not a photo focused behind the subject', () => {
    const result = judge(1.15, 1.67); // measured on a sharp player whom the outlines alone rejected
    expect(result.decision).not.toBe('reject');
    expect([...result.reasons, ...result.risks].filter(key => /focus_behind/.test(key))).toEqual([]);
  });
  it('needs a measured subject that is really sharper', () => {
    for (const result of [judge(1.6, 1.67), judge(1.7, 1.5), judge(1.15, 1.67, 5)]) expect(result.reasons).toContain('cull_reason_focus_behind');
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

const across = Array.from({ length: 1024 }, (_, i) => i % 32), down = Array.from({ length: 1024 }, (_, i) => Math.floor(i / 32));

describe('subject that may be soft', () => {
  const judge = (blur: number) => buildCullingResult({ metrics: { ...baseScene(), optics: makeOptics(0.4, 0.4, { subjectTileCount: 0 }),
    subject: { version: 1, edges: 60, blur, aroundEdges: 80, aroundBlur: blur } } as CullingMetrics, aspectRatio: 1.5, source: 'image' }, 'sport');

  it('never calls a soft subject sharp and asks when it is clearly soft', () => {
    expect(judge(1).reasons).toContain('cull_reason_optics_sharp');
    expect(judge(1.3).reasons).not.toContain('cull_reason_optics_sharp'); expect(judge(1.3).risks).not.toContain('cull_risk_subject_soft');
    expect([1, 1.3, 1.6].map(blur => subjectNotSharp(judge(blur).metrics, 'full'))).toEqual([false, true, true]);
    expect(subjectNotSharp(judge(1.6).metrics, 'web')).toBe(false); // small delivery hides it
    expect(judge(1.6)).toMatchObject({ decision: 'review' }); expect(judge(1.6).risks).toContain('cull_risk_subject_soft');
  });
});

describe('repeated moments', () => {
  const frame = (seconds: number, blur = 0.5) => {
    const metrics = { ...baseScene(), optics: makeOptics(blur, blur, { subjectTileCount: 0 }) } as CullingMetrics;
    return buildCullingResult({ metrics: { ...metrics, signature: { ...metrics.signature!, luma: across } }, aspectRatio: 1.5, source: 'image', exif: { captureTimeMs: seconds * 1000 } }, 'sport');
  };
  // Six moments ten minutes apart, three frames each.
  const shoot = (change: Record<number, Partial<CullingResult>> = {}, blur: Record<number, number> = {}) =>
    Object.fromEntries(Array.from({ length: 18 }, (_, i) => [String(i), { ...frame(Math.floor(i / 3) * 600 + i % 3, blur[i]), ...change[i] }]));
  const run = async (results: Record<string, CullingResult>, profile?: GenreProfile,
    mode: CullingStrictnessLevel | 'auto' = 'balanced', genre: 'sport' | 'other' = 'sport') => {
    const map = new Map(Object.entries(results)), files = Object.keys(results).map(id => ({ id, file: { name: id + '.jpg' } }) as UploadedFile);
    const session = { verifyDuplicate: async () => false, group: async () => new Map() } as unknown as CullingSession;
    await applySimilarity(files, map, session, genre, 'full', mode, undefined, undefined, profile);
    return map;
  };
  const out = (map: Map<string, CullingResult>) => [...map].filter(([, r]) => getEffectiveDecision(r) === 'reject').map(([id]) => Number(id));

  it('leaves one frame of every moment and gives the same answer when run again', async () => {
    const map = await run(shoot()), rejected = out(map);
    for (let m = 0; m < 6; m++) expect(rejected.filter(i => Math.floor(i / 3) === m)).toHaveLength(2);
    expect(map.get(String(rejected[0]))).toMatchObject({ decision: 'reject', rejectionKind: 'series' });
    expect(out(await run(Object.fromEntries(map)))).toEqual(rejected);
  });

  it('has no quota: a shoot without repetition loses nothing', async () => {
    expect(out(await run(Object.fromEntries(Array.from({ length: 18 }, (_, i) => [String(i), frame(i * 600)]))))).toEqual([]);
  });

  it('never lets a defective frame stand in for the moment', async () => {
    const map = await run(shoot({}, { 0: 2, 1: 2 }));
    expect(map.get('0')!.rejectionKind).toBe('technical'); expect(map.get('1')!.rejectionKind).toBe('technical');
    expect(out(map)).not.toContain(2);
  });

  it('points every repeat at a frame that stays', async () => {
    const map = await run(shoot());
    for (const [, r] of map) if (r.rejectionKind === 'series') expect(getEffectiveDecision(map.get(r.repeatOf!)!)).not.toBe('reject');
    expect([...map.values()].filter(r => r.repeatOf)).toHaveLength(12);
  });

  it('brings a moment back when the frame that stood for it is rejected by hand', async () => {
    const map = await run(shoot()), [first, stays] = [...map].find(([, r]) => r.repeatOf)!, keeper = stays.repeatOf!;
    map.set(keeper, { ...map.get(keeper)!, manualDecision: 'reject' });
    const files = [...map.keys()].map(id => ({ id, file: { name: id + '.jpg' } }) as UploadedFile);
    const next = releaseRepeats(files, map, 'sport', 'balanced');
    const moment = [...next].filter(([id]) => Math.floor(Number(id) / 3) === Math.floor(Number(first) / 3));
    expect(moment.filter(([, r]) => getEffectiveDecision(r) !== 'reject')).toHaveLength(1);
    const untouched = [...map].filter(([, r]) => r.repeatOf && r.repeatOf !== keeper);
    for (const [id, r] of untouched) expect(next.get(id)).toBe(r);
  });

  it('swaps the pair and swaps it back, and every other moment stays as it was', async () => {
    const map = await run(shoot()), files = [...map.keys()].map(id => ({ id, file: { name: id + '.jpg' } }) as UploadedFile);
    const [id, before] = [...map].find(([, r]) => r.repeatOf)!, stays = before.repeatOf!;
    const swapped = swapRepeat(files, map, id, 'sport', 'balanced');
    expect(getEffectiveDecision(swapped.get(id)!)).toBe('keep');
    expect(getEffectiveDecision(swapped.get(stays)!)).toBe('reject'); expect(swapped.get(stays)!.repeatOf).toBe(id);
    const moment = [...swapped].filter(([k]) => Math.floor(Number(k) / 3) === Math.floor(Number(id) / 3));
    expect(moment.filter(([, r]) => getEffectiveDecision(r) !== 'reject').map(([k]) => k)).toEqual([id]);
    for (const [k, r] of map) if (!moment.some(([m]) => m === k)) expect(swapped.get(k)).toBe(r);
    const back = swapRepeat(files, swapped, stays, 'sport', 'balanced');
    expect(out(back)).toEqual(out(map)); expect(back.get(id)!.repeatOf).toBe(stays);
  });

  it('never removes frames kept by hand or belonging to a stack', async () => {
    const map = await run(shoot({ 3: { manualDecision: 'keep' }, 4: { manualDecision: 'review' }, 5: { manualDecision: 'keep' }, 6: { intent: 'stack' }, 7: { intent: 'stack' } }));
    for (const id of ['3', '4', '5', '6', '7']) expect(map.get(id)!.reasons).not.toContain('cull_reason_series_extra');
  });

  it('does not use a protected frame or a different intent to replace a standard shot', async () => {
    const map = await run(shoot({ 0: { intent: 'creative' }, 1: { intent: 'stack' }, 3: { intent: 'motion' } }));
    for (const id of ['0', '1', '2', '3']) expect(map.get(id)?.repeatOf).toBeUndefined();
    expect(out(map).filter(i => i < 6)).toHaveLength(1);
  });

  it('uses subject separation to break a technical tie and respects a manual keeper', async () => {
    const values = (clarity: number): CullingMetrics => ({
      ...frame(0).metrics, criteria: { version: 1, values: { clarity, subjectArea: 0.2 } },
    });
    const pair = { a: { ...frame(0), metrics: values(1) }, b: { ...frame(0), metrics: values(2) } };
    expect((await run(pair)).get('a')?.repeatOf).toBe('b');
    const manual = await run({ ...pair, a: { ...pair.a, manualDecision: 'keep' } });
    expect(manual.get('b')?.repeatOf).toBe('a');
  });

  it('uses the paired comparison only for standard sport in Auto and Balanced', async () => {
    const first = frame(0), second = frame(0.2);
    first.metrics.exposureScore = 1;
    second.metrics.exposureScore = 0.75;
    first.metrics.criteria = { version: 1, values: { clarity: 1, subjectArea: 0.2, subjectSharpness: 1 } };
    second.metrics.criteria = { version: 1, values: { clarity: 2, subjectArea: 0.2, subjectSharpness: 2 } };
    const pair = { first, second };
    for (const mode of ['auto', 'balanced'] as const) {
      const results = await run(pair, undefined, mode);
      expect(results.get('first')!.finalScore).toBeGreaterThan(results.get('second')!.finalScore);
      expect(results.get('first')?.repeatOf).toBe('second');
    }
    for (const mode of ['strict', 'conservative'] as const)
      expect((await run(pair, undefined, mode)).get('second')?.repeatOf).toBe('first');
    expect((await run(pair, undefined, 'auto', 'other')).get('second')?.repeatOf).toBe('first');
    const motion = await run({ first: { ...first, intent: 'motion' }, second: { ...second, intent: 'motion' } });
    expect(motion.get('second')?.repeatOf).toBe('first');
  });

  it('keeps the photographer’s preferences when a different photo has no criteria', async () => {
    const measured = (clarity: number, brightness: number) => {
      const r = frame(0);
      r.metrics.criteria = { version: 1, values: { clarity, brightness, subjectArea: 0.2, subjectSharpness: clarity } };
      return r;
    };
    const older = frame(60);
    delete older.metrics.criteria;
    const shoot = { a: measured(1, 200), older, b: measured(2, 100) };
    const profile = { weights: CRITERIA.map(k => Number(k === 'brightness')), shoots: 1, pairs: 10 };
    expect((await run(shoot)).get('a')?.repeatOf).toBe('b');
    const personalized = await run(shoot, profile);
    expect(personalized.get('b')?.repeatOf).toBe('a');
    expect(personalized.get('older')?.repeatOf).toBeUndefined();
  });
});

describe('repeats', () => {
  const at = (seconds: number[], pictures = seconds.map(() => across), quality = seconds.map(() => 0)) =>
    seconds.map((s, i) => ({ time: s * 1000, luma: pictures[i], quality: quality[i] }));
  const named = (names: string[], pictures = names.map(() => across)) => names.map((name, i) => ({ name, luma: pictures[i], quality: 0 }));
  const { conservative, balanced, strict } = REPEAT_LIMIT;
  /** Between the same and a different picture: unlikeness 1 - cos(angle). */
  const turned = (unlike: number) => across.map((v, i) => v * (1 - unlike) + down[i] * Math.sqrt(1 - (1 - unlike) ** 2));

  it('drops the weaker frame and names the one that stays', () => {
    expect([...repeats(at([0, 1], undefined, [1, -1]), balanced)]).toEqual([[1, 0]]);
    expect([...repeats(at([0, 1], undefined, [-1, 1]), balanced)]).toEqual([[0, 1]]);
  });
  it('breaks a score tie in favour of a clear keeper before considering separation', () => {
    const pair = at([0, 0]).map((item, i) => ({ ...item, needsReview: i === 0, separation: 2 - i }));
    expect([...repeats(pair, balanced)]).toEqual([[0, 1]]);
  });
  it('compares sports frames on detail, separation, action and quality only within direct matches', () => {
    const pair = at([0, 0.2], undefined, [1, 0]).map((frame, i) => ({
      ...frame, separation: 1 + i, sport: { detail: 1 + i, action: i },
    }));
    expect([...repeats(pair, balanced)]).toEqual([[0, 1]]);
    expect([...repeats([{ ...pair[0], locked: true }, pair[1]], balanced)]).toEqual([[1, 0]]);
    expect([...repeats([{ ...pair[0], blur: 0.5 }, { ...pair[1], blur: 1 }], balanced)]).toEqual([[1, 0]]);
    expect(repeats([pair[0], { ...pair[1], luma: down }], balanced).size).toBe(0);
  });
  it('does not let a large change alone overrule an otherwise stronger frame', () => {
    const pair = at([0, 1], undefined, [1, 0]).map((frame, i) => ({
      ...frame, separation: 2 - i, sport: { detail: 2 - i, action: i },
    }));
    expect([...repeats(pair, balanced)]).toEqual([[1, 0]]);
  });
  it('keeps a different picture taken a second later and the same picture taken later', () => {
    expect(repeats(at([0, 1], [across, down]), balanced).size).toBe(0);
    expect(repeats(at([0, 300]), strict).size).toBe(0);
  });
  it('considers the quality gap together with timing and tone, never on its own', () => {
    const histogram = Array(16).fill(1 / 16);
    const pair = (gap: number, quality: number) => at([0, gap], [across, turned(0.62)], [0, quality])
      .map(item => ({ ...item, histogram }));
    expect([...repeats(pair(0, 2), balanced)]).toEqual([[0, 1]]);
    expect(repeats(pair(0, 0), balanced).size).toBe(0);
    expect(repeats(pair(5, 2), balanced).size).toBe(0);
    expect(repeats(pair(0, 2), conservative).size).toBe(0);
    const conflicting = pair(0, 2).map((item, i) => ({ ...item, separation: 2 - i }));
    expect(repeats(conflicting, balanced).size).toBe(0);
    expect(repeats(conflicting.map(item => ({ ...item, separation: 1 })), balanced).size).toBe(1);
    expect(repeats(at([0, 0], [across, down], [0, 3]).map(item => ({ ...item, histogram })), strict).size).toBe(0);
  });
  it('compensates a small pan in a burst and in consecutively numbered files', () => {
    const texture = Array.from({ length: 256 }, (_, i) => Math.sin(i * i + 7));
    const shifted = texture.map((v, i) => i % 16 ? texture[i - 1] : v);
    const pictures = [texture, shifted];
    expect(repeats(at([0, 0.2], pictures), balanced).size).toBe(1);
    expect(repeats(named(['IMG_55.jpg', 'IMG_56.jpg'], pictures), balanced).size).toBe(1);
    expect(repeats(at([0, 4], pictures), balanced).size).toBe(0);
    expect(repeats(at([0, 0.2], pictures), conservative).size).toBe(0);
  });
  it('keeps a strong local change against the same background, but ignores tiny fluctuations', () => {
    const change = (delta: number) => across.map((v, i) => i % 32 < 4 && Math.floor(i / 32) < 4 ? v + delta : v);
    expect(repeats(at([0, 0], [across, change(24)]), balanced).size).toBe(0);
    expect(repeats(at([0, 0], [across, change(0.1)]), balanced).size).toBe(1);
  });
  it('removes only frames that resemble the frame that stays, never through a third one', () => {
    // 0 resembles 1 and 1 resembles 2, but 0 and 2 are different pictures.
    const pictures = [turned(0), turned(0.4), turned(1)];
    expect([...repeats(at([0, 1, 2], pictures, [2, 1, 0]), balanced)]).toEqual([[1, 0]]);
  });
  it('measures a long burst by real time, not frame by frame', () => {
    const burst = at(Array.from({ length: 300 }, (_, i) => i)), stays = 300 - repeats(burst, balanced).size;
    expect(stays).toBeGreaterThan(20); expect(stays).toBeLessThan(70);
  });
  it('follows strictness', () => {
    // Three pairs a minute apart: nearly the same, different framing, and the same scene 8 s later.
    const items = at([0, 1, 60, 61, 120, 128], [turned(0), turned(0.2), turned(0), turned(0.45), turned(0), turned(0.55)]);
    expect([conservative, balanced, strict].map(limit => repeats(items, limit).size)).toEqual([1, 2, 3]);
  });
  it('lets a clearly sharper subject win over the score, a small difference decides nothing', () => {
    const pair = (a: number, b: number) => at([0, 1], undefined, [1, -1]).map((item, i) => ({ ...item, blur: [a, b][i] }));
    expect([...repeats(pair(1, 0.6), balanced)]).toEqual([[0, 1]]);
    expect([...repeats(pair(0.8, 0.6), balanced)]).toEqual([[1, 0]]);
  });
  it('finds repeats without a capture time from the picture and the file number', () => {
    expect([...repeats(named(['IMG_9998.jpg', 'IMG_9999.jpg', 'IMG_0001.jpg']), balanced).keys()]).toHaveLength(2);
    expect(repeats(named(['IMG_0010.jpg', 'IMG_0400.jpg']), balanced).size).toBe(0); // the same place much later
    expect(repeats(named(['IMG_0010.jpg', 'DSC_0011.jpg']), balanced).size).toBe(0); // another camera
    expect(repeats(named(['IMG_0010.jpg', 'IMG_0011.jpg'], [across, down]), balanced).size).toBe(0);
    expect(repeats(named(['finale.jpg', 'start.jpg']), strict).size).toBe(0); // nothing tells the order
  });
  it('never removes locked frames and keeps them instead of a better one', () => {
    const items = at([0, 1, 2], undefined, [2, 0, 1]).map((item, i) => ({ ...item, locked: i === 1 }));
    expect([...repeats(items, balanced)].sort()).toEqual([[0, 1], [2, 1]]);
  });
});
