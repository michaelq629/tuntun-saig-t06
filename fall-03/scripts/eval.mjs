// 自测：在带标签的 AI 生成图片序列上测"倒地事件召回"、"正常动作误报"和"从倒地到提示"的时延。
// 标签在 samples/<name>/index.json 的 label 字段（fall = 应提示；normal = 不应提示）。写出 eval/results.json，
// 说明页和评审面板直接读它。检测结果缓存在 eval/dets.json（只跑一次模型，换阈值不用重跑）。
// 用法：nice -n 19 node scripts/eval.mjs [--redetect]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { detect } from '../lib/detect.mjs';
import { runSequence, DEFAULTS } from '../public/fall.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const SAMPLES = path.join(here, 'samples');
const DETS = path.join(here, 'eval', 'dets.json');
const cache = !process.argv.includes('--redetect') && fs.existsSync(DETS) ? JSON.parse(fs.readFileSync(DETS, 'utf8')) : {};
const sets = fs.readdirSync(SAMPLES).filter((d) => fs.existsSync(path.join(SAMPLES, d, 'index.json'))).sort()
  .map((d) => ({ name: d, ...JSON.parse(fs.readFileSync(path.join(SAMPLES, d, 'index.json'), 'utf8')) })).filter((s) => s.label);

let n = 0; const ms = []; const byHash = {};
for (const s of sets) for (const f of s.frames) {
  const key = `${s.name}/${f}`;
  if (!cache[key]) {
    const buf = fs.readFileSync(path.join(SAMPLES, key));
    // 末尾延长的帧是同一张图：按内容哈希复用结果，不重复跑模型
    const h = crypto.createHash('sha1').update(buf).digest('hex');
    if (byHash[h]) { cache[key] = byHash[h]; continue; }
    const r = await detect(buf);
    cache[key] = byHash[h] = { w: r.w, h: r.h, people: r.people, ms: r.ms };
    if (++n % 20 === 0) { fs.writeFileSync(DETS, JSON.stringify(cache)); console.log('detected', n); }
  }
  ms.push(cache[key].ms.total);
}
fs.writeFileSync(DETS, JSON.stringify(cache));

export function score(cfg) {
  const rows = sets.map((s) => {
    const frames = s.frames.map((f, i) => ({ t: i * (s.interval || 1), people: cache[`${s.name}/${f}`].people }));
    const { events } = runSequence(frames, cfg);
    const hit = events.length > 0;
    return { name: s.name, label: s.label, cond: s.cond, title: s.title, alerted: hit, ok: s.label === 'fall' ? hit : !hit, latency: hit ? events[0].latency : null, alertAt: hit ? events[0].t : null, events: events.length };
  });
  const falls = rows.filter((r) => r.label === 'fall'), normals = rows.filter((r) => r.label === 'normal');
  const lat = falls.filter((r) => r.latency != null).map((r) => r.latency);
  return {
    recall: falls.length ? falls.filter((r) => r.alerted).length / falls.length : null, falls: falls.length, fallsHit: falls.filter((r) => r.alerted).length,
    fpRate: normals.length ? normals.filter((r) => r.alerted).length / normals.length : null, normals: normals.length, normalsAlerted: normals.filter((r) => r.alerted).length,
    latencyMax: lat.length ? Math.max(...lat) : null, latencyAvg: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length * 10) / 10 : null,
    rows,
  };
}
const main = score(DEFAULTS);
const sorted = [...ms].sort((a, b) => a - b);
const out = { at: new Date().toISOString(), cfg: DEFAULTS, model: 'RTMO-s 640 (OpenMMLab, Apache-2.0)', ...main, msPerFrame: { median: sorted[Math.floor(sorted.length / 2)], p90: sorted[Math.floor(sorted.length * 0.9)] }, frames: ms.length,
  holdSweep: [5, 8, 10, 12].map((h) => { const r = score({ ...DEFAULTS, holdSec: h }); return { holdSec: h, recall: r.recall, fpRate: r.fpRate, latencyMax: r.latencyMax }; }) };
fs.writeFileSync(path.join(here, 'eval', 'results.json'), JSON.stringify(out, null, 1));
for (const r of main.rows) console.log(r.ok ? '✓' : '✗', r.label.padEnd(6), r.name.padEnd(20), r.alerted ? `提示 @${r.alertAt}s 时延 ${r.latency}s` : '无提示');
console.log(`召回 ${main.fallsHit}/${main.falls}  误报 ${main.normalsAlerted}/${main.normals}  最大时延 ${main.latencyMax}s  每帧 ${out.msPerFrame.median} ms`);
