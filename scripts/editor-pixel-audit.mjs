// Local, synthetic diagnostic. No user files, screenshots or saved projects.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4193, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.STUDIO_CAPTURE_BROWSER || undefined });
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.continue();
  });
  await page.goto(origin);
  const report = await page.evaluate(async () => {
    const { EditorPreviewRenderer } = await import('/utils/editorPreview.ts');
    const { INITIAL_EDITS } = await import('/utils/editorHistory.ts');
    const { applyEditsAndExport, normalizeImageFile } = await import('/utils/imageProcessor.ts');
    const { grade } = await import('/utils/darkroom.ts');
    const renderer = new EditorPreviewRenderer();
    const canvas = document.createElement('canvas');
    canvas.width = 3200;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    // Fine stripes expose the order of resampling and spatial filtering.
    for (let x = 0; x < canvas.width; x += 2) {
      ctx.fillStyle = x % 4 ? '#bcbcbc' : '#444444';
      ctx.fillRect(x, 0, 2, canvas.height);
    }
    const transparent = new OffscreenCanvas(1, 1);
    transparent.getContext('2d').clearRect(0, 0, 1, 1);
    const file = new File([await transparent.convertToBlob()], 'alpha.png', { type: 'image/png' });
    const normalized = await normalizeImageFile(file);
    const png = await new Promise((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Fixture encoding failed'))));
    const source = new File([png], 'stripes.png', { type: 'image/png' });
    const url = URL.createObjectURL(source);
    async function pixels(blob, scale = 1) {
      const bitmap = await createImageBitmap(blob);
      try {
        const c = new OffscreenCanvas(bitmap.width * scale, bitmap.height * scale);
        const context = c.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, c.width, c.height);
        return context.getImageData(0, 0, c.width, c.height);
      } finally { bitmap.close(); }
    }
    function delta(a, b) {
      if (a.width !== b.width || a.height !== b.height) throw Error('Size mismatch');
      let sum = 0, max = 0;
      for (let i = 0; i < a.data.length; i++) {
        if (i % 4 === 3) continue;
        const d = Math.abs(a.data[i] - b.data[i]);
        sum += d;
        max = Math.max(max, d);
      }
      return { max, mean: sum / (3 * a.width * a.height) };
    }
    try {
      const comparisons = {};
      for (const [name, patch] of Object.entries({
        neutral: {}, tone: { brightness: 12, darkroom: { mid: 10 } },
        detail: { sharpness: 25 }, smooth: { noiseReduction: 60 },
      })) {
        const edits = { ...INITIAL_EDITS, ...patch };
        const preview = await pixels(await renderer.render(source, 'stripes', edits));
        const output = scale => applyEditsAndExport(url, edits, { scale, format: 'png', quality: 100 });
        comparisons[name] = {
          sameSize: delta(preview, await pixels(await output(0.5))),
          fullThenResize: delta(preview, await pixels(await output(1), 0.5)),
        };
      }
      const red = new Uint8ClampedArray([32, 0, 0, 255]);
      grade(red, 1, 1, { band: 0, light: -50 });
      const blue = new Uint8ClampedArray([0, 0, 200, 255]);
      grade(blue, 1, 1, { band: 4, light: -50 });
      const alphaUrl = URL.createObjectURL(normalized);
      const flat = async format => (await pixels(await applyEditsAndExport(alphaUrl, INITIAL_EDITS, { scale: 1, format, quality: 100 }))).data;
      const exportedAlpha = { png: (await flat('png'))[3], jpeg: Array.from(await flat('jpeg')) };
      URL.revokeObjectURL(alphaUrl);
      return {
        worker: Boolean(renderer.worker), comparisons,
        normalizedType: normalized.type, normalizedAlpha: (await pixels(normalized)).data[3],
        darkenedRed: Array.from(red), darkenedBlue: Array.from(blue), exportedAlpha,
      };
    } finally {
      renderer.dispose();
      URL.revokeObjectURL(url);
    }
  });
  console.log(JSON.stringify({ chromium: browser.version(), ...report }, null, 2));
  assert.equal(report.worker, true, 'Worker fallback would invalidate the comparison');
  assert.equal(report.normalizedType, 'image/png');
  assert.equal(report.normalizedAlpha, 0, 'Import must keep transparency');
  assert.equal(report.exportedAlpha.png, 0, 'PNG export must keep transparency');
  assert.deepEqual(report.exportedAlpha.jpeg, [255, 255, 255, 255], 'JPEG export uses a white backing');
  assert.deepEqual(report.darkenedRed, [2, 0, 0, 255]);
  assert.deepEqual(report.darkenedBlue, [0, 0, 170, 255]);
  for (const [name, result] of Object.entries(report.comparisons)) {
    assert.equal(result.sameSize.max, 0, name + ' preview and equal-size PNG differ');
  }
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
