import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, CFG, HEADS } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const r = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'results.json'), 'utf8'));
const N = Number(process.argv[2]) || 12, rows = r.rows.filter((_, i) => i % Math.ceil(r.rows.length / N) === 0).slice(0, N);
let max = 0, flips = 0;
for (const row of rows) {
  const a = await analyze(fs.readFileSync(path.join(here, 'samples', row.set, row.file)));
  const j = a.persons.filter((p) => p.head);
  const c = Math.max(0, ...j.map((p) => p.head.cover)), b = Math.max(0, ...j.map((p) => p.body.bundle));
  const d = Math.max(Math.abs(c - row.cover), Math.abs(b - row.bundle)); max = Math.max(max, d);
  if ((c >= HEADS.cover.thr) !== row.hitCover || (b >= HEADS.bundle.thr) !== row.hitBundle) flips++;
  console.log(row.file, 'here', c, b, 'there', row.cover, row.bundle, 'Δ', d.toFixed(4));
}
console.log(JSON.stringify({ machine: `${os.cpus()[0].model}, ${os.arch()}`, model: CFG.visModel, images: rows.length, maxDiff: +max.toFixed(5), decisionFlips: flips, ok: max < 1e-3 && flips === 0 }));
