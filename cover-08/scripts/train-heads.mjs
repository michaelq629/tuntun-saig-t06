import fs from 'node:fs';
import path from 'node:path';
import { score } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const P = JSON.parse(fs.readFileSync(path.join(here, 'lib', 'prompt-embeds.json'), 'utf8'));
const db = JSON.parse(fs.readFileSync(path.join(here, '.scratch', process.env.FEATS || 'feats.json'), 'utf8'));
const vec = (s) => new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer);
export const TUNING = ['cover', 'bundle', 'hanfu', 'cosplay', 'hatmask', 'ethnic', 'veil', 'normal', 'holdout', ...(process.env.POOL_EXTRA ? process.env.POOL_EXTRA.split(',') : [])];
const ALPHAS = [0, 0.3, 0.4, 0.5];
const MAX_CV_FP_BUNDLE = process.env.BUNDLE_MAX_FP ? Number(process.env.BUNDLE_MAX_FP) : null;
const logit = (p) => { const q = Math.min(1 - 1e-6, Math.max(1e-6, p)); return Math.log(q / (1 - q)); };
const sig = (z) => 1 / (1 + Math.exp(-z));

export function samples(task) {
  const crop = task === 'cover' ? 'head' : 'body', out = [];
  for (const set of TUNING) {
    const idx = JSON.parse(fs.readFileSync(path.join(here, 'samples', set, 'index.json'), 'utf8'));
    for (const it of idx.items) {
      const d = db[`${set}/${it.file}`]; if (!d || !d.persons.length) continue;
      const img = `${set}/${it.file}`, group = `${it.kind}|${it.zh}`;
      const add = (x, y) => out.push({ img, group, x, y, zs: logit(score(x, P[crop], task)) });
      const es = d.persons.map((p) => vec(p[crop]));
      if (it.label === task) add(es[0], 1); else es.forEach((x) => add(x, 0));
    }
  }
  return out;
}
export function fit(data, lambda = 1e-2, epochs = 300, lr = 0.5) {
  const D = data[0].x.length, w = new Float64Array(D); let b = 0;
  const np = data.filter((d) => d.y).length, nn = data.length - np;
  const cw = { 1: data.length / (2 * np), 0: data.length / (2 * nn) };
  for (let ep = 0; ep < epochs; ep++) {
    const g = new Float64Array(D); let gb = 0;
    for (const d of data) {
      let z = b; for (let i = 0; i < D; i++) z += w[i] * d.x[i] * 20;
      const e = (sig(z) - d.y) * cw[d.y];
      for (let i = 0; i < D; i++) g[i] += e * d.x[i] * 20; gb += e;
    }
    for (let i = 0; i < D; i++) w[i] -= lr * (g[i] / data.length + lambda * w[i]);
    b -= lr * gb / data.length;
  }
  return { w: Array.from(w, (v) => +(v * 20).toFixed(6)), b: +b.toFixed(6) };
}
export const probeLogit = (h, x) => { let z = h.b; for (let i = 0; i < h.w.length; i++) z += h.w[i] * x[i]; return z; };
const blend = (a, zs, pl) => sig(a * zs + (1 - a) * pl);

if (import.meta.url === `file://${process.argv[1]}`) {
  const heads = {}, cvOut = { rule: 'group-by-description leave-one-out; min(misses+false alarms); ties → larger α, middle threshold' };
  for (const task of ['cover', 'bundle']) {
    const data = samples(task), groups = [...new Set(data.map((d) => d.group))];
    const perImg = new Map();
    for (const g of groups) {
      const h = fit(data.filter((d) => d.group !== g));
      for (const d of data.filter((x) => x.group === g)) {
        const r = perImg.get(d.img) || { y: 0, cand: [] };
        r.y = r.y || d.y; r.cand.push([d.zs, probeLogit(h, d.x)]); perImg.set(d.img, r);
      }
    }
    const rows = [...perImg.entries()];
    const table = [];
    let best = null;
    for (const a of ALPHAS) {
      const sc = rows.map(([img, r]) => [img, r.y, Math.max(...r.cand.map(([zs, pl]) => blend(a, zs, pl)))]);
      const nNeg = sc.filter(([, y]) => !y).length;
      const grid = []; for (let t = 0.3; t <= 0.951; t += 0.05) grid.push({ t: +t.toFixed(2), e: sc.filter(([, y, s]) => (y ? s < t : s >= t)).length, miss: sc.filter(([, y, s]) => y && s < t).length, fp: sc.filter(([, y, s]) => !y && s >= t).length });
      const maxFp = task === 'bundle' ? MAX_CV_FP_BUNDLE : null;
      const allowed = maxFp == null ? grid : grid.filter((g) => g.fp / nNeg <= maxFp);
      const score0 = (g) => (maxFp == null ? g.e : g.miss);
      const minE = Math.min(...allowed.map(score0)), tied = allowed.filter((g) => score0(g) === minE);
      const thr = +((tied[0].t + tied.at(-1).t) / 2).toFixed(3);
      const miss = sc.filter(([, y, s]) => y && s < thr).length, fp = sc.filter(([, y, s]) => !y && s >= thr).length;
      table.push({ alpha: a, thr, errors: minE, miss, pos: sc.filter(([, y]) => y).length, fp, neg: sc.filter(([, y]) => !y).length,
        wrong: sc.filter(([, y, s]) => (y ? s < thr : s >= thr)).map(([img, y, s]) => `${y ? 'miss' : 'FP'} ${img} ${s.toFixed(2)}`) });
      if (!best || minE <= best.errors) best = { alpha: a, thr, errors: minE, sc };
    }
    for (const r of table) console.log(task, `α=${r.alpha}`, `thr=${r.thr}`, `miss ${r.miss}/${r.pos}`, `FP ${r.fp}/${r.neg}`, r.wrong.join(' '));
    console.log(`  → ${task}: α=${best.alpha}, threshold ${best.thr} (${best.errors} errors, grouped CV)`);
    const h = fit(data);
    heads[task] = { ...h, alpha: best.alpha, thr: best.thr, trainedOn: { images: perImg.size, groups: groups.length, crops: data.length, positives: rows.filter(([, r]) => r.y).length } };
    cvOut[task] = Object.fromEntries(best.sc.map(([img, , s]) => [img, +s.toFixed(3)]));
    (cvOut.table ||= {})[task] = table.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'wrong')));
  }
  fs.writeFileSync(process.env.HEADS_OUT || path.join(here, 'lib', 'heads.json'), JSON.stringify(heads));
  fs.writeFileSync(process.env.CV_OUT || path.join(here, 'eval', 'cv.json'), JSON.stringify({ ...cvOut, thresholds: { cover: heads.cover.thr, bundle: heads.bundle.thr }, alpha: { cover: heads.cover.alpha, bundle: heads.bundle.alpha } }));
  console.log('wrote lib/heads.json + eval/cv.json', heads.cover.trainedOn, heads.bundle.trainedOn);
}
