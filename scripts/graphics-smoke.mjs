// Run after build:desktop. Optional native mode requires an isolated, owned WebView2 profile.
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const cdp = process.env.GRAPHICS_TEST_CDP;
const pid = process.env.GRAPHICS_TEST_PID;
assert.ok(!cdp || (pid && /^http:\/\/127\.0\.0\.1:\d+$/.test(cdp)));
const server = !cdp && await preview({build:{outDir:'dist-desktop'},preview:{host:'127.0.0.1',port:4186,strictPort:true}});
let browser;
try {
  browser = cdp ? await chromium.connectOverCDP(cdp, {timeout:12000}) : await chromium.launch();
  const page = cdp ? browser.contexts()[0].pages().find(p => p.url().startsWith('https://tauri.localhost')) :
    await browser.newPage({viewport:{width:1440,height:940}});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  if (!cdp) {
    await page.route('**/*', route => {
      const url = route.request().url();
      if (/^https?:/.test(url) && !url.startsWith('http://127.0.0.1:4186/')) {
        errors.push(url);
        return route.abort();
      }
      return route.continue();
    });
    await page.goto('http://127.0.0.1:4186');
  } else {
    assert.ok(await page.evaluate(() => !!window.__TAURI_INTERNALS__ && location.hostname === 'tauri.localhost'));
    assert.ok(await page.evaluate(async () => !(await indexedDB.databases()).some(db => db.name === 'framemind-graphics')),
      'Refusing to overwrite an existing graphics draft');
  }
  const button = name => page.getByRole('button',{name,exact:true});
  const field = name => ['Nadpis','Podnadpis','Zpráva'].includes(name)
    ? page.getByRole('textbox',{name,exact:true}) : page.getByLabel(name,{exact:true});
  const surface = page.locator('.art-preview canvas');
  const title = 'Příliš žluťoučký kůň';
  await button('Grafika').click();
  const save = button('Uložit obrázek');
  const chat = async message => {
    await field('Zpráva').fill(message);
    await field('Zpráva').press('Enter');
    await page.locator('.art-msg').last().waitFor();
    assert.equal(await page.locator('.art-msg').last().textContent(),message);
  };
  await chat('Vytvoř thumbnail s portrétem ženy a firemní identitou FrameMind');
  await page.waitForFunction(() => document.querySelector('.art-readout')?.textContent.includes('#793CFF'));
  const original = await surface.evaluate(c=>c.toDataURL());
  assert.equal(await page.locator('.art-file input').count(),0);
  for (const text of ['sexy agentka','Vyměň obličej podle fotografie']) {
    await field('Zpráva').fill(text);
    await field('Zpráva').press('Enter');
    await page.locator('.art-chat [role=alert]').waitFor();
    assert.ok(await save.isDisabled());
    assert.equal(await surface.evaluate(c=>c.toDataURL()),original);
    assert.equal(await page.locator('.art-msg').count(),1);
  }
  await chat('Filmové světlo');
  assert.ok(await save.isEnabled());
  assert.notEqual(await surface.evaluate(c=>c.toDataURL()),original);
  await page.locator('.art-send button').first().click();
  assert.equal(await surface.evaluate(c=>c.toDataURL()),original);
  if (!cdp) {
    await mkdir('output/playwright',{recursive:true});
    await page.screenshot({path:'output/playwright/graphics-chat.png'});
  }
  assert.ok(await save.isEnabled());
  await chat('Detail, přidej déšť');
  assert.notEqual(await surface.evaluate(c=>c.toDataURL()),original);
  await page.locator('.art-send button').first().click();
  assert.equal(await surface.evaluate(c=>c.toDataURL()),original);
  await chat('Nadpis „'+title+'“, podnadpis „Česká typografie bez překlepů“, tmavé pozadí, zlaté vlny, text vlevo, bez postavy');
  await page.getByText('Upravit text',{exact:true}).click();
  assert.equal(await field('Nadpis').inputValue(),title);
  assert.equal(await field('Podnadpis').inputValue(),'Česká typografie bez překlepů');
  await page.waitForFunction(() => document.querySelector('.art-readout')?.textContent.includes('#D6A147'));
  const fieldPixels = () => surface.evaluate(c => {
    const out = document.createElement('canvas');
    out.width = 300; out.height = 627;
    out.getContext('2d').drawImage(c,-900,0);
    return out.toDataURL();
  });
  const a = await fieldPixels();
  await field('Nadpis').fill('Česká krajina');
  assert.equal(await fieldPixels(),a);
  await field('Nadpis').fill('deepfake');
  assert.ok(await save.isDisabled());
  await field('Nadpis').fill(title);
  const variants = new Set();
  for (let i=1;i<=10;i++) {
    await button('Varianta '+i).click();
    variants.add(await fieldPixels());
  }
  assert.equal(variants.size,10);
  const last = await fieldPixels();
  await page.getByText('Vytvořit dalších 10',{exact:false}).click();
  assert.notEqual(await fieldPixels(),last);
  await button('Vrátit sadu').click();
  assert.equal(await fieldPixels(),last);
  await mkdir('output/playwright',{recursive:true});
  if (!cdp) await page.screenshot({path:'output/playwright/graphics.png'});
  const dir = await mkdtemp(resolve('output/playwright/graphics-'));
  async function checkExport(ext,w,h) {
    await field('Typ souboru').selectOption(ext);
    let bytes;
    if (cdp) {
      const path = join(dir,'test.'+(ext==='png'?'png':'jpg'));
      const helper = promisify(execFile)('pwsh',['-NoProfile','-File','scripts/windows-dialog-smoke.ps1','-AppProcessId',pid,'-Action','save','-FilePath',path],{windowsHide:true,timeout:25000});
      await Promise.all([helper,save.click()]);
      await page.waitForFunction(() => !document.querySelector('fieldset.art-controls')?.disabled);
      bytes = await readFile(path);
      await unlink(path);
    } else {
      const [download] = await Promise.all([page.waitForEvent('download'),save.click()]);
      bytes = await readFile(await download.path());
    }
    assert.equal(bytes.subarray(0,2).toString('hex'),ext==='png'?'8950':'ffd8');
    const size = await page.evaluate(async data => {
      const img = new Image();
      img.src = data;
      await img.decode();
      return [img.naturalWidth,img.naturalHeight];
    },'data:image/'+ext+';base64,'+bytes.toString('base64'));
    assert.deepEqual(size,[w,h]);
    console.log(ext,size,bytes.length);
  }
  try {
    await checkExport('png',1200,627);
    const file = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width=240; c.height=120;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ff00af'; ctx.fillRect(0,0,240,120);
      return c.toDataURL().split(',')[1];
    });
    for (const key of ['Fotka','Logo']) {
      await field(key).setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from(file,'base64')});
      await button('Odebrat '+key).waitFor();
    }
    await page.getByText('Koncept uložen v počítači',{exact:true}).waitFor();
    await page.reload();
    await button('Grafika').click();
    await button('Odebrat Logo').waitFor();
    await page.getByText('Upravit text',{exact:true}).click();
    assert.equal(await field('Nadpis').inputValue(),title);
    await chat('Portrét muže');
    await page.waitForFunction(() => document.querySelector('.art-readout')?.textContent.includes('#D6A147'));
    assert.equal(await page.locator('.art-file input').count(),0);
    assert.ok(await surface.evaluate(c => !c.getContext('2d').getImageData(0,0,c.width,c.height).data
      .some((value,i,p)=>i%4===0 && value===255 && p[i+1]===0 && p[i+2]===175)));
    await page.locator('.art-send button').first().click();
    assert.ok(await surface.evaluate(c => {
      const ctx=c.getContext('2d');
      const marker = x => ctx.getImageData(x,0,1,c.height).data.some((v,i,p) => i%4===0 && v===255 && p[i+1]===0 && p[i+2]===175);
      return marker(100) && marker(1000);
    }));
    for (const format of await field('Formát').locator('option').evaluateAll(nodes=>nodes.map(n=>n.value))) {
      await field('Formát').selectOption(format);
      assert.ok(await save.isEnabled(),format);
    }
    await field('Formát').selectOption('YouTube');
    await checkExport('jpeg',1920,1080);
    await field('Nadpis').fill('W'.repeat(180));
    assert.ok(await save.isDisabled());
    if (!cdp) {
      await page.setViewportSize({width:900,height:640});
      assert.ok(await page.evaluate(()=>document.querySelector('.art-workbench').scrollWidth<=window.innerWidth));
    }
    assert.deepEqual(errors,[]);
    console.log('Graphics OK',cdp?'native':'browser');
  } finally { await rmdir(dir); }
} finally {
  await browser?.close();
  if (server) await server.close();
}
