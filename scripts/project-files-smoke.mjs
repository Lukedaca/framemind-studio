// Photos must stay in their project, on disk and in the set. Synthetic photos and a fresh isolated profile only.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.EDITOR_SMOKE_URL || 'http://127.0.0.1:3120';
const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CAPTURE_BROWSER || undefined });
const report = {}, errors = [], dialogs = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  let answer = () => { throw new Error('Unexpected dialog'); };
  page.on('dialog', dialog => { dialogs.push(dialog.message()); return answer(dialog.message()) ? dialog.accept() : dialog.dismiss(); });
  await page.route('**/*', route => /^https?:/.test(route.request().url()) && new URL(route.request().url()).origin !== new URL(base).origin ? route.abort() : route.continue());
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const saved = async () => { await page.waitForTimeout(300); await page.getByText('Uloženo lokálně', { exact: true }).first().waitFor(); };
  /** What is really in IndexedDB, not what the page shows. */
  const stored = () => page.evaluate(async () => {
    const request = indexedDB.open('framemind-studio-projects-v2', 1);
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const get = db.transaction('metadata').objectStore('metadata').get('crm');
      const data = await new Promise((resolve, reject) => { get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); });
      return { set: data.workspace.history.present.state.map(f => ({ id: f.id, edits: f.edits })), past: data.workspace.history.past.length, projectId: data.workspace.projectId,
        projects: Object.fromEntries(data.projects.map(p => [p.name, { id: p.id, files: p.files.length }])) };
    } finally { db.close(); }
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  const images = await page.evaluate(() => Array.from({ length: 6 }, (_, i) => {
    const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 600;
    const ctx = canvas.getContext('2d'); let seed = i + 7;
    for (let k = 0; k < 4000; k++) { seed = seed * 48271 % 2147483647; ctx.fillStyle = `hsl(${seed % 360} 50% ${20 + seed % 60}%)`; ctx.fillRect(seed % 900, seed % 599, 30, 30); }
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
  }));
  const photo = i => ({ name: `PHOTO_${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(images[i], 'base64') });
  const add = async list => {
    await page.locator('input[type=file]').setInputFiles(list);
    await page.getByText('Lokální culling dokončen.').or(page.locator('.workbench')).first().waitFor({ timeout: 60000 });
    await saved();
  };
  const newProject = async name => {
    await button('Projekty').click();
    await button('Nový projekt').first().click();
    const form = page.locator('form');
    await form.locator('input').first().fill(name);
    await form.locator('select').first().selectOption({ label: 'Zkušební klient' });
    await form.locator('button[type=submit]').click();
  };
  const openProject = async name => {
    await page.locator('div.group').filter({ has: page.getByRole('heading', { name, exact: true }) }).getByRole('button').click();
  };
  const shown = async () => {
    await button('Fotky').click();
    return page.locator('main img').count();
  };

  await button('Projekty').click();
  await button('+ Nový klient').click();
  await page.locator('form input').nth(0).fill('Zkušební klient');
  await page.locator('form input[type=email]').fill('klient@example.com');
  await page.locator('form button[type=submit]').click();

  await newProject('První');
  await add([photo(0), photo(1)]);
  assert.equal((await stored()).projects['První'].files, 2, 'Photos imported into a new project belong to it');
  await button('Projekty').click(); await openProject('První');
  assert.equal(await shown(), 2);
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await shown(), 2);
  assert.equal((await stored()).projects['První'].files, 2);
  report.newProjectKeepsItsPhotos = true;

  // A second project must not receive or replace the photos of the first one.
  await newProject('Druhý');
  await page.locator('input[type=file]').waitFor({ state: 'attached' });
  await saved();
  assert.deepEqual([(await stored()).set.length, (await stored()).projects['První'].files], [0, 2]);
  await add([photo(2)]);
  assert.deepEqual(Object.values((await stored()).projects).map(p => p.files).sort(), [1, 2]);
  await button('Klienti').click();
  await page.locator('main').getByRole('button').filter({ hasNotText: 'Nový' }).last().click();
  await openProject('První');
  assert.equal(await shown(), 2);
  await button('Nahrát fotky').click();
  await add([photo(3)]);
  assert.deepEqual([(await stored()).projects['První'].files, (await stored()).projects['Druhý'].files], [3, 1]);
  report.clientAndProjectDetail = true;

  // Photos outside any project may only be replaced after a question.
  answer = () => true;
  await button('Vyprázdnit sadu').click(); await saved();
  await button('Import 01').click(); await add([photo(4), photo(5)]);
  answer = () => false; dialogs.length = 0;
  await button('Projekty').click(); await openProject('První');
  await page.waitForTimeout(300);
  assert.equal(dialogs.length, 1); assert.match(dialogs[0], /nepatří do žádného projektu \(fotek: 2\)/);
  assert.deepEqual([(await stored()).set.length, (await stored()).projectId], [2, null]);
  await newProject('Třetí'); await page.waitForTimeout(300); await saved();
  assert.deepEqual([(await stored()).set.length, (await stored()).projectId, (await stored()).projects['Třetí'].files], [2, null, 0]);
  answer = () => true;
  await newProject('Čtvrtý');
  await page.getByRole('heading', { name: 'Čtvrtý' }).waitFor(); await saved();
  assert.deepEqual([(await stored()).projects['Čtvrtý'].files, (await stored()).set.length], [2, 2]);
  assert.equal(await shown(), 2);
  report.openSetIsNeverDroppedSilently = true;

  // The look of one photo for the whole set, local light stays where it was, one step back.
  await page.locator('main img').first().click();
  await page.locator('.workbench').waitFor();
  // End = the slider's maximum, as one finished gesture.
  const slide = async name => { await page.getByRole('slider', { name }).press('End'); await saved(); };
  await page.locator('input[type=search]').fill('teplota'); await slide(/^Teplota/);
  await page.locator('input[type=search]').fill('radiální'); await slide(/^Radiální filtr/);
  await page.locator('input[type=search]').fill('');
  await saved();
  const before = await stored(); dialogs.length = 0;
  await button('Použít na celou sadu (2)').click(); await saved();
  const after = await stored();
  assert.equal(dialogs.length, 1); assert.match(dialogs[0], /ořez/i);
  const tones = after.set.map(f => f.edits.darkroom), other = after.set.findIndex(f => !before.set.find(b => b.id === f.id)?.edits?.darkroom);
  assert.deepEqual([tones[other], tones[1 - other].radial], [{ temperature: 100 }, 100]);
  assert.equal(after.past, before.past + 1);
  await page.keyboard.press('Control+z'); await saved();
  assert.deepEqual((await stored()).set, before.set);
  report.lookForWholeSet = tones[other];

  // JPEG copies next to the camera's own JPEG. The browser's private file system stands in for the folder.
  answer = () => true;
  await button('Vyprázdnit sadu').click(); await saved();
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory(), file = await root.getFileHandle('IMG_0001.jpg', { create: true });
    const out = await file.createWritable(); await out.write('camera original'); await out.close();
    window.showDirectoryPicker = async () => root;
  });
  await button('Import 01').click();
  const raw = name => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from('raw header '), photo(0).buffer]) });
  await page.locator('input[type=file]').setInputFiles([raw('IMG_0001.nef'), raw('IMG_0002.nef')]);
  await button('Vybrat složku a uložit JPEGy').click();
  await page.getByText(/IMG_0001_2\.jpg/).waitFor();
  const disk = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory(), files = {};
    for await (const [name, handle] of root.entries()) { const file = await handle.getFile(); files[name] = file.size < 100 ? await file.text() : 'jpeg'; }
    return files;
  });
  assert.deepEqual(disk, { 'IMG_0001.jpg': 'camera original', 'IMG_0001_2.jpg': 'jpeg', 'IMG_0002.jpg': 'jpeg' });
  report.cameraJpegUntouched = true;
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(report));
} catch (error) {
  console.error(JSON.stringify({ report, errors, dialogs })); throw error;
} finally { await browser.close(); }
