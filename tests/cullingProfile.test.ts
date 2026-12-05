import { describe, expect, it } from 'vitest';
import { CRITERIA, type Criterion } from '../utils/cullingCriteria';
import { emptyProfile, explain, learn, rank, select, standardize, type ShootCriteria } from '../utils/cullingProfile';

const row = (values: Partial<Record<Criterion, number>>, seed: number): Record<Criterion, number> =>
  Object.fromEntries(CRITERIA.map((key, k) => [key, values[key] ?? ((seed * 9301 + k * 49297) % 233280) / 233280])) as Record<Criterion, number>;

/** A photographer who picks bright, well-separated subjects; venues differ in overall light. */
function shoot(offset: number, size = 60): ShootCriteria {
  const rows = Array.from({ length: size }, (_, i) => row({ clarity: offset + (i % 10), brightness: offset * 10 + ((i * 7) % 13) }, i + offset * 100));
  const picked = rows.map(r => r.clarity - offset >= 8 && r.brightness - offset * 10 >= 6 ? true : r.clarity - offset <= 3 ? false : null);
  return { rows, picked };
}

describe('personal culling profile', () => {
  it('standardizes each shoot on its own, so venue light does not decide', () => {
    const z = standardize([row({ brightness: 100 }, 1), row({ brightness: 200 }, 2)]);
    expect(z[0][CRITERIA.indexOf('brightness')]).toBeCloseTo(-1);
    expect(z[1][CRITERIA.indexOf('brightness')]).toBeCloseTo(1);
  });

  it('learns which criteria count for this photographer and ranks an unseen shoot by them', () => {
    const profile = learn([shoot(0), shoot(3), shoot(7)]);
    const k = (c: Criterion) => profile.weights[CRITERIA.indexOf(c)];
    expect(k('clarity')).toBeGreaterThan(0.3);
    expect(k('clarity')).toBeGreaterThan(Math.abs(k('saturation')));
    expect(profile.shoots).toBe(3);
    const unseen = shoot(11), scores = rank(unseen.rows, profile);
    const picked = unseen.picked.flatMap((p, i) => p ? [scores[i]] : []), passed = unseen.picked.flatMap((p, i) => p === false ? [scores[i]] : []);
    expect(Math.min(...picked)).toBeGreaterThan(Math.max(...passed));
    const why = explain(standardize(unseen.rows)[unseen.picked.indexOf(true)], profile, 2);
    expect(why.map(w => w.criterion)).toContain('clarity');
  });

  it('a new shoot refines the profile instead of replacing it', () => {
    const first = learn([shoot(0), shoot(3)]);
    const next = learn([{ rows: shoot(5).rows, picked: shoot(5).picked.map(() => null) }], first);
    expect(next.weights).toEqual(first.weights);
    expect(next.shoots).toBe(first.shoots);
  });

  it('without a profile nothing is ranked and nothing is invented', () => {
    expect(rank(shoot(1).rows, emptyProfile().genres.sport)).toEqual(new Array(60).fill(0));
    expect(learn([{ rows: [row({}, 1)], picked: [true] }]).pairs).toBe(0);
  });

  it('selection covers the shoot: one frame per series before any second one', () => {
    expect(select([9, 8, 7, 1], ['a', 'a', undefined, 'b'], 3)).toEqual([0, 2, 3]);
    expect(select([9, 8, 7, 1], ['a', 'a', undefined, 'b'], 4)).toEqual([0, 2, 3, 1]);
  });
});
