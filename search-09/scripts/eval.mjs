// Accuracy + speed self-test on the built-in library. Compares ranking variants (to show what each step
// adds) and writes eval/results.json, which the 说明 page and the judge demo read.
// Usage: node scripts/eval.mjs
import fs from 'node:fs';
import path from 'node:path';
import { Library } from '../lib/library.mjs';
import { evaluate } from '../lib/evaluate.mjs';
import { DEFAULTS } from '../lib/rank.mjs';
import { load } from '../lib/models.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = new Library({ builtinDir: path.join(ROOT, 'library'), dataDir: path.join(ROOT, 'data-eval') }).init();
const { queries } = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval/queries.json'), 'utf8'));
const truth = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'library/manifest.json'), 'utf8')).images.map((im) => [im.id, im]));
await load();
await lib.search('预热', {}); // first ONNX run allocates buffers; not part of a query

const variants = [
  ['整图 CLIP（基线） / whole image only', { ...DEFAULTS, frameOnly: true, partWeight: 0 }],
  ['+ 逐人裁剪 / + per-person crops', { ...DEFAULTS, partWeight: 0 }],
  ['+ 分句打分（采用） / + split parts (used)', DEFAULTS],
];
const out = { builtAt: new Date().toISOString(), images: lib.builtin.length, people: lib.builtin.reduce((s, e) => s + e.persons.length, 0), variants: [] };
for (const [name, opts] of variants) {
  const r = await evaluate(lib, queries, truth, { rankOpts: opts });
  out.variants.push({ name, hits: r.hits, top1: r.top1, mainPrecision: r.mainPrecision, total: r.total, medianMs: r.medianMs, maxMs: r.maxMs });
  console.log(`${name.padEnd(40)} top-5 ${r.hits}/${r.total}  top-1 ${r.top1}/${r.total}  main-grid precision ${r.mainCorrect}/${r.mainShown}  median ${r.medianMs} ms  max ${r.maxMs} ms`);
  if (opts === DEFAULTS) out.result = r;
}
for (const row of out.result.rows) console.log(`${row.hit ? '✓' : '✗'} ${row.id} first hit #${row.firstHitRank} of ${row.relevant}  main ${row.mainCorrect}/${row.mainShown}  ${row.q}  -> "${row.parsed.text}" ${row.parsed.from || ''}-${row.parsed.to || ''} ${row.parsed.camera || ''}`);
fs.writeFileSync(path.join(ROOT, 'eval/results.json'), JSON.stringify(out, null, 1));
