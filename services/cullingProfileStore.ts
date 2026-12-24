// The photographer's profile lives only on this machine: criterion weights per
// genre and which shoots it has learned from. No photos, no file names.

import { CRITERIA, CRITERIA_VERSION } from '../utils/cullingCriteria';
import { DEFAULT_LOSS_LIMIT, LOSS_LIMITS, mergeEvidence, validEvidence, type SafeguardEvidence } from '../utils/cullingSafeguard';
import { emptyProfile, learn, type CullingProfile, type ShootCriteria } from '../utils/cullingProfile';

const KEY = 'framemind.cullingProfile.v1';

export interface StoredProfile extends CullingProfile {
  /** Fingerprints of shoots already learned, so one shoot never counts twice. */
  learned: string[];
  /** Share of photos the photographer keeps, per genre: the default size of an automatic selection. */
  keepRate: Record<string, number>;
  /** What the blur rule would have done to finished shoots, per genre. */
  evidence: Record<string, SafeguardEvidence>;
  /** Finished shoots already counted in the evidence. */
  measured: string[];
  /** Largest share of delivered photos the blur rule may reject. */
  lossLimit: number;
  /** Share of a shoot to keep; 1 rejects only defects and copies. */
  keepShare: number;
}

export const KEEP_SHARES = [1, 0.7, 0.5, 0.4, 0.3, 0.2];
export const DEFAULT_KEEP_SHARE = 0.5;

const fresh = (): StoredProfile => ({ ...emptyProfile(), learned: [], keepRate: {}, evidence: {}, measured: [], lossLimit: DEFAULT_LOSS_LIMIT, keepShare: DEFAULT_KEEP_SHARE });

export function loadProfile(): StoredProfile {
  if (typeof localStorage === 'undefined') return fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoredProfile | null;
    if (raw && raw.version === CRITERIA_VERSION && raw.genres && typeof raw.genres === 'object' && Array.isArray(raw.learned) &&
        Object.values(raw.genres).every(g => Array.isArray(g.weights) && g.weights.length === CRITERIA.length && g.weights.every(Number.isFinite))) {
      return { ...raw, keepRate: raw.keepRate ?? {},
        evidence: Object.fromEntries(Object.entries(raw.evidence ?? {}).filter(([, e]) => validEvidence(e))),
        measured: Array.isArray(raw.measured) ? raw.measured : [],
        lossLimit: LOSS_LIMITS.includes(raw.lossLimit) ? raw.lossLimit : DEFAULT_LOSS_LIMIT,
        keepShare: KEEP_SHARES.includes(raw.keepShare) ? raw.keepShare : DEFAULT_KEEP_SHARE };
    }
  } catch { /* unreadable profile: start again */ }
  return fresh();
}

function save(profile: StoredProfile) {
  if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(profile));
}

/** Order-independent fingerprint of a shoot's decisions (sizes and counts, never names). */
export function shootFingerprint(shoot: ShootCriteria): string {
  const yes = shoot.picked.filter(p => p === true).length, no = shoot.picked.filter(p => p === false).length;
  const sum = shoot.rows.reduce((s, r) => s + Object.values(r).reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0), 0);
  return `${shoot.rows.length}:${yes}:${no}:${sum.toFixed(3)}`;
}

/** Learns from one finished shoot; returns null when it was already learned or holds no decisions. */
export function learnShoot(genre: string, shoot: ShootCriteria): StoredProfile | null {
  const profile = loadProfile(), print = `${genre}|${shootFingerprint(shoot)}`;
  const yes = shoot.picked.filter(p => p === true).length, no = shoot.picked.filter(p => p === false).length;
  if (!yes || !no || profile.learned.includes(print)) return null;
  const previous = profile.genres[genre];
  profile.genres[genre] = learn([shoot], previous);
  const shoots = profile.genres[genre].shoots, rate = yes / (yes + no);
  profile.keepRate[genre] = previous ? (profile.keepRate[genre] ?? rate) * (shoots - 1) / shoots + rate / shoots : rate;
  profile.learned.push(print);
  save(profile);
  return profile;
}

/** Known before measuring, so an interrupted archive continues where it stopped. Sizes and counts, never names. */
export const archivePrint = (genre: string, originals: { size: number }[], delivered: number) =>
  `${genre}|${originals.length}:${delivered}:${originals.reduce((s, f) => s + f.size, 0)}`;

export function addEvidence(genre: string, print: string, evidence: SafeguardEvidence): StoredProfile {
  const profile = loadProfile();
  if (profile.measured.includes(print)) return profile;
  profile.evidence[genre] = mergeEvidence(profile.evidence[genre], evidence);
  profile.measured.push(print);
  save(profile);
  return profile;
}

export function setKeepShare(keepShare: number): StoredProfile {
  const profile = { ...loadProfile(), keepShare };
  save(profile);
  return profile;
}

export function setLossLimit(lossLimit: number): StoredProfile {
  const profile = { ...loadProfile(), lossLimit };
  save(profile);
  return profile;
}

export function forgetProfile(genre: string): StoredProfile {
  const profile = loadProfile();
  delete profile.genres[genre]; delete profile.keepRate[genre]; delete profile.evidence[genre];
  profile.learned = profile.learned.filter(p => !p.startsWith(genre + '|'));
  profile.measured = profile.measured.filter(p => !p.startsWith(genre + '|'));
  save(profile);
  return profile;
}
