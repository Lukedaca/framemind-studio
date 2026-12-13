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
