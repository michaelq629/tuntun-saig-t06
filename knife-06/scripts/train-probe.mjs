import fs from 'node:fs';

const [dumpFile, poolFile, out = 'lib/probe.json'] = process.argv.slice(2);
const readDump = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const dump = readDump(dumpFile).concat(process.env.AUGDUMP ? readDump(process.env.AUGDUMP).filter((d) => d.set.startsWith('train:')) : []);
const POOL = JSON.parse(fs.readFileSync(poolFile, 'utf8'));
const SRCS = (process.env.SRCS || 'hand,waist').split(','), PERSONS = Number(process.env.PERSONS || 2);
const OBJ = ['knife', 'baseball bat', 'scissors', 'toothbrush', 'cell phone', 'fork', 'spoon'], MAXOBJ = 2;
const TRAIN = (d) => ['conceal', 'blade', 'confuser'].includes(d.set) || d.set.startsWith('train:');
const crops = (d) => d.crops.filter((c) => SRCS.includes(c.src) && (c.person === undefined || c.person < PERSONS));
const pos = POOL.filter((p) => p.k === 'blade' || p.k === 'partial').map((p) => Float32Array.from(p.v));
const zs = (e) => { let m = -1; for (const v of pos) { let s = 0; for (let i = 0; i < 512; i++) s += v[i] * e[i]; m = Math.max(m, s); } return m; };
const X = [], Y = [];
for (const d of dump.filter(TRAIN)) {
  const cs = crops(d); if (!cs.length) continue;
  const vecs = cs.flatMap((c) => (c.g ? [c.e, c.g] : [c.e]));
  if (d.blade) {
    const ranked = cs.map((c) => [Math.max(zs(c.e), c.g ? zs(c.g) : -1), c]).sort((a, b) => b[0] - a[0]);
    const top = ranked[0][1]; X.push(top.e); Y.push(1); if (top.g) { X.push(top.g); Y.push(1); }
    for (const [, c] of ranked) if (c.person !== undefined && top.person !== undefined && c.person !== top.person) { X.push(c.e); Y.push(0); }
  }
  else for (const e of vecs) { X.push(e); Y.push(0); }
}
const nP = Y.filter((y) => y).length, nN = Y.length - nP;
const wP = Y.length / (2 * nP), wN = Y.length / (2 * nN), L2 = Number(process.env.L2 || 1e-3), LR = 2, SCALE = 10;
let w = new Float64Array(512), b = 0;
for (let ep = 0; ep < 1500; ep++) {
  const gw = new Float64Array(512); let gb = 0;
  for (let i = 0; i < X.length; i++) {
    let z = b; const x = X[i]; for (let j = 0; j < 512; j++) z += w[j] * x[j] * SCALE;
    const p = 1 / (1 + Math.exp(-z)), g = (p - Y[i]) * (Y[i] ? wP : wN);
    for (let j = 0; j < 512; j++) gw[j] += g * x[j] * SCALE; gb += g;
  }
  for (let j = 0; j < 512; j++) w[j] -= LR * (gw[j] / X.length + L2 * w[j]);
  b -= LR * gb / X.length;
}
const ZP = JSON.parse(fs.readFileSync(new URL('../lib/prompt-embeds.json', import.meta.url)));
const zsScore = (e) => { const l = ZP.map((p) => { let s2 = 0; for (let i = 0; i < 512; i++) s2 += p.v[i] * e[i]; return 100 * s2; }); const m = Math.max(...l); let Z = 0, B = 0; l.forEach((x, i) => { const q = Math.exp(x - m); Z += q; if (ZP[i].k === 'blade') B += q; }); return B / Z; };
const pf = (e) => { let z = b; for (let j = 0; j < 512; j++) z += w[j] * e[j] * SCALE; return 1 / (1 + Math.exp(-z)); };
const tune = dump.filter(TRAIN).filter((d) => !d.set.startsWith('aug:')).map((d) => {
  const cs = crops(d).concat(d.crops.filter((c) => c.src === 'object' && OBJ.includes(c.kind)).slice(0, MAXOBJ)), hand = d.crops.filter((c) => c.src === 'hand' && c.person < PERSONS);
  return { y: d.blade, p: Math.max(0, ...cs.map((c) => pf(c.e))), z: Math.max(0, ...hand.map((c) => zsScore(c.e))) };
});
let best = { t: 0.5, rec: -1 };
for (let t = 0.5; t < 0.999; t += 0.005) {
  const hit = (r) => r.p >= t || r.z >= 0.5, P = tune.filter((r) => r.y), N = tune.filter((r) => !r.y);
  const fp = N.filter(hit).length / N.length, rec = P.filter(hit).length / P.length;
  if (fp <= 0.025 && rec > best.rec) best = { t: +t.toFixed(3), rec, fp };
}
const offset = -Math.log(best.t / (1 - best.t));
console.log('calibration on tuning set:', best);
fs.writeFileSync(out, JSON.stringify({ calibration: best, offset: +offset.toFixed(4), about: 'logistic regression on Chinese-CLIP ViT-B/16 image embeddings (x10); trained by scripts/train-probe.mjs on the tuning sets only', srcs: SRCS, persons: PERSONS, objKinds: OBJ, maxObj: MAXOBJ, scale: SCALE, b: +b.toFixed(5), w: Array.from(w, (v) => +v.toFixed(5)), trainedOn: { positives: nP, negatives: nN } }));
console.log(`trained on ${nP} positive / ${nN} negative crops → ${out}`);
