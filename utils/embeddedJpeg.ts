// Finds the full-size JPEG that a RAW file carries, without reading the RAW itself.
// Most RAW formats are TIFF containers; their directories say where each picture lies,
// so only the directories and that one JPEG are read. Nothing here depends on a brand:
// a file that is not such a container, or whose preview may not be the largest one, gives null.

const WIDTH = 0x0100, HEIGHT = 0x0101, STRIP = 0x0111, STRIP_BYTES = 0x0117, SUB = 0x014a, JPEG = 0x0201, JPEG_BYTES = 0x0202;
const BYTES: Record<number, number> = { 3: 2, 4: 4, 13: 4 }; // SHORT, LONG, IFD
const MAX_DIRECTORIES = 32, HEAD = 65_536, MIN_PIXELS = 4_000_000;

export interface EmbeddedJpeg { blob: Blob; width: number; height: number }

/** Size of a picture a browser can decode; null for lossless RAW data in the same format. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker >= 0xc0 && marker <= 0xc2) return { height: bytes[i + 5] << 8 | bytes[i + 6], width: bytes[i + 7] << 8 | bytes[i + 8] };
    if (marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return null;
    if (marker === 0xd9 || marker === 0xda) return null;
    i += 2 + (bytes[i + 2] << 8 | bytes[i + 3]);
  }
  return null;
}

export async function embeddedJpeg(file: Blob): Promise<EmbeddedJpeg | null> {
  const read = async (start: number, length: number) => new Uint8Array(await file.slice(start, start + length).arrayBuffer());
  const head = await read(0, HEAD);
  const little = head[0] === 0x49 && head[1] === 0x49;
  if (head.length < 16 || (!little && !(head[0] === 0x4d && head[1] === 0x4d))) return null;
  /** The directories usually lie at the start; anything further away is read separately. */
  const view = async (start: number, length: number) => {
    const bytes = start + length <= head.length ? head.subarray(start, start + length) : await read(start, length);
    return bytes.length === length ? new DataView(bytes.buffer, bytes.byteOffset, length) : null;
  };
  const queue = [new DataView(head.buffer).getUint32(4, little)], seen = new Set<number>();
  const places: { start: number; length: number }[] = [];
  let largest = 0;
  while (queue.length && seen.size < MAX_DIRECTORIES) {
    const at = queue.shift()!;
    if (at < 8 || at + 6 > file.size || seen.has(at)) continue;
    seen.add(at);
    const count = (await view(at, 2))?.getUint16(0, little) ?? 0;
    const entries = count && count <= 1024 ? await view(at + 2, count * 12 + 4) : null;
    if (!entries) continue;
    const tags = new Map<number, number[]>();
    for (let e = 0; e < count * 12; e += 12) {
      const tag = entries.getUint16(e, little), size = BYTES[entries.getUint16(e + 2, little)], n = entries.getUint32(e + 4, little);
      if (!size || !n || n > MAX_DIRECTORIES || ![WIDTH, HEIGHT, STRIP, STRIP_BYTES, SUB, JPEG, JPEG_BYTES].includes(tag)) continue;
      const values = n * size <= 4 ? new DataView(entries.buffer, entries.byteOffset + e + 8, 4) : await view(entries.getUint32(e + 8, little), n * size);
      if (values) tags.set(tag, Array.from({ length: n }, (_, i) => size === 2 ? values.getUint16(i * 2, little) : values.getUint32(i * 4, little)));
    }
    largest = Math.max(largest, tags.get(WIDTH)?.[0] ?? 0, tags.get(HEIGHT)?.[0] ?? 0);
    for (const [start, length] of [[JPEG, JPEG_BYTES], [STRIP, STRIP_BYTES]]) {
      const from = tags.get(start), bytes = tags.get(length);
      if (from?.length === 1 && bytes?.length === 1 && from[0] + bytes[0] <= file.size) places.push({ start: from[0], length: bytes[0] });
    }
    queue.push(...tags.get(SUB) ?? [], entries.getUint32(count * 12, little));
  }
  let best: (typeof places)[number] & { width: number; height: number } | undefined;
  for (const place of places) {
    const size = place.length > 1000 ? jpegSize(await read(place.start, Math.min(HEAD, place.length))) : null;
    if (size && (!best || size.width * size.height > best.width * best.height)) best = { ...place, ...size };
  }
  // A smaller picture than the photo may have a larger one hidden in a private block.
  if (!best || best.width * best.height < MIN_PIXELS || Math.max(best.width, best.height) < largest * 0.9) return null;
  return { blob: file.slice(best.start, best.start + best.length, 'image/jpeg'), width: best.width, height: best.height };
}
