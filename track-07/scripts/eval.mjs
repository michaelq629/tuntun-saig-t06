// Accuracy self-test: 8 targets x 4 starting sightings = 32 searches over the full index (no model needed,
// the index already holds every region's vectors). Sweeps the confident threshold and writes eval/results.json.
// Usage: node scripts/eval.mjs
import fs from 'node:fs';
import path from 'node:path';
import { loadLibrary, TH } from '../lib/library.mjs';
import { evaluate } from '../lib/evaluate.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = loadLibrary(path.join(ROOT, 'library'));
const truth = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/targets.json'), 'utf8'));
const sweep = [];
for (let t = 1.5; t <= 4.0001; t += 0.25) {
  const r = evaluate(lib, truth, { ...TH, z: t });
  sweep.push({ th: +t.toFixed(2), recall: +r.recall.toFixed(3), precision: +r.precision.toFixed(3), hits: r.hits, orderOk: r.orderOk });
  console.log(`th ${t.toFixed(2)}  recall ${(r.recall * 100).toFixed(1)}%  precision ${(r.precision * 100).toFixed(1)}%  hits ${r.hits}  order ${r.orderOk}/${r.queries}`);
}
const main = evaluate(lib, truth);
for (const row of main.rows) console.log(row.target, row.query, `${row.found}/${row.want}`, 'wrong', row.wrong.join(','), row.order ? 'order ok' : 'ORDER', `possible ${row.possible}`);
console.log(`\nAT z>=${TH.z}: recall ${(main.recall * 100).toFixed(1)}% (${main.found}/${main.want}) precision ${(main.precision * 100).toFixed(1)}% (${main.found}/${main.hits}) order ${main.orderOk}/${main.queries} slowest ${main.maxMs.toFixed(1)} ms`);
fs.mkdirSync(path.join(ROOT, 'eval'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'eval/results.json'), JSON.stringify({ at: new Date().toISOString(), th: TH, recall: main.recall, precision: main.precision, found: main.found, want: main.want, hits: main.hits, orderOk: main.orderOk, queries: main.queries, slowestMs: main.maxMs, sweep, rows: main.rows }, null, 1));
