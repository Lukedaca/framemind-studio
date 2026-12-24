// Retouching and crop must survive a new RAW development.
// Synthetic part always runs. Optional local RAW: node scripts/raw-redevelop-smoke.mjs <file.CR2>
// The RAW is only read; its path is never logged.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const raw = process.argv[2];
const digest = async () => createHash('sha256').update(await readFile(raw)).digest('hex');
const server = await createServer({ server: { host: '127.0.0.1', port: 4195, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin, errors = [];
  browser = await chromium.launch({ executablePath: process.env.STUDIO_CAPTURE_BROWSER || undefined });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (/^https?:/.test(url.protocol) && url.origin !== origin) { errors.push('external request'); return route.abort(); }
    if (url.pathname === '/blank') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.continue();
  });
  const blank = await context.newPage();
  await blank.goto(origin + '/blank');
  const report = await blank.evaluate(async () => {
    const { replayRetouch } = await import('/services/redevelop.ts');
    const { inpaintRegion } = await import('/services/localInpaint.ts');
    const { sampleRetouch } = await import('/services/sampleRetouch.ts');
    const { takeObject, loadSprite, renderInsert } = await import('/services/insertObject.ts');
    const { storePatch, storeMask, withOp, flatten } = await import('/services/retouchStack.ts');
    const { IDENTITY } = await import('/utils/registerImage.ts');
    const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    const file = (canvas, name) => new Promise(done => canvas.toBlob(b => done(new File([b], name, { type: 'image/png' }))));
    const pixels = async blob => {
      const bitmap = await createImageBitmap(blob), c = make(bitmap.width, bitmap.height), ctx = c.getContext('2d');
      ctx.drawImage(bitmap, 0, 0); bitmap.close();
      return ctx.getImageData(0, 0, c.width, c.height);
    };
    // Same scene twice: the camera frame, and a brighter development with a wider border.
    const draw = (ctx, lift) => {
      for (let i = 0; i < 700; i++) {
        const v = 60 + (i * 37) % 90 + lift;
        ctx.fillStyle = `rgb(${v},${v + 10},${v - 20})`;
        ctx.fillRect((i * 97) % 640 - 20, (i * 61) % 440 - 20, 24, 18);
      }
    };
    const camera = make(600, 400), developed = make(620, 408);
    draw(camera.getContext('2d'), 0);
    const wide = developed.getContext('2d');
    draw(wide, 40); wide.setTransform(1, 0, 0, 1, 10, 4); draw(wide, 40);
    const base = await file(camera, 'camera.png'), next = await file(developed, 'developed.png');
    const work = make(600, 400), ctx = work.getContext('2d');
    ctx.drawImage(camera, 0, 0);
    const dot = (x, y, r) => { const m = make(600, 400), c = m.getContext('2d'); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); return m; };
    const layers = [], size = { width: 600, height: 400 };
    const add = async (patch, mask, op) => {
      layers.push(await withOp(storePatch(patch.layer, patch.x, patch.y), storeMask(mask), op, size));
      ctx.drawImage(patch.layer, patch.x, patch.y);
    };
    const fill = dot(300, 200, 22), fillOp = { tool: 'fill', hardness: 0.85, strength: 1, context: 'auto', harmonize: true };
    await add(await inpaintRegion(work, fill, fillOp), fill, fillOp);
    const clone = dot(420, 120, 14), stroke = { source: { x: 480, y: 160 }, target: { x: 420, y: 120 } };
    await add(sampleRetouch(work, clone, stroke, false, 1), clone, { tool: 'sample', stroke, heal: false, strength: 1, perspective: 0 });
    layers[1].opacity = 50;
    // An added object keeps its pixels and moves with the photo.
    const donor = make(300, 300), d = donor.getContext('2d');
    d.fillStyle = '#50783c'; d.fillRect(0, 0, 300, 300); d.fillStyle = '#d22828'; d.fillRect(120, 90, 60, 80);
    const chosen = make(300, 300); chosen.getContext('2d').fillRect(120, 90, 60, 80);
    const sprite = await takeObject(donor, chosen, { x: 0, y: 0, width: 300, height: 300 }, 'donor');
    const insertOp = { tool: 'insert', sprite, strength: 1, place: { x: 120, y: 280, scale: 1, rotation: 0, flip: false, match: 0, brightness: 0, shadow: 1 } };
    await add(renderInsert(work, await loadSprite(sprite), insertOp.place), make(1, 1), insertOp);
    const options = { isCancelled: () => false, onProgress() {} };
    const max = (a, b) => a.data.reduce((worst, v, i) => Math.max(worst, Math.abs(v - b.data[i])), 0);
    const before = await pixels(await flatten(base, layers));
    const same = await replayRetouch(base, layers, IDENTITY, options);
    const moved = await replayRetouch(next, layers, { scale: 1, dx: 10, dy: 4 }, options);
    const a = await pixels(moved.file), b = await pixels(next);
    let outside = 0, inside = 0;
    for (let y = 0; y < 408; y++) for (let x = 0; x < 620; x++) {
      const i = (y * 620 + x) * 4, changed = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]);
      const near = Math.hypot(x - 310, y - 204) < 34 || Math.hypot(x - 430, y - 124) < 20 || (x > 70 && x < 200 && y > 200 && y < 350);
      if (changed) { if (near) inside++; else outside++; }
    }
    // The clone must hold the new development's colours, not the old ones.
    const at = (image, x, y) => image.data[(y * image.width + x) * 4];
    const legacy = { ...layers[1], op: undefined };
    const kept = await replayRetouch(base, [legacy], IDENTITY, options);
    const refused = await replayRetouch(next, [legacy], { scale: 1, dx: 10, dy: 4 }, options).then(() => 'accepted', e => e.message);
    const stopped = await replayRetouch(base, layers, IDENTITY, { ...options, isCancelled: () => true }).then(() => 'finished', e => e.name);
    return {
      identical: max(before, await pixels(same.file)), inside, outside,
      cloneError: Math.abs(at(a, 430, 124) - (at(b, 490, 164) + at(b, 430, 124)) / 2),
      opacity: moved.layers.map(l => l.opacity), size: moved.layers.map(l => [l.op.width, l.op.height]),
      place: moved.layers[2].op.place, object: [...a.data.slice((275 * 620 + 130) * 4, (275 * 620 + 130) * 4 + 3)],
      stroke: moved.layers[1].op.stroke, legacyKept: kept.layers[0].patch === legacy.patch, refused, stopped,
    };
  });
  console.log(JSON.stringify(report));
  assert.equal(report.identical, 0, 'Replay on the same development must reproduce the pixels');
  assert.ok(report.inside > 200); assert.equal(report.outside, 0, 'Only retouched places may differ');
  assert.ok(report.cloneError <= 1);
  assert.deepEqual(report.opacity, [100, 50, 100]);
  assert.deepEqual(report.size, [[620, 408], [620, 408], [620, 408]]);
  assert.deepEqual(report.stroke, { source: { x: 490, y: 164 }, target: { x: 430, y: 124 } });
  assert.deepEqual([report.place.x, report.place.y, report.place.scale], [130, 284, 1]);
  assert.ok(report.object.every((v, i) => Math.abs(v - [210, 40, 40][i]) <= 3), 'The added object keeps its own pixels');
  assert.ok(report.legacyKept);
  assert.equal(report.refused, 'RETOUCH_NOT_REPLAYABLE');
  assert.equal(report.stopped, 'AbortError');
  await blank.close();

  if (raw) {
    const original = await digest();
    let page = await context.newPage();
    const dialogs = [];
    const watch = p => {
      p.setDefaultTimeout(30000);
      p.on('pageerror', e => errors.push(e.message));
      p.on('dialog', d => { dialogs.push(d.message()); return d.accept(); });
    };
    watch(page);
    const stored = p => p.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('framemind-studio-projects-v2');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const get = open.result.transaction('metadata').objectStore('metadata').get('crm');
        get.onsuccess = () => {
          open.result.close();
          const history = get.result?.workspace?.history, photo = history?.present.state[0];
          resolve({ past: history?.past.length, ev: photo?.rawRecipe?.ev, crop: photo?.edits?.cropRect, file: photo?.fileKey,
            layers: photo?.retouchStack?.layers.map(l => ({ x: l.x, y: l.y, opacity: l.opacity, tool: l.op?.tool, width: l.op?.width })) });
        };
        get.onerror = () => reject(get.error);
      };
    }));
    const until = async (p, check, label) => {
      for (let i = 0; i < 300; i++) { const s = await stored(p); if (check(s)) return s; await p.waitForTimeout(200); }
      throw Error('Timed out: ' + label + ' ' + JSON.stringify(await stored(p)));
    };
    await page.goto(origin);
    await page.getByRole('button', { name: 'Import 01', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles(raw);
    await page.getByRole('button', { name: 'Převést jen do aplikace', exact: true }).click();
    await page.getByText('RAW · JPEG', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Retuš 04', exact: true }).click();
    await page.getByRole('radio', { name: 'Klonovat', exact: true }).or(page.getByRole('button', { name: 'Klonovat', exact: true })).first().click();
    const mask = page.getByTestId('retouch-mask');
    await mask.waitFor();
    await page.waitForFunction(() => {
      const c = document.querySelector('[data-testid=retouch-photo]');
      return c?.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] === 255;
    });
    const box = await mask.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.keyboard.down('Alt'); await page.mouse.click(x - 90, y); await page.keyboard.up('Alt');
    await page.mouse.click(x, y);
    await until(page, s => s.layers?.length === 1, 'clone');
    await page.getByRole('radio', { name: 'Štětec', exact: true }).or(page.getByRole('button', { name: 'Štětec', exact: true })).first().click();
    await page.mouse.click(x + 60, y + 40);
    const retouched = await until(page, s => s.layers?.length === 2, 'fill');
    assert.deepEqual(retouched.layers.map(l => l.tool), ['sample', 'fill']);

    const develop = async (label, presses) => {
      await page.getByRole('button', { name: 'Úpravy 03', exact: true }).click();
      const summary = page.getByText(label, { exact: true });
      // The panel remembers open sections, so only a closed one is clicked.
      if (!await summary.evaluate(el => el.closest('details').open)) await summary.click();
      const slider = page.locator('.adjust details[open] input[type=range]').first();
      for (let i = 0; i < presses; i++) await slider.press('ArrowRight');
      await page.getByRole('button', { name: /Vyvolat z originálu/ }).click();
    };
    await develop('RAW · JPEG', 0);
    const first = await until(page, s => s.ev === 0, 'first development');
    console.log('JPEG -> RAW', JSON.stringify({ before: retouched.layers, after: first.layers }));
    assert.deepEqual(first.layers.map(l => l.tool), ['sample', 'fill']);
    assert.equal(first.past, retouched.past + 1, 'One history step');
    await develop('RAW · sRGB', 5);
    const second = await until(page, s => s.ev > 0, 'second development');
    assert.deepEqual(second.layers, first.layers, 'Same geometry keeps every layer in place');
    assert.notEqual(second.file, first.file);
    await page.keyboard.press('Control+z');
    const undone = await until(page, s => s.ev === 0, 'undo');
    assert.equal(undone.file, first.file);
    assert.deepEqual(undone.layers, first.layers);
    await page.keyboard.press('Control+y');
    assert.equal((await until(page, s => s.ev > 0, 'redo')).file, second.file);
    await page.close();
    page = await context.newPage(); watch(page);
    await page.goto(origin);
    const restarted = await until(page, s => s.ev > 0, 'restart');
    assert.deepEqual(restarted.layers, second.layers);
    assert.deepEqual(dialogs, [], 'Nothing was lost, so nothing to confirm');
    assert.equal(await digest(), original);
    console.log('Clone and fill survived two developments, undo, redo and restart. Original SHA-256 unchanged');
  }
  assert.deepEqual(errors, []);
  console.log('RAW REDEVELOP OK');
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
