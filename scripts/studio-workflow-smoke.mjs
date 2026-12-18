// Run against the desktop frontend build, using synthetic images and a fresh profile.
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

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
  assert.deepEqual(await page.locator('aside nav .fm-nav-item .flex-1').allTextContents(), ['Přehled', 'Import', 'Projekty', 'Klienti']);
  const checkOverviewWidth = async selector => {
    const width = await page.locator(selector).evaluate(el => el.getBoundingClientRect().width);
    const projectsWidth = await page.locator('.studio-home > section').last().evaluate(el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(width - projectsWidth) < 1, 'Overview must use the full content width');
  };
  await checkOverviewWidth('.studio-drop');
  await shot('home');
  await click('EN');
  await button('Choose photos').waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.querySelector('main').scrollWidth<=innerWidth));
  await shot('mobile');
  await page.setViewportSize({width:1366,height:768});
  await click('CZ');
  await button('Vybrat fotky').waitFor();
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
  const queue = page.getByRole('navigation',{name:'Fronta fotek'});
  await queue.waitFor({timeout:60000});
  await click('Import 01');
  await input.setInputFiles(Array.from({length:24}, (_,i) => png(i + 4)));
  await click('Zastavit');
  await page.getByText('Běh zastaven. Dokončená měření zůstávají.',{exact:true}).waitFor();
  await click('Přehled');
  await click('Výběr 02');
  await button('Spustit znovu').waitFor();
  await click('Import 01');
  await page.getByRole('radio',{name:/Začít novou sadu/}).click();
  await input.setInputFiles([png(1),png(2),png(3)]);
  await queue.waitFor({timeout:60000});
  await click('Přehled');
  await checkOverviewWidth('.studio-set');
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
  console.log('Studio workflow OK: home, EN, mobile, full-width overview, mixed import cancel, automatic analysis, stop, reopen, audit, undo, drop replace, single editor');
} finally {
  await browser?.close();
  await server.close();
}
