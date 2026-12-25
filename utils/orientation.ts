// Which way is up in a RAW. The camera writes it once, into the container; the JPEG preview
// inside is mostly stored as the sensor lay and without a tag, so the browser cannot turn it.

const TAG = 0x0112;
/** TIFF itself, and the variants used by ORF and RW2. */
const MAGIC = [0x2a, 0x4f52, 0x5352, 0x55];

/** EXIF orientation (1-8) from the first readable TIFF block in the head of a file. */
export function tiffOrientation(head: Uint8Array): number | undefined {
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  for (let start = 0; start + 10 <= head.length; start++) {
    if (head[start] !== head[start + 1] || (head[start] !== 0x49 && head[start] !== 0x4d)) continue;
    const little = head[start] === 0x49;
    if (!MAGIC.includes(view.getUint16(start + 2, little))) continue;
    const directory = start + view.getUint32(start + 4, little);
    if (directory + 2 > head.length) continue;
    const entries = view.getUint16(directory, little);
    for (let k = 0, at = directory + 2; k < entries && at + 12 <= head.length; k++, at += 12) {
      if (view.getUint16(at, little) !== TAG) continue;
      const value = view.getUint16(at + 8, little);
      if (value >= 1 && value <= 8) return value;
    }
  }
  return undefined;
}

/**
 * The turn a decoded preview still needs. `own` is the tag of the JPEG itself, which the
 * browser has already followed. For quarter turns the shape decides: a sensor is wider than
 * tall, so a preview that is still wide has not been turned yet.
 */
export function missingTurn(container: number | undefined, own: number | undefined, width: number, height: number): number {
  if (!container || container === 1) return 1;
  if (container >= 5) return width > height ? container : 1;
  return own === undefined ? container : 1;
}

/** Canvas matrix that draws a `width` × `height` picture upright. Turns 5-8 swap the sides. */
export function turnMatrix(orientation: number, width: number, height: number): [number, number, number, number, number, number] {
  switch (orientation) {
    case 2: return [-1, 0, 0, 1, width, 0];
    case 3: return [-1, 0, 0, -1, width, height];
    case 4: return [1, 0, 0, -1, 0, height];
    case 5: return [0, 1, 1, 0, 0, 0];
    case 6: return [0, 1, -1, 0, height, 0];
    case 7: return [0, -1, -1, 0, height, width];
    case 8: return [0, -1, 1, 0, 0, width];
    default: return [1, 0, 0, 1, 0, 0];
  }
}
