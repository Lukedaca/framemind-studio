/** 3×3 range filter. Separate luminance from chroma, keep hard edges and skip transparent neighbours.
 * Three rows suffice even when the image is written back in place. */
export function denoise(data: Uint8ClampedArray | Float32Array, width: number, height: number, luma = 0, chroma = 0) {
  if (!luma && !chroma) return;
  const stride = 4 * width;
  const rows = new Float32Array(stride * 3);
  rows.set(data.subarray(0, stride));
  for (let y = 0; y < height; y++) {
    if (y + 1 < height) rows.set(data.subarray((y + 1) * stride, (y + 2) * stride), ((y + 1) % 3) * stride);
    for (let x = 0; x < width; x++) {
      const i = y * stride + x * 4;
      if (!data[i + 3]) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      let weight = 1, dr = 0, dg = 0, db = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
        const base = (v % 3) * stride;
        for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
          const j = base + u * 4;
          if ((v === y && u === x) || !rows[j + 3]) continue;
          const a = rows[j] - r, c = rows[j + 1] - g, d = rows[j + 2] - b;
          const light = .2126 * a + .7152 * c + .0722 * d;
          const w = Math.max(0, 1 - light * light / 1600 - ((a-c)**2 + (d-c)**2) / 14400);
          weight += w;
          dr += w * a; dg += w * c; db += w * d;
        }
      }
      const lift = (.2126 * dr + .7152 * dg + .0722 * db) * (luma - chroma) / (100 * weight);
      const colour = chroma / (100 * weight);
      data[i] = r + lift + dr * colour;
      data[i + 1] = g + lift + dg * colour;
      data[i + 2] = b + lift + db * colour;
    }
  }
}
