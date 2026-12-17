// Run against the desktop frontend build, using synthetic images and a fresh profile.
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

const root = 'http://127.0.0.1:4189';
const server = await preview({build:{outDir:'dist-desktop'},preview:{host:'127.0.0.1',port:4189,strictPort:true}});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.STUDIO_CAPTURE_BROWSER || undefined});
  const page = await browser.newPage({viewport:{width:1366,height:768}});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(root+'/')) {
      errors.push(url);
      return route.abort();
    }
    return route.continue();
  });
  const button = name => page.getByRole('button',{name,exact:true});
  const click = name => button(name).click();
  const shot = name => page.screenshot({path:'output/playwright/studio-flow-'+name+'.png'});
  await mkdir('output/playwright',{recursive:true});
  await page.goto(root);
  await button('Vybrat fotky').waitFor();
  await shot('home');
  await click('EN');
  await button('Choose photos').waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.querySelector('main').scrollWidth<=innerWidth));
  await shot('mobile');
  await page.setViewportSize({width:1366,height:768});
  await click('CZ');
  await page.locator('.studio-art').click();
  await click('Pozadí Hory');
  await page.getByText(/^Vrstvy pozadí/).click();
  await click('Déšť');
  assert.equal(await button('Déšť').getAttribute('aria-pressed'),'true');
  await click('Měsíc');
  assert.equal(await button('Slunce').getAttribute('aria-pressed'),'false');
  await click('Připnout k porovnání');
  await click('Varianta 2');
  await page.locator('.art-reference canvas').waitFor();
  await shot('pair');
  const current = page.locator('.art-preview:not(.art-reference) canvas');
  const image = await current.evaluate(c => c.toDataURL().split(',')[1]);
  const [download] = await Promise.all([page.waitForEvent('download'),click('Uložit obrázek')]);
  assert.ok((await readFile(await download.path())).equals(Buffer.from(image,'base64')));
  await click('Přehled');
  const buffer = Buffer.from(await page.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=640; c.height=400;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#777';
    ctx.fillRect(0,0,640,400);
    return c.toDataURL().split(',')[1];
  }),'base64');
  const png = n => ({name:'test'+n+'.png',mimeType:'image/png',buffer});
  const input = page.locator('input[type=file]');
  await input.setInputFiles([png(0),{name:'test.nef',mimeType:'image/x-nikon-nef',buffer:Buffer.from('stub')}]);
  await page.getByRole('heading',{name:'RAW soubory ke konverzi'}).waitFor();
  await click('Zrušit');
  await input.setInputFiles([png(1),png(2),png(3)]);
  await click('Spustit lokální culling');
  const queue = page.getByRole('navigation',{name:'Fronta fotek'});
  await queue.waitFor({timeout:60000});
  await click('Přehled');
  await page.getByRole('button',{name:/^Prověřit návrhy/}).click();
  await queue.waitFor();
  await shot('check');
  const before = await queue.locator('button').count();
  assert.ok(before>0);
  await page.keyboard.press('k');
  await page.waitForFunction(n => document.querySelectorAll('[data-queue-id]').length===n,before-1);
  await page.keyboard.press('Control+z');
  await page.waitForFunction(n => document.querySelectorAll('[data-queue-id]').length===n,before);
  for (let remaining = before; remaining > 0; remaining--) {
    await page.keyboard.press('r');
    await page.waitForFunction(n => document.querySelectorAll('[data-queue-id]').length===n,remaining-1);
  }
  await page.getByText('Všechny návrhy jsou prověřené').waitFor();
  await page.getByRole('button',{name:/^Vrátit se k odloženým/}).click();
  await queue.locator('button').first().waitFor();
  await click('Import 01');
  await page.getByRole('radio',{name:/Začít novou sadu/}).click();
  const transfer = await page.evaluateHandle(data => {
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'drop.png',{type:'image/png'}));
    return dt;
  },buffer.toString('base64'));
  await page.locator('.studio-drop').dispatchEvent('drop',{dataTransfer:transfer});
  await page.getByRole('slider').first().waitFor();
  await click('Přehled');
  await page.getByText('1 fotka',{exact:true}).waitFor();
  await click('Pokračovat v úpravách →');
  await page.getByRole('slider').first().waitFor();
  assert.deepEqual(errors,[]);
  console.log('Studio workflow OK: home, EN, mobile, layers, pin, PNG bytes, mixed import cancel, audit, undo, drop replace, single editor');
} finally {
  await browser?.close();
  await server.close();
}
