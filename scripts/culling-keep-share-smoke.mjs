// Checks in the real interface that the chosen share of the set really stays and that the choice is reversible.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const base = process.env.CULLING_SMOKE_URL ?? 'http://127.0.0.1:3100';
const output = new URL('../output/playwright/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.CULLING_SMOKE_BROWSER ? { executablePath: process.env.CULLING_SMOKE_BROWSER } : {}) });
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } }), page = await context.newPage(), errors = [];
page.on('pageerror', error => errors.push(error.message));
const COUNT = 20;
const rejects = () => page.locator('.glass-panel span.font-mono').nth(2).evaluate(node => Number(node.firstChild.textContent));
try {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor();
  const images = await page.evaluate(count => Array.from({ length: count }, (_, n) => {
    const canvas = document.createElement('canvas'); canvas.width = 1440; canvas.height = 960;
    const ctx = canvas.getContext('2d'); let seed = n + 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `hsl(${random() * 360} 40% ${20 + random() * 60}%)`;
      ctx.fillRect(random() * 1440, random() * 960, 20 + random() * 120, 20 + random() * 120);
    }
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  }), COUNT);
  await page.locator('input[type=file]').setInputFiles(images.map((data, i) => ({ name: `IMG_${1000 + i * 40}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') })));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 90000 });
  const share = page.locator('#culling-keep-share');
  assert.equal(await share.inputValue(), '0.5', 'Half of the set stays by default');
  await page.screenshot({ path: fileURLToPath(new URL('culling-keep-share-focus.png', output)) });
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  const settled = async reject => { await page.waitForFunction(() => !document.querySelector('#culling-keep-share').disabled); assert.equal(await rejects(), reject); };
  await settled(COUNT / 2);
  assert.ok(await page.getByText('Nad zvolený podíl: poblíž zůstává jiný snímek').count() > 0, 'The reason is shown');
  await page.screenshot({ path: fileURLToPath(new URL('culling-keep-share-grid.png', output)) });
  await share.selectOption('0.2'); await settled(COUNT * 0.8);
  await share.selectOption('1'); await settled(0);
  await share.selectOption('0.3'); await settled(COUNT * 0.7);
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('framemind.cullingProfile.v1')).keepShare), 0.3, 'The choice is remembered');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ photos: COUNT, defaultRejected: COUNT / 2, reversible: true, remembered: true }));
} catch (error) {
  await page.screenshot({ path: fileURLToPath(new URL('culling-keep-share-failure.png', output)), fullPage: true });
  console.error(JSON.stringify({ errors })); throw error;
} finally { await browser.close(); }
