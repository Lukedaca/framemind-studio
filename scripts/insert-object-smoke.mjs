// Adding an object from one photo to another: outline, placement, layer, undo, reload.
// Synthetic images only; starts its own server.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4196, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin, errors = [];
  browser = await chromium.launch({ executablePath: process.env.STUDIO_CAPTURE_BROWSER || undefined });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (/^https?:/.test(url.protocol) && url.origin !== origin) { errors.push('external request'); return route.abort(); }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin, { waitUntil: 'networkidle' });
  // A: red and white figure on grass. B: empty, darker grass.
  const photos = await page.evaluate(() => [1, 0.6].map((light, index) => {
    const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 }), ctx = c.getContext('2d');
    for (let i = 0; i < 24000; i++) {
      const v = (i * 37 % 40) * light;
      ctx.fillStyle = `rgb(${70 * light + v},${115 * light + v},${45 * light + v})`;
      ctx.fillRect((i * 7919) % 1220 - 10, (i * 104729) % 820 - 10, 12, 9);
    }
    if (!index) { ctx.fillStyle = '#d02a2a'; ctx.fillRect(500, 250, 160, 170); ctx.fillStyle = '#f0f0f2'; ctx.fillRect(500, 420, 160, 130); }
    return c.toDataURL('image/png').split(',')[1];
  }));
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.locator('input[type=file]').first().setInputFiles(photos.map((data, i) => ({ name: 'AB'[i] + '.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor();
  await page.getByRole('button', { name: 'Úpravy 03', exact: true }).click();
  await page.locator('nav.filmstrip').getByRole('button', { name: 'B.png' }).click();
  await page.getByRole('button', { name: 'Retuš 04', exact: true }).click();

  const state = () => page.evaluate(async () => {
    const { projectStorage } = await import('/services/projectStorage.ts');
    const photo = (await projectStorage.load()).workspace?.history.present.state.find(f => f.originalFile.name === 'B.png');
    if (!photo) return null;
    const bitmap = await createImageBitmap(photo.file), c = document.createElement('canvas');
    c.width = bitmap.width; c.height = bitmap.height;
    const ctx = c.getContext('2d'); ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const box = { left: c.width, top: c.height, right: -1, bottom: -1, red: 0, white: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i] > 2 * data[i + 1], white = Math.min(data[i], data[i + 1], data[i + 2]) > 130;
      if (!red && !white) continue;
      if (red) box.red++; else box.white++;
      const x = i / 4 % c.width, y = Math.floor(i / 4 / c.width);
      box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y);
    }
    return { box, size: [c.width, c.height], tools: photo.retouchStack?.layers.map(l => l.op?.tool) ?? [], place: photo.retouchStack?.layers[0]?.op?.place };
  });
  const until = async (check, name) => {
    for (let i = 0; i < 100; i++) { const s = await state(); if (s && check(s)) return s; await page.waitForTimeout(100); }
    throw new Error('Timed out: ' + name);
  };
  // Photo coordinates → screen; the stage shows the photo fitted at 96 %.
  const screen = async (locator, x, y, view = { x: 0, y: 0, width: 1200, height: 800 }) => {
    const q = await locator.boundingBox(), k = Math.min(q.width / view.width, q.height / view.height) * 0.96;
    return [q.x + (q.width - view.width * k) / 2 + (x - view.x) * k, q.y + (q.height - view.height * k) / 2 + (y - view.y) * k];
  };
  const drag = async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 5 }); await page.mouse.up(); };

  await page.getByRole('radio', { name: 'Přidat', exact: true }).click();
  await page.locator('.insert-sources').getByRole('radio', { name: 'A.png' }).click();
  // The stage still reads "frame" for the previous photo until loading of the new one starts.
  await page.waitForTimeout(500);
  await page.locator('[data-testid=object-picker][data-stage=frame]').waitFor();
  const picker = page.getByTestId('object-picker');
  await drag(await screen(picker, 490, 240), await screen(picker, 670, 560));
  await page.locator('[data-testid=object-picker][data-stage=ready]').waitFor();
  await page.getByRole('button', { name: 'Použít objekt', exact: true }).click();
  await page.getByRole('button', { name: 'Vložit do fotky', exact: true }).waitFor();
  assert.deepEqual((await until(s => s.tools.length === 0, 'untouched')).box.red, 0, 'Placing must not change the photo yet');
  const stage = page.getByTestId('retouch-mask');
  await drag(await screen(stage, 580, 400), await screen(stage, 880, 440));
  await page.getByRole('button', { name: 'Vložit do fotky', exact: true }).click();

  const added = await until(s => s.tools.length === 1, 'insert');
  console.log(JSON.stringify(added));
  assert.deepEqual(added.tools, ['insert']);
  assert.deepEqual(added.size, [1200, 800]);
  for (const [side, expected] of Object.entries({ left: 800, right: 960, top: 290, bottom: 590 })) assert.ok(Math.abs(added.box[side] - expected) <= 8, `${side}: ${added.box[side]}`);
  assert.ok(added.box.red > 160 * 170 * 0.9 && added.box.white > 160 * 130 * 0.85, 'Both colours of the object must be there');

  await page.getByRole('button', { name: 'Vrátit poslední krok (Ctrl+Z)', exact: true }).click();
  assert.equal((await until(s => s.tools.length === 0, 'undo')).box.red, 0);
  await page.getByRole('button', { name: 'Ctrl+Shift+Z', exact: true }).click();
  await until(s => s.tools.length === 1, 'redo');
  await page.getByText('Uloženo lokálně', { exact: true }).waitFor();
  await page.reload({ waitUntil: 'networkidle' });
  assert.deepEqual((await until(s => s.tools.length === 1, 'reload')).box, added.box, 'The layer must survive a restart');
  assert.deepEqual(errors, []);
  console.log('Insert object smoke passed');
} finally {
  await browser?.close();
  await server.close();
}
