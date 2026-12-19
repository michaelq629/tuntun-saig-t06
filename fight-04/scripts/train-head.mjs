import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const EMB = new Map(zlib.gunzipSync(fs.readFileSync(process.argv[2])).toString('utf8').trim().split('\n').map((l) => { const r = JSON.parse(l); return [r.name, r.emb]; }));
const X = [], y = [];
for (const d of fs.readdirSync(path.join(ROOT, 'samples')).sort()) {
  const f = path.join(ROOT, 'samples', d, 'index.json'); if (!fs.existsSync(f)) continue;
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (m.aug || !['tune', 'holdout', 'holdout2'].includes(m.split)) continue;
  m.frames.forEach((fr, i) => { const e = EMB.get(`${d}/${fr}`), l = m.label === 'fight' ? (i >= 8 ? 1 : i < 3 ? 0 : null) : 0; if (e && l != null) { X.push(e); y.push(l); } });
}
const d = 512, w = new Float64Array(d), n = X.length, pos = y.reduce((a, v) => a + v, 0), wp = n / (2 * pos), wn = n / (2 * (n - pos)), l2 = 1e-3;
let b = 0;
for (let ep = 0; ep < 300; ep++) {
  const g = new Float64Array(d); let gb = 0;
  for (let i = 0; i < n; i++) { let z = b; for (let j = 0; j < d; j++) z += w[j] * X[i][j]; const er = (1 / (1 + Math.exp(-z)) - y[i]) * (y[i] ? wp : wn); for (let j = 0; j < d; j++) g[j] += er * X[i][j]; gb += er; }
  for (let j = 0; j < d; j++) w[j] -= (g[j] / n + l2 * w[j]); b -= gb / n;
}
fs.writeFileSync(path.join(ROOT, 'lib', 'head-fp32.json'), JSON.stringify({ w: Array.from(w, (v) => +v.toFixed(5)), b: +b.toFixed(5), blend: 0.5, l2, trainedOn: { splits: ['tune', 'holdout', 'holdout2'], frames: n, conflict: pos, model: 'clip-vision.onnx (fp32)', labels: 'fight seq frames ≥8 → 1, <3 → 0; all frames of other kinds → 0' } }));
console.log('wrote lib/head-fp32.json', n, 'frames', pos, 'conflict');
