import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CullingMetrics } from '../types';
import { archiveShoots } from '../utils/archive';
import { summarizeOptics } from '../utils/cullingOptics';
import { mergeEvidence, safeguard, shootEvidence, validEvidence } from '../utils/cullingSafeguard';
import { addEvidence, archivePrint, forgetProfile, loadProfile, setLossLimit } from '../services/cullingProfileStore';

const photo = (blur: number, delivered: boolean) => ({ delivered, metrics: {
  sharpnessScore: 0.4, optics: summarizeOptics(Array.from({ length: 30 }, (_, i) => ({ x: (i % 10) * 512, y: Math.floor(i / 10) * 1200,
    blur, subject: 0, edges: 200, level: 1 as const, noise: 1, bins: [blur, blur, blur, blur] })), 5616, 3744, 128, 96),
} as unknown as CullingMetrics });
const many = (n: number, blur: number, delivered: boolean) => Array.from({ length: n }, () => photo(blur, delivered));

describe('safeguard learned from finished shoots', () => {
  const evidence = shootEvidence([...many(196, 0.6, true), ...many(3, 1.32, true), photo(1.62, true), ...many(100, 0.6, false), ...many(20, 1.72, false), ...many(9, 1.32, false)]);

  it('takes the strictest limit that keeps the promise', () => {
    expect(safeguard(evidence, 'full', 0.01)).toEqual({ blurLimit: 1.35, lost: 1, delivered: 200, rejected: 21, photos: 329, shoots: 1 });
    expect(safeguard(evidence, 'full', 0.02)).toMatchObject({ blurLimit: 1.1, lost: 4, rejected: 33 });
    expect(safeguard(evidence, 'full', 0.005)).toMatchObject({ lost: 1 });
  });

  it('needs enough delivered photos and never promises from none', () => {
    expect(safeguard(undefined, 'full')).toBeNull();
    expect(safeguard(shootEvidence(many(99, 0.6, true)), 'full', 0.01)).toBeNull();
    expect(safeguard(shootEvidence(many(100, 0.6, true)), 'full', 0.01)).not.toBeNull();
  });

  it('stops rejecting for blur when even the softest delivered photos break the limit', () => {
    const blurry = safeguard(shootEvidence([...many(50, 0.6, true), ...many(50, 9, true)]), 'full', 0.01)!;
    expect(blurry.lost).toBe(0); expect(blurry.rejected).toBe(0); expect(blurry.blurLimit).toBeGreaterThan(100);
  });

  it('adds shoots together and measures smaller deliveries as sharper', () => {
    const both = mergeEvidence(evidence, evidence);
    expect(both).toMatchObject({ shoots: 2, delivered: 400 });
    expect(safeguard(both, 'full', 0.01)).toMatchObject({ blurLimit: 1.35, lost: 2 });
    expect(safeguard(evidence, 'web', 0.01)).toMatchObject({ blurLimit: 1.1, lost: 0, rejected: 0 });
    expect(validEvidence(JSON.parse(JSON.stringify(both)))).toBe(true);
    expect(validEvidence({ ...both, delivered: -1 })).toBe(false);
  });
});

describe('stored evidence', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  });
  it('counts one shoot once, survives reloading and can be forgotten', () => {
    const e = shootEvidence(many(3, 0.6, true)), print = archivePrint('sport', [{ size: 5 }, { size: 6 }], 1);
    addEvidence('sport', print, e); addEvidence('sport', print, e);
    expect(loadProfile().evidence.sport.shoots).toBe(1);
    expect(setLossLimit(0.02).evidence.sport.delivered).toBe(3);
    expect(loadProfile().lossLimit).toBe(0.02);
    forgetProfile('sport');
    expect(loadProfile()).toMatchObject({ evidence: {}, measured: [], lossLimit: 0.02 });
  });
});

describe('archive layout', () => {
  const file = (webkitRelativePath: string) => ({ webkitRelativePath, name: webkitRelativePath.split('/').pop()! });
  it('pairs each RAW folder with the delivered folders beside it', () => {
    const shoots = archiveShoots(['a/2025/x/RAW/1.CR2', 'a/2025/x/RAW/2.CR2', 'a/2025/x/JPEG/1.JPG', 'a/2025/x/web/1.jpg', 'a/2025/x/RAW/2.jpg',
      'a/2025/y/JPEG/9.JPG', 'a/2025/z/RAW/3.CR2', 'a/loose.jpg'].map(file), f => /cr2$/i.test(f.name));
    expect(shoots).toHaveLength(1);
    expect(shoots[0].originals.map(f => f.name)).toEqual(['1.CR2', '2.CR2']);
    expect(shoots[0].delivered.map(f => f.name)).toEqual(['1.JPG']);
  });
});
