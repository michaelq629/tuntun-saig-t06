// 自测：对全部样例逐张跑完整流程（不读缓存），统计召回、每类长条物误报、边界条件、耗时，写入 eval/results.json。
// 阈值不在测试集上挑：默认 0.5（“更像刀而不是别的”），同时给出阈值扫描表，留出集（holdout）从未参与任何调整。
// Usage: nice -n 19 node scripts/eval.mjs     (ORT_THREADS ≤ 4)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, CFG } from '../lib/detect.mjs';
import { hits, DEFAULT_THRESHOLD } from '../public/rules.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const S = path.join(here, 'samples');
const THR = DEFAULT_THRESHOLD;
const rows = [];
const times = [];
const run = async (file, meta) => {
  const r = await analyze(fs.readFileSync(file));
  times.push(r.ms.total);
  const best = [...r.cands].sort((a, b) => b.blade - a.blade)[0];
  const row = { ...meta, score: best ? best.blade : 0, alt: best?.alt, altP: best?.altP, src: best?.src, kind: best?.kind, ms: r.ms.total, n: r.cands.length };
  row.hit = hits(r, THR).length > 0;
  rows.push(row); process.stdout.write(`${row.hit === row.blade ? '.' : 'x'}`);
  return row;
};
const load = os.loadavg()[0].toFixed(1);
for (const set of ['blade', 'confuser', 'holdout', 'edge']) {
  const idx = JSON.parse(fs.readFileSync(path.join(S, set, 'index.json'), 'utf8'));
  for (const it of idx.items) await run(path.join(S, set, it.file), { set, file: it.file, kind: it.kind, blade: it.blade, cond: it.cond || null });
}
const AUG = path.join(here, 'eval-data');
const CONDS = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], overcast: ['阴天低对比', 'Overcast'], glare: ['逆光反光', 'Glare'], blur: ['虚焦', 'Out of focus'], motion: ['运动模糊', 'Motion blur'], lowres: ['低清 JPEG', 'Low-res JPEG'] };
if (fs.existsSync(AUG)) for (const c of Object.keys(CONDS)) {
  for (const f of fs.readdirSync(path.join(AUG, c)).sort()) {
    const [set, file] = f.split('__');
    await run(path.join(AUG, c, f), { set: `aug:${c}`, file, kind: set === 'blade' ? 'blade' : file.split('_')[0], blade: set === 'blade', cond: c });
  }
}
console.log();
const sum = (list) => { const pos = list.filter((r) => r.blade), neg = list.filter((r) => !r.blade); return { positives: pos.length, found: pos.filter((r) => r.hit).length, recall: pos.length ? pos.filter((r) => r.hit).length / pos.length : null, negatives: neg.length, false: neg.filter((r) => r.hit).length }; };
const main = rows.filter((r) => ['blade', 'confuser', 'holdout'].includes(r.set));
const neg = main.filter((r) => !r.blade);
const per = {};
for (const r of neg) { per[r.kind] ||= { n: 0, false: 0, maxScore: 0 }; per[r.kind].n++; per[r.kind].false += r.hit ? 1 : 0; per[r.kind].maxScore = Math.max(per[r.kind].maxScore, r.score); }
const sweep = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t) => ({ t, recall: main.filter((r) => r.blade && r.score >= t).length / main.filter((r) => r.blade).length, fp: neg.filter((r) => r.score >= t).length / neg.length }));
const edgeRows = rows.filter((r) => r.set.startsWith('aug:'));
const sorted = [...times].sort((a, b) => a - b);
const res = {
  generated: new Date().toISOString(), threshold: THR, model: `${CFG.detModel} + ${CFG.visModel}`,
  headline: sum(main), sets: { blade: sum(rows.filter((r) => r.set === 'blade')), confuser: sum(rows.filter((r) => r.set === 'confuser')), holdout: sum(rows.filter((r) => r.set === 'holdout')) },
  confusers: { n: neg.length, false: neg.filter((r) => r.hit).length, rate: neg.filter((r) => r.hit).length / neg.length, per },
  sweep,
  edge: { pictures: edgeRows.length / Object.keys(CONDS).length, conditions: Object.entries(CONDS).map(([c, [zh, en]]) => ({ c, zh, en, ...sum(edgeRows.filter((r) => r.cond === c)) })).map((x) => ({ ...x, falseRate: x.negatives ? x.false / x.negatives : 0 })),
    generated: rows.filter((r) => r.set === 'edge').map((r) => ({ file: r.file, cond: r.cond, blade: r.blade, hit: r.hit, score: r.score })) },
  timing: { images: times.length, p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1), over1s: times.filter((t) => t > 1000).length, cpu: os.cpus()[0].model.replace(/\s+/g, ' ').trim(), threads: Math.min(4, Number(process.env.ORT_THREADS) || 4), load: `${load} / ${os.cpus().length} 核` },
  rows,
};
fs.mkdirSync(path.join(here, 'eval'), { recursive: true });
fs.writeFileSync(path.join(here, 'eval', 'results.json'), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ headline: res.headline, confusers: { ...res.confusers, per: undefined }, per, holdout: res.sets.holdout, sweep, timing: res.timing, edge: res.edge.conditions.map((c) => `${c.c} ${c.found}/${c.positives} fp ${c.false}/${c.negatives}`) }, null, 1));
