import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, CFG } from '../lib/detect.mjs';
import { hits, DEFAULT_THRESHOLD } from '../public/rules.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const S = path.join(here, 'samples');
const THR = DEFAULT_THRESHOLD;
const LIMIT = Number(process.env.EVAL_LIMIT) || Infinity;
const rows = [];
const times = [], cpus = [];
const run = async (file, meta) => {
  const r = await analyze(fs.readFileSync(file));
  times.push(r.ms.total); cpus.push(r.ms.cpu);
  const best = [...r.cands].sort((a, b) => b.blade - a.blade)[0];
  const row = { ...meta, cpu: r.ms.cpu, score: best ? best.blade : 0, alt: best?.alt, altP: best?.altP, src: best?.src, detKind: best?.kind, ms: r.ms.total, n: r.cands.length };
  row.zsMax = Math.max(0, ...r.cands.filter((c) => c.src === 'hand').map((c) => c.zeroShot));
  row.logit = Math.max(-99, ...r.cands.map((c) => c.logit));
  const H = hits(r, THR);
  row.hit = H.length > 0; row.where = H[0]?.src || null; row.partialHit = !!H[0]?.partial;
  rows.push(row); process.stderr.write(`${row.hit === row.blade ? '.' : 'x'}`);
  return row;
};
const load0 = os.loadavg()[0].toFixed(1);
const PREV = process.argv.includes('--rows') ? JSON.parse(fs.readFileSync(path.join(here, 'eval', 'results.json'), 'utf8')) : null;
if (PREV) { rows.push(...PREV.rows); times.push(...PREV.rows.map((r) => r.ms)); cpus.push(...PREV.rows.map((r) => r.cpu ?? PREV.timing.cpuP50)); }
else for (const set of ['blade', 'confuser', 'holdout', 'conceal', 'conceal2', 'edge']) {
  const idx = JSON.parse(fs.readFileSync(path.join(S, set, 'index.json'), 'utf8'));
  for (const it of idx.items.slice(0, LIMIT)) await run(path.join(S, set, it.file), { set, file: it.file, kind: it.kind, blade: it.blade, cond: it.cond || null, slight: !!it.slight, case: it.case ?? null });
}
const AUG = path.join(here, 'eval-data');
const CONDS = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], overcast: ['阴天低对比', 'Overcast'], glare: ['逆光反光', 'Glare'], blur: ['虚焦', 'Out of focus'], motion: ['运动模糊', 'Motion blur'], lowres: ['低清 JPEG', 'Low-res JPEG'] };
if (!PREV && fs.existsSync(AUG)) for (const c of Object.keys(CONDS)) {
  const files = fs.readdirSync(path.join(AUG, c)).sort().filter((f) => (f.startsWith('blade__') ? Number(f.match(/b(\d+)/)[1]) % 4 === 0 : f.endsWith('_1.jpg')));
  for (const f of files.slice(0, LIMIT)) {
    const [set, file] = f.split('__');
    await run(path.join(AUG, c, f), { set: `aug:${c}`, file, kind: set === 'blade' ? 'blade' : file.split('_')[0], blade: set === 'blade', cond: c });
  }
}
const HELD = path.join(here, 'eval-held');
const idx = (set) => Object.fromEntries(JSON.parse(fs.readFileSync(path.join(S, set, 'index.json'), 'utf8')).items.map((i) => [i.file, i]));
if (!PREV && fs.existsSync(HELD)) for (const c of Object.keys(CONDS)) {
  for (const f of fs.readdirSync(path.join(HELD, c)).sort().slice(0, LIMIT)) {
    const [set, file] = f.split('__'), it = idx(set)[file];
    await run(path.join(HELD, c, f), { set: `held:${c}`, file, src: set, kind: it.kind, blade: it.blade, cond: c, slight: !!it.slight });
  }
}
process.stderr.write('\n');
let calib = null;
if (!process.env.NO_RECAL) {
  const tuneRows = rows.filter((r) => ['blade', 'confuser', 'conceal'].includes(r.set));
  const P = tuneRows.filter((r) => r.blade), N = tuneRows.filter((r) => !r.blade);
  const vals = [...new Set(tuneRows.map((r) => r.logit))].sort((a, b) => a - b);
  const cuts = vals.slice(1).map((v, i) => (v + vals[i]) / 2).concat([vals.at(-1) + 0.5]);
  let best = null;
  for (const L of cuts) {
    const hit = (r) => r.zsMax >= THR || r.logit >= L;
    const fp = N.filter(hit).length / N.length, rec = P.filter(hit).length / P.length;
    if (fp <= 0.025 && (!best || rec > best.rec || (rec === best.rec && L > best.L))) best = { L, rec, fp };
  }
  if (!best) { const L = Math.max(...cuts) + 1, hit = (r) => r.zsMax >= THR; best = { L, rec: P.filter(hit).length / P.length, fp: N.filter(hit).length / N.length, note: 'no cut met the budget: linear layer effectively off' }; }
  const pf = path.join(here, 'lib', 'probe.json'), probeFile = JSON.parse(fs.readFileSync(pf, 'utf8'));
  probeFile.offset = +(-best.L).toFixed(4);
  probeFile.calibration = { rule: 'tuning sets only: false alarms <= 2.5%, then highest recall', logitCut: +best.L.toFixed(4), t: +(1 / (1 + Math.exp(-best.L))).toFixed(4), rec: +best.rec.toFixed(3), fp: +best.fp.toFixed(3), on: 'runtime scores (scripts/eval.mjs)' };
  fs.writeFileSync(pf, JSON.stringify(probeFile));
  for (const r of rows) { r.hit = r.zsMax >= THR || r.logit >= best.L; r.score = Math.floor(Math.max(r.zsMax, 1 / (1 + Math.exp(-(r.logit - best.L)))) * 1000) / 1000; }
  calib = probeFile.calibration;
  process.stderr.write(`calibration ${JSON.stringify(calib)}\n`);
}
const sum = (list) => { const pos = list.filter((r) => r.blade), neg = list.filter((r) => !r.blade); return { positives: pos.length, found: pos.filter((r) => r.hit).length, recall: pos.length ? pos.filter((r) => r.hit).length / pos.length : null, negatives: neg.length, false: neg.filter((r) => r.hit).length }; };
const main = rows.filter((r) => ['blade', 'confuser', 'holdout'].includes(r.set));
const neg = rows.filter((r) => ['confuser', 'holdout', 'conceal', 'conceal2'].includes(r.set) && !r.blade);
const conc = rows.filter((r) => ['conceal', 'conceal2'].includes(r.set));
const per = {};
for (const r of neg) { per[r.kind] ||= { n: 0, false: 0, maxScore: 0 }; per[r.kind].n++; per[r.kind].false += r.hit ? 1 : 0; per[r.kind].maxScore = Math.max(per[r.kind].maxScore, r.score); }
const sweep = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t) => ({ t, recall: main.filter((r) => r.blade && r.score >= t).length / main.filter((r) => r.blade).length, partial: conc.filter((r) => r.blade && r.score >= t).length / conc.filter((r) => r.blade).length, fp: neg.filter((r) => r.score >= t).length / neg.length }));
const edgeRows = rows.filter((r) => r.set.startsWith('aug:'));
const sorted = [...times].sort((a, b) => a - b);
const res = {
  generated: new Date().toISOString(), threshold: THR, calibration: calib, model: `${CFG.detModel} + ${CFG.visModel}`,
  headline: sum(main), sets: { blade: sum(rows.filter((r) => r.set === 'blade')), confuser: sum(rows.filter((r) => r.set === 'confuser')), holdout: sum(rows.filter((r) => r.set === 'holdout')) },
  confusers: { n: neg.length, false: neg.filter((r) => r.hit).length, rate: neg.filter((r) => r.hit).length / neg.length, per },
  sweep,
  partial: { all: sum(conc), tune: sum(rows.filter((r) => r.set === 'conceal')), holdout: sum(rows.filter((r) => r.set === 'conceal2')),
    clear: sum(conc.filter((r) => !r.slight)), slight: sum(conc.filter((r) => r.slight)),
    cases: Array.from({ length: 12 }, (_, c) => sum(conc.filter((r) => r.case === c))) },
  exposedOnlyFalse: sum(main.filter((r) => !r.blade)),
  edge: { pictures: edgeRows.length / Object.keys(CONDS).length, conditions: Object.entries(CONDS).map(([c, [zh, en]]) => ({ c, zh, en, ...sum(edgeRows.filter((r) => r.cond === c)) })).map((x) => ({ ...x, falseRate: x.negatives ? x.false / x.negatives : 0 })),
    generated: rows.filter((r) => r.set === 'edge').map((r) => ({ file: r.file, cond: r.cond, blade: r.blade, hit: r.hit, score: r.score })) },
  timing: { images: times.length, p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1), over1s: times.filter((t) => t > 1000).length, cpuP50: [...cpus].sort((a, b) => a - b)[Math.floor(cpus.length / 2)], crops: +(rows.reduce((a, r) => a + r.n, 0) / rows.length).toFixed(1), cpu: os.cpus()[0].model.replace(/\s+/g, ' ').trim(), threads: Math.min(8, Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 8 : 4)), load: PREV ? PREV.timing.load : `${load0} / ${os.cpus().length} 核` },
  edgeHeld: Object.fromEntries(Object.keys(CONDS).map((c) => [c, sum(rows.filter((r) => r.set === `held:${c}`))])),
  variant: { handPersons: CFG.handPersons, p1Both: CFG.p1Both, waistPersons: CFG.waistPersons, stretch: CFG.stretch, early: CFG.early, threads: process.env.ORT_THREADS || 'default', platform: `${process.platform}-${process.arch}` },
  rows,
};
fs.mkdirSync(path.join(here, 'eval'), { recursive: true });
fs.writeFileSync(path.join(here, 'eval', 'results.json'), JSON.stringify(res, null, 1));
if (process.argv.includes('--json')) {
  const f = (x) => `${x.found}/${x.positives}${x.negatives ? ` fp ${x.false}/${x.negatives}` : ''}`;
  console.log(JSON.stringify({ variant: res.variant, model: res.model, cut: calib?.t, exposed: f(res.headline), exposedHeld: f(res.sets.holdout), conceal: f(res.partial.all), concealHeld: f(res.partial.holdout), slight: f(res.partial.slight), fpAll: `${res.confusers.false}/${res.confusers.n}`, fpKinds: Object.fromEntries(Object.entries(res.confusers.per).filter(([, v]) => v.false).map(([k, v]) => [k, `${v.false}/${v.n}`])), edgeAug: Object.fromEntries(res.edge.conditions.map((x) => [x.c, f(x)])), edgeHeld: Object.fromEntries(Object.entries(res.edgeHeld).map(([k, x]) => [k, f(x)])), ms: { p50: res.timing.p50, p95: res.timing.p95, cpuP50: res.timing.cpuP50, crops: res.timing.crops }, sweep: res.sweep.map((x) => `${x.t}:${Math.round(x.recall * 100)}/${Math.round(x.partial * 100)}/${(x.fp * 100).toFixed(1)}`).join(' ') }));
} else console.log(JSON.stringify({ partial: { ...res.partial, cases: res.partial.cases.map((c) => `${c.found}/${c.positives}`).join(' ') }, headline: res.headline, confusers: { ...res.confusers, per: undefined }, per, holdout: res.sets.holdout, sweep, timing: res.timing, edge: res.edge.conditions.map((c) => `${c.c} ${c.found}/${c.positives} fp ${c.false}/${c.negatives}`) }, null, 1));
