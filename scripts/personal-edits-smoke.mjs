import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4197, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.STUDIO_CAPTURE_BROWSER || undefined });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers:'block' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (/^https?:/.test(url.protocol) && url.origin !== origin) { errors.push('external request'); return route.abort(); }
    return route.continue();
  });
  const button = name => page.getByRole('button', { name, exact:true });
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const buffer = Buffer.from(await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), {width:640,height:400});
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#727780'; ctx.fillRect(0,0,640,400);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  await button('Import 01').click();
  await page.locator('input[type=file]').setInputFiles(['A','B','C'].map(n => ({name:n+'.png',mimeType:'image/png',buffer})));
  await page.getByRole('heading', { name:'Lokální culling', exact:true }).waitFor();
  await button('Úpravy 03').click();
  const slider = page.getByRole('slider',{name:/^Jas\b/}).first();
  await slider.press('End');
  await button('Moje styly a přenos úprav').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Název stylu').fill('Studio – test');
  await button('Uložit styl').click();
  await dialog.getByLabel('B.png').check();
  await button('Použít změny (1)').click();
  await dialog.waitFor({state:'hidden',timeout:5000});
  await page.locator('.filmstrip button').nth(1).click();
  assert.equal(await slider.inputValue(), '100');
  await page.keyboard.press('Control+z');
  assert.equal(await slider.inputValue(), '0');
  await page.keyboard.press('Control+Shift+z');
  await page.locator('.filmstrip button').nth(2).click();
  assert.equal(await slider.inputValue(), '0');
  await button('Lokální masky (0)').click();
  await dialog.locator('canvas').click();
  await dialog.getByRole('slider',{name:/Expozice/}).press('End');
  await button('Použít masky').click();
  await button('Lokální masky (1)').waitFor();
  await page.getByText('Uloženo lokálně',{exact:true}).waitFor();
  await page.reload();
  await button('Úpravy 03').click();
  await page.locator('.filmstrip button').nth(2).click();
  await button('Lokální masky (1)').waitFor();
  await button('Moje styly a přenos úprav').click();
  await dialog.getByLabel('Zdroj úprav').selectOption({label:'Studio – test'});
  await button('Použít změny (1)').click();
  assert.equal(await slider.inputValue(), '100');
  await button('Lokální masky (1)').waitFor();
  console.log('Selective sync, undo/redo, masks, saved styles after reload OK');

  await button('Export 05').click();
  await page.getByText('IPTC · XMP', {exact:true}).click();
  await page.getByLabel('Autor',{exact:true}).fill('A & B');
  await page.getByRole('combobox', {name:/Hodnocení/}).selectOption('4');
  const pending = page.waitForEvent('download');
  await button('Uložit XMP').click();
  const saved = await pending;
  assert.match(saved.suggestedFilename(), /\.xmp$/);
  const xml = await readFile(await saved.path(), 'utf8');
  assert.equal(await page.evaluate(text => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    return !doc.querySelector('parsererror') && doc.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'creator')[0]?.textContent === 'A & B'
      && doc.getElementsByTagNameNS('http://ns.adobe.com/xap/1.0/', 'Rating')[0]?.textContent === '4';
  }, xml), true);
  console.log('XMP download and XML parsing OK');

  const path = process.argv[2];
  if (path) {
    const hash = async () => createHash('sha256').update(await readFile(path)).digest('hex');
    const before = await hash();
    await page.evaluate(() => {
      const field = document.createElement('input'); field.type='file'; field.id='raw-test'; document.body.append(field);
    });
    await page.locator('#raw-test').setInputFiles(path);
    const result = await page.evaluate(async () => {
      const {decodeRaw} = await import('/services/rawDevelop.ts');
      const {renderRawPng} = await import('/services/rawPng.ts');
      const {INITIAL_EDITS} = await import('/utils/editorHistory.ts');
      const raw = await decodeRaw(document.querySelector('#raw-test').files[0], {cameraWB:true,recover:true,ev:0});
      const blob = await renderRawPng(raw, 0, {...INITIAL_EDITS, contrast:5, brightness:3});
      const bitmap = await createImageBitmap(blob);
      const ok = bitmap.width === raw.width && bitmap.height === raw.height;
      bitmap.close();
      return {ok, depth: new Uint8Array(await blob.slice(24,25).arrayBuffer())[0], size:blob.size};
    });
    assert.ok(result.ok && result.depth === 16 && result.size > 10000);
    assert.equal(before, await hash());
    console.log('Local RAW → RGB16 PNG, dimensions and unchanged original OK', result.size);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
