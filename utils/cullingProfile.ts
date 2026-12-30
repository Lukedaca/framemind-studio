// The photographer's own eye: how much each selection criterion counts for them.
// Learned only from their decisions — within one shoot, a frame they picked is
// compared with a frame they passed over (pairwise ranking, as in personalised
// photo ranking, Yeh et al. 2010). Nothing is shared between photographers and
// nothing leaves the machine. The profile only orders photos; it never rejects.

import { CRITERIA, CRITERIA_VERSION, type Criterion } from './cullingCriteria';

export interface ShootCriteria {
  moments?: (string | undefined)[];
  /** Raw criteria per photo of one shoot. */
  rows: Record<Criterion, number>[];
  /** true = picked (kept, exported, published), false = passed over, null = undecided. */
  picked: (boolean | null)[];
}

export interface GenreProfile {
  weights: number[];
  shoots: number;
  pairs: number;
}

export interface CullingProfile {
  version: typeof CRITERIA_VERSION;
  genres: Record<string, GenreProfile>;
}

export const emptyProfile = (): CullingProfile => ({ version: CRITERIA_VERSION, genres: {} });

/**
 * Criteria are compared within the shoot: light, venue and lens differ between
 * shoots, the photographer's preference among frames of one shoot does not.
 */
export function standardize(rows: (Record<string, number> | undefined)[]): number[][] {
  const z = rows.map(() => new Array<number>(CRITERIA.length).fill(0));
  CRITERIA.forEach((key, k) => {
    const values = rows.map(r => r?.[key] ?? NaN).filter(Number.isFinite);
    if (values.length < 2) return;
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    if (sd < 1e-9) return;
    rows.forEach((r, i) => {
      if (r && Number.isFinite(r[key])) z[i][k] = Math.max(-5, Math.min(5, (r[key] - mean) / sd));
    });
  });
  return z;
}

const MAX_PAIRS_PER_PICK = 20;

/** Deterministic pairs (picked, passed over) of one shoot, bounded per picked frame. */
function shootPairs(shoot: ShootCriteria): [number[], number[]][] {
  const z = standardize(shoot.rows);
  const yes = shoot.picked.flatMap((p, i) => p === true ? [i] : []), no = shoot.picked.flatMap((p, i) => p === false ? [i] : []);
  const pairs: [number[], number[]][] = [];
  if (!yes.length || !no.length) return pairs;
  const step = Math.max(1, Math.floor(no.length / MAX_PAIRS_PER_PICK));
  const local = new Map<string, number[]>();
  if (shoot.moments) for (const j of no) {
    const id = shoot.moments[j];
    if (id) { const list = local.get(id) ?? []; list.push(j); local.set(id, list); }
  }
  yes.forEach((i, a) => {
    const neighbours = local.get(shoot.moments?.[i] ?? '');
    if (neighbours?.length) {
      for (const j of neighbours.slice(0, MAX_PAIRS_PER_PICK)) pairs.push([z[i], z[j]]);
    } else for (let j = a % step; j < no.length && j < a % step + MAX_PAIRS_PER_PICK * step; j += step) pairs.push([z[i], z[no[j]]]);
  });
  return pairs;
}

/**
 * Pairwise logistic ranking with L2 shrinkage toward the previous weights, so a
 * new shoot refines the profile instead of replacing it.
 */
export function learn(shoots: ShootCriteria[], previous?: GenreProfile, options: { l2?: number; iterations?: number } = {}): GenreProfile {
  const l2 = options.l2 ?? 0.05, iterations = options.iterations ?? 300;
  const prior = previous?.weights.length === CRITERIA.length ? previous.weights : new Array<number>(CRITERIA.length).fill(0);
  const pairs = shoots.flatMap(shootPairs);
  const w = [...prior];
  if (!pairs.length) return { weights: w, shoots: (previous?.shoots ?? 0), pairs: previous?.pairs ?? 0 };
  const diffs = pairs.map(([a, b]) => a.map((v, k) => v - b[k]));
  const rate = 0.5;
  for (let it = 0; it < iterations; it++) {
    const grad = w.map((v, k) => l2 * (v - prior[k]));
    for (const d of diffs) {
      const margin = d.reduce((s, v, k) => s + v * w[k], 0);
      const p = 1 / (1 + Math.exp(Math.max(-30, Math.min(30, margin))));
      for (let k = 0; k < d.length; k++) grad[k] -= p * d[k] / diffs.length;
    }
    for (let k = 0; k < w.length; k++) w[k] -= rate * grad[k];
  }
  return { weights: w, shoots: (previous?.shoots ?? 0) + shoots.filter(s => shootPairs(s).length).length, pairs: (previous?.pairs ?? 0) + pairs.length };
}

/** Score per photo of one shoot (higher = closer to the photographer's eye). */
export function rank(rows: (Record<string, number> | undefined)[], profile: GenreProfile | undefined): number[] {
  if (!profile || profile.weights.length !== CRITERIA.length) return rows.map(() => 0);
  return standardize(rows).map(z => z.reduce((s, v, k) => s + v * profile.weights[k], 0));
}

/** The criteria that lifted (or held back) one photo the most, for the explanation. */
export function explain(z: number[], profile: GenreProfile, count = 3): { criterion: Criterion; contribution: number }[] {
  return CRITERIA.map((criterion, k) => ({ criterion, contribution: z[k] * profile.weights[k] }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, count);
}

/**
 * Automatic selection of `count` photos: best score first, but a frame that is a
 * near copy of an already chosen one (same series) waits, so the selection covers
 * the shoot instead of repeating one moment.
 */
export function select(scores: number[], series: (string | undefined)[], count: number): number[] {
  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, i]) => i);
  const chosen: number[] = [], usedSeries = new Set<string>(), later: number[] = [];
  for (const i of order) {
    if (chosen.length >= count) break;
    const s = series[i];
    if (s && usedSeries.has(s)) { later.push(i); continue; }
    chosen.push(i); if (s) usedSeries.add(s);
  }
  for (const i of later) { if (chosen.length >= count) break; chosen.push(i); }
  return chosen;
}
