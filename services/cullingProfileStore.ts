// The photographer's profile lives only on this machine: criterion weights per
// genre and which shoots it has learned from. No photos, no file names.

import { CRITERIA, CRITERIA_VERSION } from '../utils/cullingCriteria';
import { emptyProfile, learn, type CullingProfile, type ShootCriteria } from '../utils/cullingProfile';

const KEY = 'framemind.cullingProfile.v1';

interface StoredProfile extends CullingProfile {
  /** Fingerprints of shoots already learned, so one shoot never counts twice. */
  learned: string[];
  /** Share of photos the photographer keeps, per genre: the default size of an automatic selection. */
  keepRate: Record<string, number>;
}

const fresh = (): StoredProfile => ({ ...emptyProfile(), learned: [], keepRate: {} });

export function loadProfile(): StoredProfile {
  if (typeof localStorage === 'undefined') return fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoredProfile | null;
    if (raw && raw.version === CRITERIA_VERSION && raw.genres && typeof raw.genres === 'object' && Array.isArray(raw.learned) &&
        Object.values(raw.genres).every(g => Array.isArray(g.weights) && g.weights.length === CRITERIA.length && g.weights.every(Number.isFinite))) {
      return { ...raw, keepRate: raw.keepRate ?? {} };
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

export function forgetProfile(genre: string): StoredProfile {
  const profile = loadProfile();
  delete profile.genres[genre]; delete profile.keepRate[genre];
  profile.learned = profile.learned.filter(p => !p.startsWith(genre + '|'));
  save(profile);
  return profile;
}
