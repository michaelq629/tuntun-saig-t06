import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { loadFp32Scores } from '../lib/scorefile.mjs';
import { runEvents, DEFAULTS } from '../public/rules.js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const E = new Map(zlib.gunzipSync(fs.readFileSync(process.argv[2])).toString('utf8').trim().split('\n').map((l) => { const r = JSON.parse(l); return [r.name, r.emb]; }));
const S = loadFp32Scores(), H0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'lib', 'head-fp32.json'), 'utf8'));
const SPL = ['tune', 'holdout', 'holdout2'], meta = {}, seqs = [];
for (const d of fs.readdirSync(path.join(ROOT, 'samples')).sort()) { const f = path.join(ROOT, 'samples', d, 'index.json'); if (!fs.existsSync(f)) continue; const m = JSON.parse(fs.readFileSync(f, 'utf8')); if (m.aug || !SPL.includes(m.split)) continue; meta[d] = m; seqs.push(d); }
const dot = (a, b) => { let x = 0; for (let i = 0; i < 512; i++) x += a[i] * b[i]; return x; };
const lab = (s, i) => (meta[s].label === 'fight' ? (i >= 8 ? 1 : i < 3 ? 0 : null) : 0);
function train(X, y) { const w = new Float64Array(512), n = X.length, pos = y.reduce((a, v) => a + v, 0), wp = n / (2 * pos), wn = n / (2 * (n - pos)); let b = 0;
  for (let ep = 0; ep < 300; ep++) { const g = new Float64Array(512); let gb = 0; for (let i = 0; i < n; i++) { const er = (1 / (1 + Math.exp(-(b + dot(w, X[i])))) - y[i]) * (y[i] ? wp : wn); for (let j = 0; j < 512; j++) g[j] += er * X[i][j]; gb += er; } for (let j = 0; j < 512; j++) w[j] -= g[j] / n + H0.l2 * w[j]; b -= gb / n; }
  return { w, b }; }
const logit = (p) => Math.log(Math.max(1e-6, p) / Math.max(1e-6, 1 - p));
const FOLDS = 6, scores = {};
for (let f = 0; f < FOLDS; f++) {
  const X = [], y = [];
  seqs.forEach((s, si) => { if (si % FOLDS !== f) meta[s].frames.forEach((fr, i) => { const e = E.get(`${s}/${fr}`), l = lab(s, i); if (e && l != null) { X.push(e); y.push(l); } }); });
  const h = train(X, y);
  seqs.forEach((s, si) => { if (si % FOLDS === f) scores[s] = meta[s].frames.map((fr) => { const e = E.get(`${s}/${fr}`), z = S.get(`${s}/${fr}`); return e && z ? 1 / (1 + Math.exp(-(H0.blend * logit(z.zs) + (1 - H0.blend) * (h.b + dot(h.w, e))))) : 0; }); });
}
let F = 0, found = 0, N = 0, fa = 0; const wrong = [];
for (const s of seqs) { const ev = runEvents(scores[s], { total: scores[s].length }).length > 0, L = meta[s].label;
  if (L === 'fight') { F++; if (ev) found++; else wrong.push(s); } else if (['play', 'hug', 'perform'].includes(L)) { N++; if (ev) { fa++; wrong.push(s); } } }
const out = { method: `${FOLDS}-fold cross-validation by sequence on ${SPL.join(' + ')}; rule ≥${DEFAULTS.threshold * 100}% on ${DEFAULTS.k} of ${DEFAULTS.m}`, fights: F, found, recall: +(found / F).toFixed(3), rubricN: N, rubricFa: fa, rubricRate: +(fa / N).toFixed(3), wrong };
fs.writeFileSync(path.join(ROOT, 'eval', 'cv-head.json'), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
