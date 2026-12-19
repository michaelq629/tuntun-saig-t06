import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { blendFight } from '../lib/head.mjs';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2), cut = args.indexOf('--'), sFiles = args.slice(0, cut), eFiles = args.slice(cut + 1);
const rd = (f) => { let t = fs.readFileSync(f); if (f.endsWith('.gz')) t = zlib.gunzipSync(t); return t.toString('utf8').trim().split('\n'); };
const E = new Map(eFiles.flatMap((f) => rd(f).map((l) => { const r = JSON.parse(l); return [r.name, r.emb]; })));
let head = null; const rows = [];
for (const f of sFiles) { const L = rd(f); head ||= JSON.parse(L[0]); for (const l of L.slice(1)) rows.push(JSON.parse(l)); }
let missing = 0;
for (const r of rows) { if (!r[1]) continue; const e = E.get(r[0]); if (!e) { missing++; continue; } r[13] = +blendFight(r[6], e).toFixed(4); }
if (missing) throw new Error(`${missing} pictures have no vector`);
head.columns = 'name,n,x,y,w,h,' + head.kinds.join(',') + ',blend'; head.blend = 'σ(0.5·logit(zero-shot fight) + 0.5·head(fp32 vector)), lib/head-fp32.json';
fs.writeFileSync(path.join(ROOT, 'eval', 'scores-fp32.jsonl.gz'), zlib.gzipSync([JSON.stringify(head), ...rows.map((r) => JSON.stringify(r))].join('\n') + '\n'));
console.log('wrote eval/scores-fp32.jsonl.gz', rows.length, 'pictures');
