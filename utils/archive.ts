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
    const candidates = new Set([key, key.replace(/^(?:edited_|autopilot_)+/, '')]);
    const hits = [...candidates].flatMap(k => byName.get(k) ?? []);
    if (hits.length === 1) selected.add(hits[0]);
    else unresolved++;
  }
  return { selected, unresolved, ambiguous: [...byName.values()].some(list => list.length > 1) };
}
