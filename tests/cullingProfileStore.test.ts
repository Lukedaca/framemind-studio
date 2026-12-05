import { beforeEach, describe, expect, it } from 'vitest';
import { CRITERIA, type Criterion } from '../utils/cullingCriteria';
import { forgetProfile, learnShoot, loadProfile } from '../services/cullingProfileStore';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); },
} });

const row = (clarity: number, i: number) => Object.fromEntries(CRITERIA.map((c, k) => [c, c === 'clarity' ? clarity : ((i * 31 + k * 7) % 17) / 17])) as Record<Criterion, number>;
const shoot = (shift: number) => {
  const rows = Array.from({ length: 40 }, (_, i) => row(shift + (i % 8), i));
  return { rows, picked: rows.map(r => r.clarity - shift >= 6 ? true : r.clarity - shift <= 2 ? false : null) };
};

describe('profile store', () => {
  beforeEach(() => memory.clear());

  it('keeps weights per genre on this machine, never photos or names', () => {
    expect(learnShoot('sport', shoot(0))).not.toBeNull();
    const saved = [...memory.values()].join('');
    expect(saved).not.toMatch(/\.jpe?g|\.cr\d|IMG_/i);
    const profile = loadProfile();
    expect(profile.genres.sport.shoots).toBe(1);
    expect(profile.genres.portrait).toBeUndefined();
    expect(profile.keepRate.sport).toBeCloseTo(10 / 25);
  });

  it('the same shoot is learned only once; a shoot without K and X teaches nothing', () => {
    learnShoot('sport', shoot(0));
    expect(learnShoot('sport', shoot(0))).toBeNull();
    expect(learnShoot('sport', { rows: shoot(3).rows, picked: shoot(3).picked.map(p => p === false ? null : p) })).toBeNull();
    expect(learnShoot('sport', shoot(3))!.genres.sport.shoots).toBe(2);
  });

  it('forgetting one genre leaves the others; a damaged profile starts over', () => {
    learnShoot('sport', shoot(0)); learnShoot('event', shoot(1));
    expect(Object.keys(forgetProfile('sport').genres)).toEqual(['event']);
    memory.set('framemind.cullingProfile.v1', '{"version":1,"genres":{"sport":{"weights":[1]}},"learned":[]}');
    expect(loadProfile().genres).toEqual({});
  });
});
