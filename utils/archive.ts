/** Reject ambiguous stems, including RAW+JPEG pairs and renamed files. */
export function pairArchive(sources: string[], delivered: string[]) {
  const stem = (name: string) => name.replace(/\.[^.]+$/, '').toLowerCase();
  const byName = new Map<string, number[]>();
  sources.forEach((name, i) => {
    const key = stem(name);
    byName.set(key, [...(byName.get(key) ?? []), i]);
  });
  const selected = new Set<number>();
  let unresolved = 0;
  for (const name of delivered) {
    const key = stem(name);
    // Contact sheets are batch summaries. Never label a similarly named original from one.
    if (/^contact_\d+(?:_\d+)?\.jpe?g$/i.test(name)) {
      if (byName.has(key)) unresolved++;
      continue;
    }
    const candidates = new Set([key]);
    // DeliveryPanel adds a preset or custom prefix before the standard edited_ marker.
    // Check every possible split, including originals whose own stem contains edited_.
    for (const match of key.matchAll(/(?:edited|autopilot)_/g)) {
      const start = match.index!;
      if (start && !/^[\p{L}\p{N} _-]{1,32}_$/u.test(key.slice(0, start))) continue;
      candidates.add(key.slice(start + match[0].length));
    }
    const hits = [...candidates].flatMap(k => byName.get(k) ?? []);
    if (hits.length === 1) selected.add(hits[0]);
    else unresolved++;
  }
  return { selected, unresolved, ambiguous: [...byName.values()].some(list => list.length > 1) };
}

export interface ArchiveShoot<T> { originals: T[]; delivered: T[] }

/**
 * Finished shoots inside one chosen folder: every folder named RAW holds the originals,
 * the folders beside it hold what the photographer delivered. Nothing is guessed about
 * folders without this layout; they are left out.
 */
export function archiveShoots<T extends { name: string; webkitRelativePath: string }>(files: T[], isOriginal: (file: T) => boolean): ArchiveShoot<T>[] {
  const shoots = new Map<string, ArchiveShoot<T>>();
  const place = files.map(file => {
    const parts = file.webkitRelativePath.split('/');
    return { file, folder: parts[parts.length - 2]?.toLowerCase(), root: parts.slice(0, -2).join('/') };
  });
  for (const { file, folder, root } of place) if (folder === 'raw' && isOriginal(file)) {
    const shoot = shoots.get(root) ?? { originals: [], delivered: [] };
    shoot.originals.push(file); shoots.set(root, shoot);
  }
  const seen = new Set<string>();
  for (const { file, folder, root } of place) {
    // The same export often lies in two folders (full size and web); count it once.
    const key = root + '/' + file.name.toLowerCase();
    if (folder === 'raw' || !/\.(jpe?g|png)$/i.test(file.name) || seen.has(key)) continue;
    const shoot = shoots.get(root);
    if (shoot) { seen.add(key); shoot.delivered.push(file); }
  }
  return [...shoots.values()].filter(shoot => shoot.delivered.length);
}
