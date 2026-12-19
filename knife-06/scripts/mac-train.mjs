import fs from 'node:fs';
import path from 'node:path';

process.env.KNIFE_WAIST_PERSONS = '2';
const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { decodeJpeg } = await import('../lib/image.mjs');
const { detectObjects, embedCrops, candidates } = await import('../lib/detect.mjs');
const { AUG, rng } = await import('../lib/augment.mjs');
const POOL = JSON.parse(fs.readFileSync(path.join(here, 'lib', 'explain-embeds.json'), 'utf8')).filter((p) => p.k === 'blade' || p.k === 'partial');
const ORIG = JSON.parse(fs.readFileSync(path.join(here, 'lib', 'probe.orig.json'), 'utf8'));
const AUG_N = Number(process.env.AUG_N || 8), CONDS = Object.keys(AUG), SCALE = 10;
const zs = (e) => Math.max(...POOL.map((p) => { let s = 0; for (let i = 0; i < 512; i++) s += p.v[i] * e[i]; return s; }));
const log = (...a) => process.stderr.write(`${a.join(' ')}\n`);

const X = [], Y = [], VAL = [];
let n = 0; const t0 = Date.now();
for (const set of ['blade', 'confuser', 'conceal']) {
  const items = JSON.parse(fs.readFileSync(path.join(here, 'samples', set, 'index.json'), 'utf8')).items;
  for (const it of items.slice(0, Number(process.env.LIMIT_PICS) || Infinity)) {
    const img = decodeJpeg(fs.readFileSync(path.join(here, 'samples', set, it.file)));
    const { cands } = candidates(img, await detectObjects(img));
    if (!cands.length) continue;
    const boxes = cands.map((c) => c.box), val = n % 5 === 0; n++;
    const clean = await embedCrops(img, boxes);
    let label = cands.map(() => 0);
    if (it.blade) {
      const best = clean.map((e, i) => [zs(e), i]).sort((a, b) => b[0] - a[0])[0][1], bp = cands[best].person;
      label = cands.map((c, i) => (i === best ? 1 : c.person !== undefined && bp !== undefined && c.person !== bp ? 0 : -1));
    }
    const R = rng(1000 + n), versions = [clean];
    for (let v = 0; v < AUG_N; v++) versions.push(await embedCrops(AUG[CONDS[(n + v) % CONDS.length]](img, R), boxes));
    for (const E of versions) E.forEach((e, i) => { if (label[i] >= 0) { X.push(Float32Array.from(e, (x) => x * SCALE)); Y.push(label[i]); VAL.push(val); } });
    if (n % 10 === 0) log(`features: ${n} pictures, ${X.length} crops, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}
log(`features done: ${n} tuning pictures × ${AUG_N + 1} versions → ${X.length} labelled crops (${Y.filter(Boolean).length} positive)`);

function train({ hidden, l2, lr, epochs, seed }) {
  const R = rng(seed), D = 512, H = hidden;
  const P = H ? { W1: Float32Array.from({ length: H * D }, () => (R() - 0.5) * 2 * Math.sqrt(6 / (D + H))), b1: new Float32Array(H), w2: Float32Array.from({ length: H }, () => (R() - 0.5) * 0.2), b2: new Float32Array(1) }
    : { w: new Float32Array(D), b: new Float32Array(1) };
  const keys = Object.keys(P), m = Object.fromEntries(keys.map((k) => [k, new Float32Array(P[k].length)])), v = Object.fromEntries(keys.map((k) => [k, new Float32Array(P[k].length)]));
  const tr = X.map((_, i) => i).filter((i) => !VAL[i]), va = X.map((_, i) => i).filter((i) => VAL[i]);
  const nP = tr.filter((i) => Y[i]).length, nN = tr.length - nP, wP = tr.length / (2 * nP), wN = tr.length / (2 * nN);
  const a = new Float32Array(H);
  const fwd = (x) => { if (!H) { let z = P.b[0]; for (let j = 0; j < D; j++) z += P.w[j] * x[j]; return z; } let z = P.b2[0]; for (let k = 0; k < H; k++) { let s = P.b1[k]; const o = k * D; for (let j = 0; j < D; j++) s += P.W1[o + j] * x[j]; a[k] = s > 0 ? s : 0; z += P.w2[k] * a[k]; } return z; };
  const loss = (idx) => { let L = 0, W = 0; for (const i of idx) { const z = fwd(X[i]), p = 1 / (1 + Math.exp(-z)), w = Y[i] ? wP : wN; L -= w * Math.log(Y[i] ? p + 1e-9 : 1 - p + 1e-9); W += w; } return L / W; };
  let best = { vl: Infinity, ep: 0, P: null }, step = 0;
  for (let ep = 1; ep <= epochs; ep++) {
    const g = Object.fromEntries(keys.map((k) => [k, new Float32Array(P[k].length)]));
    for (const i of tr) {
      const x = X[i], z = fwd(x), d = (1 / (1 + Math.exp(-z)) - Y[i]) * (Y[i] ? wP : wN);
      if (!H) { for (let j = 0; j < D; j++) g.w[j] += d * x[j]; g.b[0] += d; continue; }
      g.b2[0] += d;
      for (let k = 0; k < H; k++) { if (a[k] <= 0) continue; g.w2[k] += d * a[k]; const dk = d * P.w2[k], o = k * D; g.b1[k] += dk; for (let j = 0; j < D; j++) g.W1[o + j] += dk * x[j]; }
    }
    step++;
    for (const k of keys) {
      const p = P[k], gg = g[k], mm = m[k], vv = v[k];
      for (let j = 0; j < p.length; j++) {
        const gr = gg[j] / tr.length + (k === 'w' || k === 'W1' || k === 'w2' ? l2 * p[j] : 0);
        mm[j] = 0.9 * mm[j] + 0.1 * gr; vv[j] = 0.999 * vv[j] + 0.001 * gr * gr;
        p[j] -= (lr * (mm[j] / (1 - 0.9 ** step))) / (Math.sqrt(vv[j] / (1 - 0.999 ** step)) + 1e-8);
      }
    }
    if (ep % 5 === 0) { const vl = loss(va); if (vl < best.vl) best = { vl, ep, P: Object.fromEntries(keys.map((k) => [k, Float32Array.from(P[k])])) }; }
  }
  return { ...best, trainLoss: loss(tr) };
}
const r6 = (a) => Array.from(a, (x) => +x.toFixed(6));
const meta = { scale: 1, srcs: ORIG.srcs, persons: ORIG.persons, objKinds: ORIG.objKinds, maxObj: ORIG.maxObj, offset: 0, augN: AUG_N, trainedOn: { pictures: n, crops: X.length, positives: Y.filter(Boolean).length } };
const lin = train({ hidden: 0, l2: Number(process.env.L2_LIN || 1e-3), lr: 0.01, epochs: Number(process.env.EP_LIN || 300), seed: 1 });
fs.writeFileSync(path.join(here, 'lib', 'probe-lin.json'), JSON.stringify({ ...meta, about: 'linear layer on CLIP vectors ×10, tuning pictures + augmented copies (scripts/mac-train.mjs)', w: r6(lin.P.w.map((x) => x * SCALE)), b: +lin.P.b[0].toFixed(6), valLoss: +lin.vl.toFixed(4), bestEpoch: lin.ep }));
log(`linear: best val loss ${lin.vl.toFixed(4)} at epoch ${lin.ep}, train loss ${lin.trainLoss.toFixed(4)}`);
const mlp = train({ hidden: Number(process.env.HIDDEN || 64), l2: Number(process.env.L2_MLP || 1e-3), lr: 0.003, epochs: Number(process.env.EP_MLP || 300), seed: 2 });
fs.writeFileSync(path.join(here, 'lib', 'probe-mlp.json'), JSON.stringify({ ...meta, about: 'MLP 512→64→1 (ReLU) on CLIP vectors ×10, tuning pictures + augmented copies (scripts/mac-train.mjs)', W1: r6(mlp.P.W1.map((x) => x * SCALE)), b1: r6(mlp.P.b1), w2: r6(mlp.P.w2), b2: +mlp.P.b2[0].toFixed(6), valLoss: +mlp.vl.toFixed(4), bestEpoch: mlp.ep }));
log(`mlp: best val loss ${mlp.vl.toFixed(4)} at epoch ${mlp.ep}, train loss ${mlp.trainLoss.toFixed(4)}`);
console.log(JSON.stringify({ train: { pictures: n, crops: X.length, positives: Y.filter(Boolean).length, seconds: Math.round((Date.now() - t0) / 1000), linear: { valLoss: +lin.vl.toFixed(4), epoch: lin.ep }, mlp: { valLoss: +mlp.vl.toFixed(4), epoch: mlp.ep } } }));
