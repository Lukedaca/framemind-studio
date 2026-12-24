// Measures an archive once and stores numbers only, so rejection rules can be
// replayed in seconds. Read-only for the photos; resumable; output stays in the
// ignored output/ folder. Usage: node scripts/culling-archive-measure.mjs <archive root> [max photos]
// Expected layout: <root>/<year>/<shoot>/RAW plus one or more folders of delivered photos.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import assert from 'node:assert/strict';

const [root, limit = 'Infinity'] = process.argv.slice(2);
assert.ok(root, 'Usage: node scripts/culling-archive-measure.mjs <archive root> [max photos]');
const LANES = Array.from({ length: Number(process.env.CULLING_LANES ?? 2) }, (_, i) => 'lane' + i);
const RAW = /\.(cr2|cr3|nef|arw|dng|orf|rw2|raf|pef)$/i, OUT = /\.(jpe?g|png)$/i;
const out = join(process.cwd(), 'output', 'safeguard');
await mkdir(out, { recursive: true });
const folders = async p => (await readdir(p, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => join(p, d.name));

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error', e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (/^https?:$/.test(url.protocol) && url.origin !== new URL(base).origin) return route.abort();
    // The modules are enough; the application itself would only take memory.
    if (url.pathname === '/measure') return route.fulfill({ contentType: 'text/html', body: LANES.map(l => `<input type="file" id="${l}">`).join('') });
    return route.continue();
  });
  await page.goto(base + 'measure');
  await page.evaluate(async lanes => {
    const { CullingSession } = await import('/services/cullingSession.ts');
    const { processRawFile } = await import('/utils/rawProcessor.ts');
    window.lanes = Object.fromEntries(lanes.map(l => [l, new CullingSession()]));
    window.measure = async lane => {
      const original = document.querySelector('#' + lane).files[0];
      const file = await processRawFile(original);
      const analysis = await window.lanes[lane].analyze({ id: 'x', file, originalFile: original, baseFile: file, cullingSource: 'embedded-jpeg-preview' });
      document.querySelector('#' + lane).value = '';
      return analysis;
    };
  }, LANES);
  const shoots = [];
  for (const year of await folders(root)) for (const dir of await folders(year)) {
    const inside = await folders(dir), raw = inside.find(d => /^raw$/i.test(basename(d)));
    if (!raw) continue;
    const originals = (await readdir(raw)).filter(n => RAW.test(n)).sort();
    const delivered = [...new Set((await Promise.all(inside.filter(d => d !== raw).map(async d => (await readdir(d)).filter(n => OUT.test(n))))).flat())];
    if (originals.length < 40 || !delivered.length) continue;
    const pairs = await page.evaluate(async ([a, b]) => {
      const { pairArchive } = await import('/utils/archive.ts');
      const p = pairArchive(a, b);
      return { selected: [...p.selected], unresolved: p.unresolved, ambiguous: p.ambiguous };
    }, [originals, delivered]);
    const id = createHash('sha256').update(dir).digest('hex').slice(0, 10);
    const skip = pairs.ambiguous || pairs.selected.length < 5 || pairs.selected.length > originals.length * .7;
    shoots.push({ id, raw, originals, selected: new Set(pairs.selected), unresolved: pairs.unresolved, skip });
  }
  const used = shoots.filter(s => !s.skip);
  console.log('shoots', used.length, 'skipped', shoots.length - used.length, 'photos', used.reduce((s, x) => s + x.originals.length, 0),
    'delivered', used.reduce((s, x) => s + x.selected.size, 0), 'unpaired exports', used.reduce((s, x) => s + x.unresolved, 0));
  await writeFile(join(out, 'shoots.json'), JSON.stringify(used.map(s => ({ id: s.id, photos: s.originals.length, delivered: s.selected.size, unresolved: s.unresolved }))));
  let left = Number(limit), done = 0, failed = 0;
  const start = Date.now();
  // Smallest shoots first: an interrupted run still leaves many complete shoots.
  for (const s of used.sort((a, b) => a.originals.length - b.originals.length)) {
    const path = join(out, s.id + '.jsonl');
    const have = new Set((await readFile(path, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => JSON.parse(l).i));
    const queue = s.originals.map((_, i) => i).filter(i => !have.has(i));
    await Promise.all(LANES.map(async lane => {
      while (queue.length && left > 0) {
        const i = queue.shift(); left--;
        await page.locator('#' + lane).setInputFiles(join(s.raw, s.originals[i]));
        try {
          const analysis = await page.evaluate(l => window.measure(l), lane);
          await appendFile(path, JSON.stringify({ i, picked: s.selected.has(i), analysis }) + '\n');
          done++;
        } catch (e) { failed++; console.error('photo failed:', String(e.message).split('\n')[0]); if (failed > 20) throw e; }
        if ((done + failed) % 200 === 0) console.log(done, 'measured', failed, 'failed', ((Date.now() - start) / (done + failed) / 1000).toFixed(2), 's/photo');
      }
    }));
    if (left <= 0) break;
  }
  console.log('finished', done, 'measured', failed, 'failed', ((Date.now() - start) / Math.max(1, done + failed) / 1000).toFixed(2), 's/photo');
} finally { await browser?.close(); await server.close(); }
