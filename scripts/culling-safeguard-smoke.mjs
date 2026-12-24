// Learning from a folder of finished shoots and the rejection limit in the application.
// Usage: node scripts/culling-safeguard-smoke.mjs <archive folder> [screenshot path]
// The folder needs at least two shoots (<shoot>/RAW and <shoot>/<delivered>). Photos are only read.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { stat, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const [archive, shot] = process.argv.slice(2);
assert.ok(archive, 'Usage: node scripts/culling-safeguard-smoke.mjs <archive folder> [screenshot path]');
const base = process.env.CULLING_SMOKE_URL ?? 'http://127.0.0.1:3100', KEY = 'framemind.cullingProfile.v1';
const state = async () => JSON.stringify(await Promise.all((await readdir(archive, { recursive: true })).sort().map(async n => { const s = await stat(join(archive, n)); return [n, s.size, s.mtimeMs]; })));
const before = await state(), browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [];
  page.setDefaultTimeout(60_000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin || !/^http/.test(route.request().url()) ? route.continue() : route.abort());
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Import 01', exact: true }).click();
  await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor(); // the start page has its own file input
  // Two frames of one series: a small figure moves, the scene stays.
  const images = await page.evaluate(() => [300, 420].map(at => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d');
    x.fillStyle = '#ddd'; x.fillRect(0, 0, 1600, 1200); x.fillStyle = '#333';
    for (let i = 0; i < 1600; i += 100) for (let j = 0; j < 1200; j += 100) if ((i + j) % 200) x.fillRect(i, j, 100, 100);
    x.fillStyle = '#c63'; x.fillRect(at, 500, 60, 160);
    return c.toDataURL('image/png').split(',')[1];
  }));
  await page.locator('input[type=file]').first().setInputFiles(images.map((image, n) => ({ name: `LIMIT_${n}.png`, mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })));
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor();
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  // One frame per series is the photographer's choice: off at first and reversible.
  const single = page.getByRole('checkbox', { name: /Ze série nechat jeden snímek/ });
  const extras = page.locator('.fm-grid-photos').getByText('Ze série zůstává jiný snímek'), idle = () => page.waitForFunction(() => !document.querySelector('#culling-genre').disabled);
  await page.getByRole('checkbox', { name: 'Sbalit série (jeden reprezentant)' }).uncheck();
  assert.equal(await single.isChecked(), false); assert.equal(await extras.count(), 0);
  await single.check(); await extras.first().waitFor(); assert.equal(await extras.count(), 1);
  assert.ok(await page.locator('.fm-grid-photos').getByText('Další snímek série').isVisible());
  if (shot) await page.screenshot({ path: shot.replace(/(\.\w+)$/, '-series$1') });
  await single.uncheck(); await extras.first().waitFor({ state: 'detached' }); await idle();
  const guard = page.getByTestId('culling-guard'), limit = guard.locator('select');
  await guard.waitFor();
  assert.match(await guard.innerText(), /obecné nastavení/); assert.equal(await limit.isDisabled(), true);
  await page.getByTestId('culling-eye').locator('summary').click();
  const panel = page.getByTestId('culling-eye'), learn = page.getByTestId('culling-archive');
  const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '{}'), KEY);
  // Stopped inside the first shoot: nothing half-measured may count.
  await learn.setInputFiles(archive);
  await panel.getByRole('status').waitFor();
  await panel.getByRole('button', { name: 'Zastavit' }).click();
  await panel.getByRole('status').waitFor({ state: 'detached' });
  assert.equal(Object.keys((await stored()).evidence ?? {}).length, 0, 'A stopped shoot must not be learned');
  await learn.setInputFiles(archive);
  await panel.getByRole('status').waitFor();
  await panel.getByRole('status').waitFor({ state: 'detached', timeout: 120_000 });
  const learned = Object.values((await stored()).evidence)[0];
  assert.ok(learned.shoots >= 2 && learned.delivered > 0 && learned.others > 0, JSON.stringify(learned));
  assert.match(await guard.innerText(), /potřeba aspoň 100 vydaných/);
  assert.equal(/\.(cr2|jpe?g)|[\\/]/i.test(JSON.stringify(await stored())), false, 'The profile must hold no file names');
  // The same archive again teaches nothing new.
  await learn.setInputFiles(archive); await page.getByText(/Nic nového k učení/).first().waitFor();
  assert.equal(Object.values((await stored()).evidence)[0].shoots, learned.shoots);
  // A larger archive (the learned counts multiplied) turns the limit on.
  await page.evaluate(k => { const p = JSON.parse(localStorage.getItem(k)), e = Object.values(p.evidence)[0];
    e.delivered = 300; e.others = 900; e.shoots = 12; for (const t of Object.keys(e.deliveredAbove)) { e.deliveredAbove[t] = e.deliveredAbove[t].map((_, i) => Math.max(0, 9 - i)); e.othersAbove[t] = e.othersAbove[t].map((_, i) => Math.max(0, 60 - i)); }
    localStorage.setItem(k, JSON.stringify(p)); }, KEY);
  await page.reload({ waitUntil: 'networkidle' });
  const again = page.getByRole('button', { name: 'Celá sada', exact: true });
  if (!await again.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Import 01', exact: true }).click();
    await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor(); // the start page has its own file input
    await page.locator('input[type=file]').first().setInputFiles(images.map((image, n) => ({ name: `AGAIN_${n}.png`, mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })));
  }
  await again.click();
  await page.getByText(/z toho 3 z 300 vydaných/).waitFor();
  assert.ok(await page.getByRole('radio', { name: 'Auto · podle archivu' }).isVisible());
  await limit.selectOption('0.02'); await page.getByText(/z toho 6 z 300 vydaných/).waitFor();
  assert.equal((await stored()).lossLimit, 0.02);
  if (shot) await page.screenshot({ path: shot });
  await page.getByRole('radio', { name: 'Vyvážený' }).click(); await guard.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []); assert.equal(await state(), before, 'The archive must stay untouched');
  console.log('culling safeguard smoke passed', JSON.stringify({ shoots: learned.shoots, delivered: learned.delivered, others: learned.others }));
} finally { await browser.close(); }
