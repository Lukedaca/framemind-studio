import type { CullingResult, UploadedFile } from '../types';

export type Moment = {
  frames: UploadedFile[];
  ranked: { file: UploadedFile; score: number; action: number }[];
  best: UploadedFile;
  gap: number;
  score: number;
  action: number;
};

// Compare coarse luminance blocks. Camera motion and occlusion also cause change:
// this is an ordering hint, never a reason to reject.
export function motion(a?: number[], b?: number[]) {
  if (a?.length !== 1024 || b?.length !== 1024) return { change: 0, dx: 0, dy: 0 };
  let change = 0, best = Infinity, dx = 0, dy = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    let error = 0;
    for (let row = 4; row < 28; row += 2) for (let col = 4; col < 28; col += 2) {
      const i = row * 32 + col;
      error += Math.abs(a[i] - b[i + 32*y + x]);
    }
    error /= 144;
    if (!x && !y) change = error;
    error += .002 * (Math.abs(x) + Math.abs(y));
    if (error < best) { best = error; dx = x; dy = y; }
  }
  return { change, dx, dy };
}

export type MotionPreference = 'genre' | 'off' | 'action' | 'still';

export function moments(files: UploadedFile[], results: Map<string, CullingResult>, taste = new Map<string, number>(), preference: MotionPreference = 'genre'): Moment[] {
  const result = (f: UploadedFile) => results.get(f.id);
  const time = (f: UploadedFile) => result(f)?.exif?.captureTimeMs;
  const ordered = [...files].sort((a,b) => (time(a) ?? Infinity) - (time(b) ?? Infinity));
  const groups: UploadedFile[][] = [];
  const flows = new Map<string, ReturnType<typeof motion>>();
  for (const f of ordered) {
    const group = groups[groups.length - 1], prev = group?.[group.length-1];
    const a = prev && result(prev), b = result(f);
    const same = a?.duplicateGroupId && a.duplicateGroupId === b?.duplicateGroupId;
    const adjacent = prev && time(prev) != null && time(f) != null && time(f)! - time(prev)! <= 1500;
    if (group && group.length < 48 && (same || adjacent)) {
      const left = a?.metrics.signature?.luma, right = b?.metrics.signature?.luma;
      const flow = motion(left, right);
      if (same || (left?.length === 1024 && right?.length === 1024 && flow.change < .19)) {
        flows.set(f.id, flow); group.push(f); continue;
      }
    }
    groups.push([f]);
  }
  return groups.map(frames => {
    const ranked = frames.map((file, i) => {
      const r = result(file), p = flows.get(file.id), n = flows.get(frames[i+1]?.id);
      const turn = p && n && p.dx*n.dx + p.dy*n.dy < 0;
      const action = Math.min(1, Math.min(p?.change ?? 0, n?.change ?? 0)*5 + (turn ? .35 : 0));
      const normal = r?.genre === 'sport' || r?.intent === 'motion' ? 8 : 0;
      const weight = { genre: normal, off: 0, action: 8, still: -8 }[preference];
      const score = (r?.finalScore ?? 0) + action * weight
        + 12*Math.tanh(taste.get(file.id) ?? 0);
      return { file, action, score };
    }).sort((a,b) => b.score - a.score);
    const winner = ranked[0];
    return { frames, ranked, best: winner.file, action: winner.action, score: winner.score,
      gap: ranked.length > 1 ? winner.score - ranked[1].score : 0 };
  });
}

// First pass covers distinct moments. Second pass fills the requested size.
export function shortlist(groups: Moment[], count: number) {
  const sorted = [...groups].sort((a,b) => b.score - a.score);
  const limit = Math.max(0, Math.floor(count));
  const winners = sorted.slice(0, limit).map(g => g.best);
  if (winners.length === limit) return winners;
  const remaining = sorted.flatMap(g => g.ranked.slice(1)).sort((a,b) => b.score - a.score);
  return winners.concat(remaining.slice(0, limit - winners.length).map(entry => entry.file));
}
