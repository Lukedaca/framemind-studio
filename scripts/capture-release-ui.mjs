// Release screenshots use an isolated browser profile and already-public demo assets.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const output = new URL('../output/playwright/release-ui/', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const prefix = `studio-v${version.replaceAll('.', '')}-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`;
await mkdir(output, { recursive: true });
const base = 'http://127.0.0.1:3101';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-desktop', '--host', '127.0.0.1', '--port', '3101', '--strictPort'], { stdio: 'ignore', windowsHide: true });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.ok(ready, 'Screenshot server did not start');
  browser = await chromium.launch({ headless: true, ...(process.env.STUDIO_CAPTURE_BROWSER ? { executablePath: process.env.STUDIO_CAPTURE_BROWSER } : {}) });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  let screenshots = 0;
  const capture = async name => {
    await page.waitForTimeout(120);
    const png = await page.screenshot({ fullPage: false });
    const webp = await page.evaluate(async encoded => {
      const img = new Image(); img.src = `data:image/png;base64,${encoded}`; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
      return canvas.toDataURL('image/webp', 0.92).split(',')[1];
    }, png.toString('base64'));
    await writeFile(new URL(`${prefix}-${name}.webp`, output), Buffer.from(webp, 'base64'));
    screenshots++;
  };
  await page.getByRole('button', { name: 'Import 01', exact: true }).waitFor();
  const headline = await page.locator('h1').first().innerText();
  assert.equal(headline, 'Přehled');
  assert.ok(!headline.includes('.'), 'Main slogan must have no full stops');
  await capture('start');
  await page.getByRole('button', { name: 'Projekty', exact: true }).click();
  await page.getByRole('heading', { name: 'Projekty', exact: true }).first().waitFor(); await capture('projects');
  await page.getByRole('button', { name: 'Klienti', exact: true }).click();
  await page.getByRole('heading', { name: 'Klienti', exact: true }).first().waitFor(); await capture('clients');
  await page.getByRole('button', { name: 'Import 01', exact: true }).click(); await capture('import');
  const files = await Promise.all(['landscape','portrait','wedding'].map(async name => {
    const response = await fetch(`https://framemind.cz/assets/${name}.png`, { signal: AbortSignal.timeout(20000) });
    assert.ok(response.ok, `Public demo image ${name} is unavailable`);
    return { name: `UKAZKA_${name.toUpperCase()}.png`, mimeType: 'image/png', buffer: Buffer.from(await response.arrayBuffer()) };
  }));
  await page.locator('input[type=file]').setInputFiles(files);
  await page.getByRole('navigation', { name: 'Fronta fotek' }).waitFor({ timeout: 60000 });
  await page.waitForFunction(() => [...document.querySelectorAll('nav[data-queue], [data-queue-id] img')].every(image => !(image instanceof HTMLImageElement) || image.complete));
  await page.waitForFunction(()=>!document.querySelector('[aria-live="polite"] .animate-fade-in'));
  await capture('culling');
  await page.getByRole('button',{name:'Director',exact:true}).click();
  await page.locator('.loupe canvas').waitFor();
  await capture('director');
  await page.getByRole('button', { name: 'Celá sada', exact: true }).click();
  await capture('grid');
  const comparisonChoices = page.getByRole('button', { name: /^Vybrat k porovnání / });
  await comparisonChoices.nth(0).click();
  await comparisonChoices.nth(1).click();
  await page.getByRole('button', { name: 'Porovnat výběr (2/4)', exact: true }).click();
  const comparison = page.getByRole('dialog', { name: 'Fotografie v plném rozlišení', exact: true });
  await comparison.waitFor();
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('[data-testid="culling-original-image"] img')];
    return images.length === 2 && images.every(image => image.complete && image.naturalWidth > 0);
  });
  await capture('compare');
  await comparison.getByRole('button', { name: 'Zavřít fotografii', exact: true }).click();
  await page.getByRole('button', { name: 'Přehled', exact: true }).click();
  await page.getByRole('heading', { name: 'Na čem pracuješ', exact: true }).waitFor();
  await capture('home');
  await page.getByRole('button', { name: 'Úpravy 03', exact: true }).click();
  await page.getByRole('slider').first().waitFor();
  await page.getByText('Uloženo lokálně', { exact: true }).waitFor();
  // The histogram worker can finish after the editor controls become visible.
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas[width="280"][height="100"]');
    if (!canvas) return false;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((value, i) => i % 4 === 3 && value > 0);
  }, undefined, { timeout: 15000 });
  await capture('edit');
  const button = name => page.getByRole('button', { name, exact:true });
  await page.getByRole('slider', { name:/^Jas\b/ }).first().fill('12');
  await page.getByRole('slider', { name:/^Kontrast/ }).first().fill('8');
  await button('Moje styly a přenos úprav').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Název stylu').fill('Měkké světlo');
  await dialog.getByRole('checkbox').last().check();
  await capture('styles');
  await dialog.getByRole('button', { name:'Zrušit', exact:true }).click();
  await button('Lokální masky (0)').click();
  await dialog.getByRole('radio', { name:'Přechod' }).click();
  const mask = dialog.locator('canvas');
  await mask.waitFor();
  const bounds = await mask.boundingBox();
  await page.mouse.move(bounds.x + bounds.width/2, bounds.y + 12);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width/2, bounds.y + bounds.height*.5, { steps: 6 });
  await page.mouse.up();
  await dialog.getByRole('slider', { name:/Expozice/ }).fill('-0.4');
  await page.waitForTimeout(600);
  await capture('masks');
  await dialog.getByRole('button', { name:'Zrušit', exact:true }).click();
  await button('Obnovit originál').click();
  await page.getByRole('button', { name: 'Retuš 04', exact: true }).click();
  await page.getByRole('heading', { name: 'Retuš štětcem', exact: true }).waitFor(); await capture('retouch');
  // The Add tool with the boutonniere of the public wedding sample framed (1024 x 1024).
  await page.getByRole('radio', { name: 'Přidat', exact: true }).click();
  await page.locator('.insert-sources').getByRole('radio', { name: /^UKAZKA_WEDDING/ }).click();
  // The stage still reads "frame" for the previous photo until loading of the new one starts.
  await page.waitForTimeout(500);
  await page.locator('[data-testid=object-picker][data-stage=frame]').waitFor();
  const box = await page.getByTestId('object-picker').boundingBox();
  const scale = Math.min(box.width, box.height) / 1024 * 0.96;
  const at = (x, y) => [box.x + box.width / 2 + (x - 512) * scale, box.y + box.height / 2 + (y - 512) * scale];
  await page.mouse.move(...at(668, 595)); await page.mouse.down(); await page.mouse.move(...at(830, 768), { steps: 6 }); await page.mouse.up();
  await page.locator('[data-testid=object-picker][data-stage=ready]').waitFor({ timeout: 30000 });
  // The outline also takes a piece of the tie and shirt; remove it with Alt + stroke like a user would.
  for (const [from, to] of [[[545, 265], [512, 440]], [[625, 300], [585, 355]], [[520, 575], [492, 660]], [[590, 650], [560, 705]]]) {
    await page.keyboard.down('Alt');
    await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up();
    await page.keyboard.up('Alt');
    await page.waitForTimeout(150);
    await page.locator('[data-testid=object-picker][data-stage=ready]').waitFor({ timeout: 30000 });
  }
  await capture('insert');
  await page.getByRole('button', { name: 'Zavřít', exact: true }).click();
  await page.getByRole('button', { name: 'Export 05', exact: true }).click();
  await page.getByRole('radio', { name: 'PNG', exact: true }).waitFor(); await capture('export');
  assert.deepEqual(errors, []);
  await writeFile(new URL('report.json', output), JSON.stringify({ version, prefix, screenshots, isolatedProfile: true, publicDemoImages: true, mainSloganWithoutFullStops: true, pageErrors: errors }, null, 2));
  console.log(`${screenshots} screens captured. Heading and page-error checks passed.`);
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) console.error(JSON.stringify(await page.evaluate(() => ({
    picker: document.querySelector('[data-testid=object-picker]')?.getAttribute('data-stage'),
    text: document.body.innerText.slice(0, 1200),
  }))));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
