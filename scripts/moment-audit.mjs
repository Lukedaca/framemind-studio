// Pass two or more shoot directories, each with a RAW and JPEG subdirectory.
// Only aggregate counts go to stdout. Never train on the evaluated shoot.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dirs=process.argv.slice(2);
assert.ok(dirs.length>=2);
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try {
  await server.listen();
  const base=server.resolvedUrls.local[0];
  browser=await chromium.launch();
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(/^https?:/.test(url)&&new URL(url).origin!==new URL(base).origin){errors.push('external request');return route.abort();}
    return route.continue();
  });
  await page.goto(base);
  await page.evaluate(async()=>{
    const {CullingSession}=await import('/services/cullingSession.ts');
    window.session=new CullingSession();
    window.sets=[];
    const input=document.createElement('input'); input.type='file'; input.id='source'; document.body.append(input);
  });
  for (const dir of dirs) {
    const originals=(await readdir(join(dir,'RAW'))).filter(n=>/\.(cr2|cr3|nef|arw|dng)$/i.test(n)).sort();
    const out=(await readdir(join(dir,'JPEG'))).filter(n=>/\.jpe?g$/i.test(n));
    const picks=await page.evaluate(async ([a,b])=>{
      const {pairArchive}=await import('/utils/archive.ts');
      const pairs=pairArchive(a,b);
      if(pairs.unresolved || pairs.ambiguous || !pairs.selected.size) throw Error('Unmatched archive');
      window.sets.push([]);
      return [...pairs.selected];
    },[originals,out]);
    for (const [i,name] of originals.entries()) {
      await page.locator('#source').setInputFiles(join(dir,'RAW',name));
      await page.evaluate(async ([i,picked])=>{
        const original=document.querySelector('#source').files[0];
        const {processRawFile}=await import('/utils/rawProcessor.ts');
        const file=await processRawFile(original);
        const frame={id:String(i),file,originalFile:original,baseFile:file,cullingSource:'embedded-jpeg-preview'};
        const analysis=await window.session.analyze(frame);
        const r=await window.session.score(analysis,'sport','standard','full','balanced');
        window.sets.at(-1).push({...frame,r,picked});
      },[i,picks.includes(i)]);
    }
    await page.evaluate(async()=>{
      const {applySimilarity}=await import('/services/cullingGroups.ts');
      const set=window.sets.at(-1);
      const results=new Map(set.map(f=>[f.id,f.r]));
      await applySimilarity(set,results,window.session,'sport','full','auto');
      window.sets[window.sets.length-1]=set.map(({id,picked})=>({id,picked,r:results.get(id)}));
    });
    console.log('Measured', originals.length, 'paired', picks.length);
  }
  const report=await page.evaluate(async()=>{
    const {moments,shortlist}=await import('/utils/moments.ts');
    const {learn,rank}=await import('/utils/cullingProfile.ts');
    window.session.close();
    const shoots=window.sets.map(set=>{
      const results=new Map(set.map(f=>[f.id,f.r]));
      const ids=new Map(moments(set,results).flatMap(g=>g.frames.map(f=>[f.id,g.best.id])));
      return {rows:set.map(f=>f.r.metrics.criteria.values),picked:set.map(f=>f.picked),moments:set.map(f=>ids.get(f.id))};
    });
    return window.sets.map((set,i)=>{
      const profile=learn(shoots.filter((_,k)=>i!==k));
      const n=set.filter(f=>f.picked).length;
      const candidates=set.filter(f=>f.r.decision!=='reject');
      const scores=rank(candidates.map(f=>f.r.metrics.criteria.values),profile);
      const groups=moments(candidates,new Map(set.map(f=>[f.id,f.r])),new Map(candidates.map((f,j)=>[f.id,scores[j]])));
      const order=shortlist(groups,candidates.length);
      const hits=a=>a.filter(f=>f.picked).length;
      let wins=0, negatives=0;
      for (const f of [...order].reverse()) {
        if(f.picked) wins+=negatives; else negatives++;
      }
      const budget=Math.min(2*n,order.length);
      const eligiblePicks=hits(candidates);
      return {frames:set.length,delivered:n,eligible:candidates.length,moments:groups.length,
        budget,hits:hits(order.slice(0,budget)),chance:budget*n/set.length,excluded:n-eligiblePicks,
        chanceEligible:budget ? budget*eligiblePicks/order.length : 0,
        aucEligible:eligiblePicks && negatives ? wins/(eligiblePicks*negatives) : null};
    });
  });
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(report));
} finally { await browser?.close(); await server.close(); }
