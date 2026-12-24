// Run after build:desktop. Optional local RAW path is never logged or copied to fixtures.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const raw=process.argv[2];
const digest=async()=>createHash('sha256').update(await readFile(raw)).digest('hex');
const server=await preview({build:{outDir:'dist-desktop'},preview:{host:'127.0.0.1',port:0}});
let browser;
try {
  browser=await chromium.launch();
  const base=server.resolvedUrls.local[0],errors=[];
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  page.setDefaultTimeout(20000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200));});
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(/^https?:/.test(url)&&new URL(url).origin!==new URL(base).origin){errors.push('external request');return route.abort();}
    return route.continue();
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.goto(base);
  await button('Import 01').click();
  const data=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=960;c.height=640;
    const ctx=c.getContext('2d');
    for(let i=0;i<960;i+=12){ctx.fillStyle='hsl('+i+',40%,50%)';ctx.fillRect(i,0,12,640);}
    ctx.font='80px sans-serif';ctx.fillStyle='white';ctx.fillText('FrameMind',120,350);
    return c.toDataURL().split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles([1,2,3].map(i=>({name:'apex-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})));
  await page.locator('.proof-photo img').waitFor();
  await button('Director').click();
  await page.locator('.loupe canvas').waitFor();
  for(const [width,height] of [[1440,960],[900,640]]) {
    await page.setViewportSize({width,height});
    const box=await page.locator('.proof-photo img').boundingBox();
    assert.ok(box.width>250 && box.height>140 && box.y+box.height<=height);
    console.log('Director',width,height,box);
  }
  await page.keyboard.press('k');
  await button('Upravit vybrané (1) →').click();
  await button('Zebra').click();
  await page.getByText('Křivky RGB',{exact:true}).click();
  await page.locator('.adjust details[open] input[type=range]').first().press('ArrowRight');
  await page.keyboard.press('Control+z');
  await button('Zebra').click();
  await page.keyboard.press('f');
  await page.locator('.workbench.clean').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1440,height:960});
  await button('Retuš 04').click();
  await page.getByText('Klonovat',{exact:true}).first().click();
  const mask=page.getByTestId('retouch-mask');
  await mask.waitFor();
  await page.waitForFunction(()=>{
    const c=document.querySelector('[data-testid=retouch-photo]');
    return c?.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]===255;
  });
  const box=await mask.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.keyboard.down('Alt');
  await page.mouse.click(x-75,y);
  await page.keyboard.up('Alt');
  await page.mouse.click(x,y);
  await page.getByText(/Vrstvy retuše/).waitFor();
  await page.getByText('Ukázat upravená místa',{exact:true}).click();
  await page.getByText(/^Retuš zasahuje do [0-9,]+ % fotky$/).waitFor();
  await page.getByLabel('Krytí 1',{exact:true}).selectOption('50');
  await button('Odebrat').click();
  await page.getByText(/Vrstvy retuše/).waitFor({state:'detached'});
  console.log('Clone, opacity and layer removal OK');
  if(raw) {
    const before=await digest();
    // Use a clean context for RAW, independent of the prior selection.
    const rawPage=await browser.newPage();
    rawPage.on('pageerror',e=>errors.push(e.message));
    rawPage.on('console',m=>{if(m.type()==='error') console.error(m.text().slice(0,180));});
    await rawPage.goto(base);
    await rawPage.getByRole('button',{name:'Import 01',exact:true}).click();
    await rawPage.locator('input[type=file]').setInputFiles(raw);
    await rawPage.getByRole('button',{name:'Převést jen do aplikace',exact:true}).click();
    await rawPage.getByText('RAW · JPEG',{exact:true}).click();
    await rawPage.getByRole('button',{name:/Vyvolat z originálu/}).click();
    await rawPage.getByText('RAW · sRGB',{exact:true}).waitFor({timeout:100000});
    assert.equal(await digest(),before);
    console.log('RAW developed, original SHA-256 unchanged');
  }
  assert.deepEqual(errors,[]);
  console.log('APEX OK');
} finally { await browser?.close(); await server.close(); }
