// Replays the rejection rules over stored measurements (culling-archive-measure.mjs).
// Prints aggregate counts only. Usage: node scripts/culling-archive-replay.mjs [--reasons] [--pairs]
// "moment" = a delivered photo or a frame within 5 s of it stays.
// TARGETS and MODES narrow the run, so targets can be replayed side by side.
// A numeric mode (0.01) is the safeguard with that loss limit: every shoot is judged by
// evidence from the other shoots only.
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = join(process.cwd(), 'output', 'safeguard');
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { mergeEvidence, safeguard, shootEvidence } = await server.ssrLoadModule('/utils/cullingSafeguard.ts');
  const { buildCullingResult, computeSimilarityGroups } = await server.ssrLoadModule('/utils/cullingEngine.ts');
  const { applySimilarity } = await server.ssrLoadModule('/services/cullingGroups.ts');
  const shoots = [];
  for (const s of JSON.parse(await readFile(join(dir, 'shoots.json'), 'utf8'))) {
    const rows = (await readFile(join(dir, s.id + '.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => JSON.parse(l)).sort((a, b) => a.i - b.i);
    if (rows.length === s.photos) shoots.push(rows);
  }
  console.log('complete shoots', shoots.length, 'photos', shoots.flat().length, 'delivered', shoots.flat().filter(r => r.picked).length);
  const evidence = shoots.map(rows => shootEvidence(rows.map(r => ({ metrics: r.analysis.metrics, delivered: r.picked }))));
  // Duplicate proof needs the pixels; an unverified copy goes to review, never to rejection.
  const session = { group: async items => computeSimilarityGroups(items), verifyDuplicate: async () => false };
  for (const target of (process.env.TARGETS ?? 'full,print,web').split(',')) for (const mode of (process.env.MODES ?? 'auto,conservative,balanced,strict,0.005,0.01,0.02,0.03').split(',')) {
    let rejected = 0, lost = 0, covered = 0, shares = [], photos = 0, delivered = 0, worst = 0; const why = {}, levels = {};
    const lossLimit = Number(mode) || undefined, level = lossLimit ? 'auto' : mode;
    const pairs = {}, compare = process.argv.includes('--pairs');
    let correct = 0, comparable = 0;
    for (const [index, rows] of shoots.entries()) {
      const guard = lossLimit && safeguard(evidence.filter((_, i) => i !== index).reduce(mergeEvidence, undefined), target, lossLimit);
      const files = rows.map(r => ({ id: String(r.i), file: { name: `img_${String(r.i).padStart(5, '0')}.jpg` } }));
      const map = new Map(rows.map(r => [String(r.i), { ...buildCullingResult(r.analysis, 'sport', 'standard', target, level === 'auto' ? 'balanced' : level) }]));
      await applySimilarity(files, map, session, 'sport', target, level, undefined, guard?.blurLimit);
      if (compare) {
        // A time neighbour is no substitute for the frame the photographer chose.
        const picked = new Set(rows.filter(r => r.picked).map(r => String(r.i)));
        for (const [id, drop] of map) {
          if (!drop.repeatOf || picked.has(id) === picked.has(drop.repeatOf)) continue;
          const keep = map.get(drop.repeatOf);
          const retained = picked.has(drop.repeatOf);
          comparable++;
          if (retained) correct++;
          const a = keep.metrics.criteria?.values, b = drop.metrics.criteria?.values;
          if (!a || !b) continue;
          for (const key of ['clarity', 'subjectAtBorder', 'lightContrast', 'edgeSpread', 'subjectArea', 'backgroundHues', 'subjectSharpness']) {
            const delta = (a[key] - b[key]) * (retained ? 1 : -1);
            if (!Number.isFinite(delta) || !delta) continue;
            const counts = pairs[key] ??= [0, 0];
            counts[delta > 0 ? 0 : 1]++;
          }
        }
      }
      let here = 0; const picks = rows.filter(r => r.picked).length;
      const used = guard ? guard.blurLimit : map.values().next().value.strictness;
      levels[used] = (levels[used] ?? 0) + 1;
      for (const r of rows) {
        const v = map.get(String(r.i)); photos++; delivered += r.picked;
        if (v.decision !== 'reject') continue;
        rejected++; lost += r.picked; here += r.picked;
        for (const k of v.reasons.filter(x => /blur|exposure|clipped|alternative|behind|extra/.test(x))) { why[k] ??= [0, 0]; why[k][0]++; why[k][1] += r.picked; }
      }
      worst = Math.max(worst, here / picks); shares.push([...map.values()].filter(v => v.decision === 'reject').length / rows.length);
      const at = r => r.analysis.exif?.captureTimeMs, stays = rows.filter(r => map.get(String(r.i)).decision !== 'reject');
      covered += rows.filter(r => r.picked && stays.some(s => s === r || Math.abs(at(s) - at(r)) <= 5000)).length;
    }
    console.log(target.padEnd(6), mode.padEnd(12), `rejected ${rejected}/${photos} (${(100 * rejected / photos).toFixed(1)} %)`, `delivered rejected ${lost}/${delivered} (${(100 * lost / delivered).toFixed(1)} %)`,
      `moment stays ${(100 * covered / delivered).toFixed(1)} %`, `per shoot ${[0, 12, 25].map(k => (100 * shares.sort((a, b) => a - b)[k]).toFixed(0)).join('/')} %`, 'worst shoot', (100 * worst).toFixed(0) + ' %', level === 'auto' ? JSON.stringify(levels) : '');
    if (compare) console.log('delivered frame retained in split pairs', correct, '/', comparable, 'delivered higher/lower (ties excluded)', pairs);
    if (mode === 'auto' || process.argv.includes('--reasons')) for (const [k, [n, d]] of Object.entries(why)) console.log('     ', k.padEnd(34), 'rejected', n, 'of them delivered', d);
  }
} finally { await server.close(); }
