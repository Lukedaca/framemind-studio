// Checks in the real interface that repeated frames go, one of every moment stays, and distinct photos are never cut to a quota.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const base = process.env.CULLING_SMOKE_URL ?? 'http://127.0.0.1:3100';
const output = new URL('../output/playwright/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.CULLING_SMOKE_BROWSER ? { executablePath: process.env.CULLING_SMOKE_BROWSER } : {}) });
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } }), errors = [];
let page = await context.newPage();
page.on('pageerror', error => errors.push(error.message));
// A JPEG with the capture time in EXIF, as a camera writes it.
const photo = (name, data, seconds) => {
  const time = Buffer.from(new Date(Date.UTC(2026, 11, 24, 10, 0, seconds)).toISOString().slice(0, 19).replaceAll('-', ':').replace('T', ' ') + '\0', 'latin1');
  const tiff = Buffer.alloc(64); tiff.write('MM', 0, 'latin1'); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); tiff.writeUInt16BE(0x8769, 10); tiff.writeUInt16BE(4, 12); tiff.writeUInt32BE(1, 14); tiff.writeUInt32BE(26, 18);
  tiff.writeUInt16BE(1, 26); tiff.writeUInt16BE(0x9003, 28); tiff.writeUInt16BE(2, 30); tiff.writeUInt32BE(20, 32); tiff.writeUInt32BE(44, 36); time.copy(tiff, 44);
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 2 + 6 + tiff.length, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  return { name, mimeType: 'image/jpeg', buffer: Buffer.concat([head, tiff, Buffer.from(data, 'base64').subarray(2)]) };
};
const rejects = () => page.locator('.glass-panel span.font-mono').nth(2).evaluate(node => Number(node.firstChild.textContent));
try {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor();
  // Five moments ten minutes apart with a different picture each, four slightly changed frames in each.
  const images = await page.evaluate(() => Array.from({ length: 5 }, (_, moment) => Array.from({ length: 4 }, (_, frame) => {
    const canvas = document.createElement('canvas'); canvas.width = 1440; canvas.height = 960;
    const ctx = canvas.getContext('2d'); let seed = moment * 977 + 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `hsl(${random() * 360} 40% ${20 + random() * 60}%)`;
      ctx.fillRect(random() * 1440, random() * 960, 20 + random() * 120, 20 + random() * 120);
    }
    ctx.fillStyle = '#e63'; ctx.fillRect(300 + frame * 150, 400, 130, 260);
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  })).flat());
  const spread = images.map((data, i) => photo(`REPEAT_${i}.jpg`, data, Math.floor(i / 4) * 600 + i % 4));
  await page.locator('input[type=file]').setInputFiles(spread);
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 90000 });
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Sbalit série (jeden reprezentant)' }).uncheck();
  assert.equal(await rejects(), 15, 'One frame of every moment stays');
  assert.equal(await page.locator('.fm-grid-photos').getByText('Opakovaný záběr').count(), 15);
  await page.screenshot({ path: fileURLToPath(new URL('culling-repeats-grid.png', output)) });
  // The same number of photos without repetition: nothing to reject.
  const clean = await browser.newContext({ viewport: { width: 1366, height: 860 } }); page = await clean.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor();
  await page.locator('input[type=file]').setInputFiles([0, 4, 8, 12, 16].map((k, i) => photo(`SINGLE_${i}.jpg`, images[k], i * 600)));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 60000 });
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  assert.equal(await rejects(), 0, 'No quota: distinct photos all stay');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ moments: 5, frames: 20, rejected: 15, distinctRejected: 0 }));
} catch (error) {
  await page.screenshot({ path: fileURLToPath(new URL('culling-repeats-failure.png', output)), fullPage: true });
  console.error(JSON.stringify({ errors })); throw error;
} finally { await browser.close(); }
