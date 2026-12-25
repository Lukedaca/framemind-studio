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
  // A rejected repeat is shown next to the frame that stays; P swaps them, in the queue and at 1:1.
  const queue = page.getByRole('navigation', { name: 'Fronta fotek' });
  const labels = async () => Object.fromEntries((await queue.locator('button').evaluateAll(all => all.map(b => b.getAttribute('aria-label').split(', ')))));
  await page.getByRole('button', { name: 'Fotka po fotce', exact: true }).click();
  const before = await labels(), out = Object.keys(before).find(name => before[name] === 'Vyřadit');
  await queue.locator(`button[aria-label^="${out},"]`).click();
  const stays = await page.getByTestId('culling-pair-stays').locator('img').getAttribute('alt');
  assert.equal(before[stays], 'Ponechat'); assert.ok(await page.getByText(`Opakuje stejný okamžik jako ${stays}`).isVisible());
  await page.screenshot({ path: fileURLToPath(new URL('culling-repeats-pair.png', output)) });
  await page.keyboard.press('p');
  await queue.locator(`button[aria-label="${out}, Ponechat"]`).waitFor();
  const after = await labels(), moment = name => Math.floor(Number(/\d+/.exec(name)) / 4);
  assert.equal(after[stays], 'Vyřadit');
  assert.equal(Object.keys(after).filter(name => moment(name) === moment(out) && after[name] !== 'Vyřadit').length, 1, 'One frame of the swapped moment stays');
  for (const name of Object.keys(before)) if (moment(name) !== moment(out)) assert.equal(after[name], before[name], 'Other moments stay as they were');
  await queue.locator(`button[aria-label^="${stays},"]`).click(); await page.keyboard.press('z');
  await page.getByTestId('culling-compare-panel').nth(1).waitFor(); assert.equal(await page.getByTestId('culling-compare-panel').count(), 2);
  await page.keyboard.press('p'); await page.keyboard.press('Escape');
  await queue.locator(`button[aria-label="${stays}, Ponechat"]`).waitFor(); assert.deepEqual(await labels(), before, 'The second swap returns the choice');
  // Rejecting the frame that stands for a moment brings another frame of that moment back.
  await queue.locator(`button[aria-label^="${stays},"]`).click(); await page.keyboard.press('x');
  await queue.locator(`button[aria-label="${stays}, Vyřadit"]`).waitFor(); const released = await labels();
  assert.equal(Object.keys(released).filter(name => moment(name) === moment(stays) && released[name] !== 'Vyřadit').length, 1, 'A moment never disappears by accident');
  // Exported photos without a capture time: the same moments, found by picture and file number.
  const bare = await browser.newContext({ viewport: { width: 1366, height: 860 } }); page = await bare.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor();
  await page.locator('input[type=file]').setInputFiles(images.map((data, i) => ({ name: `IMG_${9990 + i > 9999 ? String(i - 9).padStart(4, '0') : 9990 + i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') })));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 90000 });
  assert.ok(await page.getByRole('note').getByText('Fotky bez času pořízení: 20').isVisible());
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  const untimed = await rejects(); assert.ok(untimed >= 12 && untimed <= 15, `Repeats without a capture time: ${untimed}`);
  await bare.close();
  // The same number of photos without repetition: nothing to reject.
  const clean = await browser.newContext({ viewport: { width: 1366, height: 860 } }); page = await clean.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor();
  await page.locator('input[type=file]').setInputFiles([0, 4, 8, 12, 16].map((k, i) => photo(`SINGLE_${i}.jpg`, images[k], i * 600)));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 60000 });
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  assert.equal(await rejects(), 0, 'No quota: distinct photos all stay');
  // One photo that kills the measuring worker every time: the rest of the set is still measured.
  const crash = await browser.newContext({ viewport: { width: 1366, height: 860 } }); page = await crash.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { window.Worker = class extends Worker {
    postMessage(message, ...rest) {
      if (message?.file?.name === 'SINGLE_1.jpg') { window.crashes = (window.crashes ?? 0) + 1; setTimeout(() => this.dispatchEvent(new ErrorEvent('error', { message: 'crash' }))); } else super.postMessage(message, ...rest);
    }
  }; });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor();
  await page.locator('input[type=file]').setInputFiles([0, 4, 8, 12, 16].map((k, i) => photo(`SINGLE_${i}.jpg`, images[k], i * 600)));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 60000 });
  const survived = await page.getByRole('navigation', { name: 'Fronta fotek' }).locator('button').evaluateAll(all => all.map(b => b.getAttribute('aria-label')));
  assert.equal(await page.evaluate(() => window.crashes), 2, 'The photo is tried twice');
  assert.deepEqual(survived.filter(label => !label.endsWith('Ponechat')), ['SINGLE_1.jpg, Kontrola'], 'A crash costs only its own photo');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ moments: 5, frames: 20, rejected: 15, untimedRejected: untimed, distinctRejected: 0 }));
} catch (error) {
  await page.screenshot({ path: fileURLToPath(new URL('culling-repeats-failure.png', output)), fullPage: true });
  console.error(JSON.stringify({ errors })); throw error;
} finally { await browser.close(); }
