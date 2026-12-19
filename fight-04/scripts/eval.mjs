import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scoreFrame, CFG } from '../lib/detect.mjs';
import { isFp32, loadFp32Scores } from '../lib/scorefile.mjs';
import { DEFAULTS, frameScore, runEvents, contextFrames } from '../public/rules.js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const FP32 = isFp32(CFG.visModel) ? loadFp32Scores() : null;
if (isFp32(CFG.visModel) && !FP32) throw new Error('eval/scores-fp32.jsonl.gz missing');
const OUTNAME = FP32 ? 'results.json' : 'results-int8.json';
const meta = {};
const bySeq = {};
if (FP32) {
  for (const [name, f] of FP32) {
    const s = name.split('/')[0];
    if (!fs.existsSync(path.join(ROOT, 'samples', s, 'index.json'))) continue;
    meta[s] ||= JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', s, 'index.json'), 'utf8'));
    (bySeq[s] ||= []).push({ i: Number(name.match(/f(\d+)\.jpg$/)[1]), r: { groups: f ? [{ ...f }] : [] }, ms: null });
  }
} else { for (const line of fs.readFileSync(path.join(ROOT, 'eval', 'features.jsonl'), 'utf8').split('\n')) {
  if (!line) continue;
  const r = JSON.parse(line), s = r.name.split('/')[1];
  if (!fs.existsSync(path.join(ROOT, 'samples', s, 'index.json'))) continue;
  meta[s] ||= JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', s, 'index.json'), 'utf8'));
  const groups = r.groups.slice(0, CFG.maxGroups).map((g) => ({ box: g.box, n: g.n }));
  if (FP32) { const f = FP32.get(r.name.slice(8)); if (f) Object.assign(groups[0] || {}, f); else groups.length = 0; }
  else scoreFrame(r.emb.slice(0, groups.length).map((e) => Float32Array.from(e)), groups);
  (bySeq[s] ||= []).push({ i: Number(r.name.match(/f(\d+)\.jpg$/)[1]), r: { groups }, ms: r.ms });
}
}
const seqs = Object.keys(bySeq).sort().map((s) => {
  const frames = bySeq[s].sort((a, b) => a.i - b.i), sc = frames.map((f) => frameScore(f.r));
  return { name: s, ...meta[s], sc };
});

const RUBRIC = ['play', 'hug', 'perform'];
function measure(opts, list = seqs) {
  const out = list.map((s) => { const ev = runEvents(s.sc, { ...opts, total: s.sc.length }); return { s, ev }; });
  const fights = out.filter((o) => o.s.label === 'fight'), negs = out.filter((o) => o.s.label !== 'fight');
  const found = fights.filter((o) => o.ev.length).length, fa = negs.filter((o) => o.ev.length).length;
  const rub = negs.filter((o) => RUBRIC.includes(o.s.label)), rubFa = rub.filter((o) => o.ev.length).length;
  return { out, fights: fights.length, found, recall: fights.length ? found / fights.length : 0, negatives: negs.length, falseAlarms: fa, fpr: negs.length ? fa / negs.length : 0, rubricN: rub.length, rubricFa: rubFa, rubricRate: rub.length ? rubFa / rub.length : 0 };
}
const r3 = (x) => Math.round(x * 1000) / 1000;
const base = seqs.filter((s) => !s.aug);
const opts = { threshold: Number(process.env.THR) || DEFAULTS.threshold, k: DEFAULTS.k, m: DEFAULTS.m };
const all = measure(opts, base);
const split = (sp) => { const m = measure(opts, base.filter((s) => s.split === sp)); return { fights: m.fights, found: m.found, recall: r3(m.recall), negatives: m.negatives, falseAlarms: m.falseAlarms, fpr: r3(m.fpr), rubricN: m.rubricN, rubricFa: m.rubricFa, rubricRate: r3(m.rubricRate) }; };
const per = {};
for (const o of all.out.filter((x) => x.s.label !== 'fight')) { const p = (per[o.s.label] ||= { n: 0, false: 0, maxScore: 0 }); p.n++; p.false += o.ev.length ? 1 : 0; p.maxScore = Math.max(p.maxScore, r3(Math.max(...o.s.sc))); }
const ctx = all.out.flatMap((o) => o.ev.map((e) => contextFrames(e.key, o.s.sc.length)));
const firstEv = all.out.filter((o) => o.s.label === 'fight' && o.ev.length).map((o) => o.ev[0]);

const COND = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], far: ['远处小目标', 'Far / small'], occlusion: ['人群遮挡', 'Crowd occlusion'], crowd: ['多人群殴', 'Many people'], blur: ['虚焦模糊', 'Out of focus'], motion: ['运动模糊', 'Motion blur'], lowres: ['低清 JPEG', 'Low-res JPEG'], dark: ['暗光', 'Low light'], occlude: ['遮挡 35%', '35% occluded'] };
const edgeRow = (key, list, kind) => { const m = measure(opts, list); return { key, kind, zh: COND[key]?.[0] || key, en: COND[key]?.[1] || key, fights: m.fights, found: m.found, recall: r3(m.recall), negatives: m.negatives, falseAlarms: m.falseAlarms }; };
const genConds = [...new Set(base.filter((s) => s.cond !== 'day').map((s) => s.cond))];
const augConds = [...new Set(seqs.filter((s) => s.aug).map((s) => s.aug))];
const edge = {
  generated: genConds.map((c) => edgeRow(c, base.filter((s) => s.cond === c), 'generated')),
  conditions: augConds.map((c) => edgeRow(c, seqs.filter((s) => s.aug === c), 'synthetic')),
};
const sweep = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t) => { const m = measure({ ...opts, threshold: t }, base); return { threshold: t, recall: r3(m.recall), fpr: r3(m.fpr), rubricRate: r3(m.rubricRate) }; });
const frameAcc = (() => { let tp = 0, P = 0, fp = 0, N = 0, rf = 0, RN = 0; for (const s of base) s.sc.forEach((v, i) => { if (s.label === 'fight' && i >= 8) { P++; tp += v >= opts.threshold; } else if (s.label !== 'fight') { N++; fp += v >= opts.threshold; if (RUBRIC.includes(s.label)) { RN++; rf += v >= opts.threshold; } } }); return { conflictFrames: P, conflictHit: tp, otherFrames: N, otherHit: fp, rubricFrames: RN, rubricHit: rf, rubricRate: r3(rf / (RN || 1)), recall: r3(tp / (P || 1)) }; })();

const TFILE = path.join(ROOT, 'eval', FP32 ? 'timing-fp32.json' : 'timing.json');
let timing = fs.existsSync(TFILE) ? JSON.parse(fs.readFileSync(TFILE, 'utf8')) : null;
if (process.argv.includes('--timing') && !FP32) {
  const prev = timing;
  const { analyze, load } = await import('../lib/detect.mjs');
  await load();
  const names = base.flatMap((s) => s.frames.filter((_, i) => i % 4 === 1).map((f) => `${s.name}/${f}`));
  const ms = [];
  for (const n of names) ms.push((await analyze(fs.readFileSync(path.join(ROOT, 'samples', n)))).ms.total);
  ms.sort((a, b) => a - b);
  const q = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
  timing = { images: ms.length, p50: q(0.5), p90: q(0.9), p95: q(0.95), max: ms[ms.length - 1], under1s: r3(ms.filter((v) => v <= 1000).length / ms.length), cpu: os.cpus()[0].model.trim(), threads: Number(process.env.ORT_THREADS) || 2, load: os.loadavg()[0].toFixed(1) + ' / ' + os.cpus().length, when: new Date().toISOString(), crops: CFG.maxGroups };
  timing.runs = [...(prev && prev.crops === timing.crops ? prev.runs || [] : []), { p50: timing.p50, p90: timing.p90, under1s: timing.under1s, load: timing.load, when: timing.when }];
  timing.before = prev && prev.crops !== timing.crops ? { crops: prev.crops, runs: prev.runs } : prev?.before;
  fs.writeFileSync(TFILE, JSON.stringify(timing, null, 1));
}

const results = {
  generatedAt: new Date().toISOString(), threshold: opts.threshold, k: opts.k, m: opts.m,
  headline: { events: all.fights, found: all.found, recall: r3(all.recall) },
  sets: { tune: split('tune'), holdout: split('holdout'), holdout2: split('holdout2'), holdout3: split('holdout3') },
  confusers: { per, n: all.negatives, false: all.falseAlarms, rate: r3(all.fpr), rubric: { kinds: RUBRIC, n: all.rubricN, false: all.rubricFa, rate: r3(all.rubricRate) } },
  context: { events: ctx.length, full: ctx.filter((c) => c.before.length === 5 && c.after.length === 5).length, avgBefore: r3(ctx.reduce((a, c) => a + c.before.length, 0) / (ctx.length || 1)), avgAfter: r3(ctx.reduce((a, c) => a + c.after.length, 0) / (ctx.length || 1)), meanConfirmS: r3(firstEv.reduce((a, e) => a + (e.at - e.key) * 0.5, 0) / (firstEv.length || 1)) },
  frames: frameAcc, timing, edge, sweep,
  perSeq: all.out.concat(measure(opts, seqs.filter((s) => s.aug)).out).map((o) => ({ name: o.s.name, label: o.s.label, split: o.s.split, cond: o.s.cond, aug: o.s.aug || null, zh: o.s.title.zh, en: o.s.title.en, fired: o.ev.length > 0, at: o.ev[0]?.at ?? null, key: o.ev[0]?.key ?? null, peak: o.ev[0] ? r3(o.ev[0].peak) : null, max: r3(Math.max(...o.s.sc)) })),
};
const CV = FP32 && fs.existsSync(path.join(ROOT, 'eval', 'cv-head.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'cv-head.json'), 'utf8')) : null;
if (CV) { const h3 = results.sets.holdout3; results.clean = { method: `${CV.method} + held-out 3 scored once`, cv: CV, holdout3: h3, found: CV.found + h3.found, fights: CV.fights + h3.fights, recall: r3((CV.found + h3.found) / (CV.fights + h3.fights)), rubricFa: CV.rubricFa + h3.rubricFa, rubricN: CV.rubricN + h3.rubricN, rubricRate: r3((CV.rubricFa + h3.rubricFa) / (CV.rubricN + h3.rubricN)), inSampleNote: 'headline/sets for tune, holdout, holdout2 are in-sample for the head (it was trained on them)' }; }
results.model = FP32 ? { vis: 'clip-vision.onnx (fp32)', scores: 'eval/scores-fp32.jsonl.gz', machine: FP32.head.machine } : { vis: CFG.visModel };
fs.writeFileSync(path.join(ROOT, 'eval', OUTNAME), JSON.stringify(results, null, 1));
const pct = (x) => `${(x * 100).toFixed(1)}%`;
console.log(`thr=${opts.threshold} k/m=${opts.k}/${opts.m}`);
console.log(`recall ${all.found}/${all.fights} = ${pct(all.recall)} | tune ${results.sets.tune.found}/${results.sets.tune.fights} holdout ${results.sets.holdout.found}/${results.sets.holdout.fights} holdout2 ${results.sets.holdout2.found}/${results.sets.holdout2.fights} (FA ${results.sets.holdout2.rubricFa}/${results.sets.holdout2.rubricN})`);
console.log(`false alarms (rubric play/hug/perform) ${all.rubricFa}/${all.rubricN} = ${pct(all.rubricRate)} | all negatives ${all.falseAlarms}/${all.negatives} | per`, JSON.stringify(per));
if (results.clean) console.log(`CLEAN (CV + held-out 3): recall ${results.clean.found}/${results.clean.fights} = ${pct(results.clean.recall)}, rubric FA ${results.clean.rubricFa}/${results.clean.rubricN} = ${pct(results.clean.rubricRate)}`);
console.log(`per picture: conflict ${frameAcc.conflictHit}/${frameAcc.conflictFrames}, rubric FA ${frameAcc.rubricHit}/${frameAcc.rubricFrames}`);
console.log(`context full 5+5: ${results.context.full}/${results.context.events}; timing`, timing && `${timing.p50} ms median`);
console.log('edge', JSON.stringify(edge));
for (const o of all.out) if ((o.s.label === 'fight') !== (o.ev.length > 0)) console.log('  WRONG', o.s.name, o.s.label, o.s.split, o.s.sc.map((v) => Math.round(v * 100)).join(' '));
