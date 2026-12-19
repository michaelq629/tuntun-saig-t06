import fs from 'node:fs';
import path from 'node:path';
import { analyzeWithEmb, groupPersons, CFG } from '../lib/detect.mjs';
import { iou } from '../lib/image.mjs';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'eval', 'features.jsonl');
const read = () => (fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const done = new Set(read().map((r) => r.name));
const only = process.argv[2];
for (const set of fs.readdirSync(path.join(ROOT, 'samples')).sort()) {
  if (only && !set.startsWith(only)) continue;
  const idx = path.join(ROOT, 'samples', set, 'index.json');
  if (!fs.existsSync(idx)) continue;
  for (const f of JSON.parse(fs.readFileSync(idx, 'utf8')).frames) {
    const name = `samples/${set}/${f}`;
    if (done.has(name)) continue;
    const r = await analyzeWithEmb(fs.readFileSync(path.join(ROOT, 'samples', set, f)));
    fs.appendFileSync(OUT, JSON.stringify({ name, v: CFG.cacheKey, ...r }) + '\n');
  }
  console.log(set, 'ok');
}
let fixed = 0, reordered = 0;
const rows = read();
for (const r of rows) {
  if (r.v === CFG.cacheKey) continue;
  const want = groupPersons(r.persons.map((p) => ({ box: p.box, score: p.score })));
  const g0 = want[0];
  const j = g0 ? r.groups.findIndex((g) => iou(g.box, g0.box) > 0.98) : -1;
  if (r.persons.length < 12 && (!g0 ? r.groups.length === 0 : j >= 0)) {
    if (g0 && j > 0) { r.groups = [r.groups[j]]; r.emb = [r.emb[0], r.emb[j + 1]]; reordered++; }
    else if (r.groups.length > CFG.maxGroups) { r.groups = r.groups.slice(0, CFG.maxGroups); r.emb = r.emb.slice(0, 1 + CFG.maxGroups); }
    r.v = CFG.cacheKey; continue;
  }
  Object.assign(r, await analyzeWithEmb(fs.readFileSync(path.join(ROOT, r.name))), { v: CFG.cacheKey });
  fixed++;
}
fs.writeFileSync(OUT + '.tmp', rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); fs.renameSync(OUT + '.tmp', OUT);
console.log(`aligned: ${reordered} reordered, ${fixed} recomputed, ${rows.length} total`);
