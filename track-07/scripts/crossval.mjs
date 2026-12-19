// Honesty check for the tuned settings: leave-one-target-out. For each of the 8 targets, pick the CLIP weight and
// z cut-off that maximise F1 on the OTHER 7 targets, then score the held-out target with them. Writes eval/crossval.json.
import fs from 'node:fs';
import path from 'node:path';
import { loadLibrary, TH } from '../lib/library.mjs';
import { evaluate } from '../lib/evaluate.mjs';
import { WEIGHTS } from '../lib/track.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = loadLibrary(path.join(ROOT, 'library'));
const truth = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/targets.json'), 'utf8'));
const grid = [];
for (const wc of [0.5, 0.6, 0.65, 0.7, 0.75, 0.8]) for (const z of [2, 2.2, 2.3, 2.4, 2.5, 2.75, 3]) {
  WEIGHTS.clip = wc; WEIGHTS.layout = +(1 - wc).toFixed(2);
  grid.push({ wc, z, rows: evaluate(lib, truth, { ...TH, z }).rows });
}
const agg = (rows) => { const f = rows.reduce((s, r) => s + r.found, 0), w = rows.reduce((s, r) => s + r.want, 0), h = rows.reduce((s, r) => s + r.hits, 0); return { f, w, h }; };
let F = 0, W = 0, H = 0; const folds = [];
for (const t of truth.targets) {
  const best = grid.map((g) => { const a = agg(g.rows.filter((r) => r.target !== t.id)); const R = a.f / a.w, P = a.h ? a.f / a.h : 1; return { g, f1: (2 * R * P) / (R + P || 1) }; }).sort((a, b) => b.f1 - a.f1)[0].g;
  const a = agg(best.rows.filter((r) => r.target === t.id)); F += a.f; W += a.w; H += a.h;
  folds.push({ heldOut: t.id, wc: best.wc, z: best.z, found: a.f, want: a.w, hits: a.h });
}
const out = { recall: F / W, precision: H ? F / H : 1, found: F, want: W, hits: H, folds };
console.log(folds.map((x) => `${x.heldOut}: clip ${x.wc} z ${x.z} → ${x.found}/${x.want} (${x.hits} hits)`).join('\n'));
console.log(`leave-one-target-out: recall ${(out.recall * 100).toFixed(1)}% precision ${(out.precision * 100).toFixed(1)}%`);
fs.writeFileSync(path.join(ROOT, 'eval/crossval.json'), JSON.stringify(out, null, 1));
