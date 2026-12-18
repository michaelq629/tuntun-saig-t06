// #05 self-test with the same model and rules as the web page:
//  - false alarms: every normal-flow sequence under samples/fa/ (plus the queue/stage scenes with their whitelist zones)
//    is run through the rules; any 提示 there is a false alarm. Result = alerts per hour of simulated footage.
//  - detection: the "surge" sample must raise both 人数突增 and 长时间围聚.
// Usage: node scripts/falsealarm.mjs [--write]   (--write updates public/selftest.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load } from '../lib/infer.mjs';
import { zoneCount, inZone, FULL } from '../public/geometry.js';
import { DEFAULT_RULES, evaluate, stillness } from '../public/gather-rules.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = (p) => path.join(root, 'samples', p);
const INTERVAL = 90; // seconds between frames, same default as the page
const MID = { name: '中部', pts: [[0.2, 0.35], [0.8, 0.35], [0.85, 0.95], [0.15, 0.95]], wl: 'none' };

function loadSet(dir) {
  const idx = path.join(dir, 'index.json');
  if (fs.existsSync(idx)) { const q = JSON.parse(fs.readFileSync(idx, 'utf8')); return { frames: q.frames.map((f) => path.join(root, f)), zones: q.zones }; }
  const frames = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => path.join(dir, f));
  return { frames, zones: [{ name: '全画面', pts: FULL, wl: 'none' }, MID] };
}
async function run(name, dir) {
  const { frames, zones } = loadSet(dir);
  const wl = zones.filter((z) => z.wl !== 'none').map((z) => z.pts);
  const excl = (z) => (z.wl === 'none' ? wl : []);
  const fr = [];
  for (const [k, file] of frames.entries()) {
    const res = await analyze(fs.readFileSync(file), { boxes: false });
    const q = Buffer.from(res.density.b64, 'base64'); res.density.data = Float32Array.from(q, (b) => (b / 255) * res.density.scale); // same unpacking as the page
    fr.push({ res, t: k * INTERVAL, zc: zones.map((z) => zoneCount(res, z.pts, excl(z))), still: zones.map((z) => (k ? stillness(fr[k - 1].res, res, z.pts, inZone, excl(z)) : null)) });
  }
  // the page never shows a time-whitelist hit here: no activity periods are set for the self-test
  const ev = evaluate(fr, zones, [], DEFAULT_RULES);
  const fired = ev.filter((e) => e.fired);
  console.log(`${name.padEnd(10)} ${frames.length} 张  提示 ${fired.length}  白名单拦下 ${ev.length - fired.length}  ${fired.map((e) => `[第${e.k + 1}张 ${e.type} ${zones[e.zone].name}]`).join(' ')}`);
  return { name, frames: frames.length, minutes: ((frames.length - 1) * INTERVAL) / 60, fired, events: ev };
}

await load();
const faDir = S('fa');
const normal = [...fs.readdirSync(faDir).filter((d) => fs.statSync(path.join(faDir, d)).isDirectory()).map((d) => [d, path.join(faDir, d)]), ['queue', S('queue')], ['perf', S('perf')]];
const results = [];
for (const [n, d] of normal) results.push(await run(n, d));
const alerts = results.reduce((a, r) => a + r.fired.length, 0);
const hours = results.reduce((a, r) => a + r.minutes, 0) / 60;
const surge = await run('surge', S('surge'));
const types = [...new Set(surge.fired.map((e) => e.type))];
const out = {
  perHour: Math.round((alerts / hours) * 100) / 100, alerts, hours: Math.round(hours * 100) / 100, sequences: results.length, frames: results.reduce((a, r) => a + r.frames, 0),
  method: `${results.length} 段正常人流 AI 连续画面（含排队区、表演区白名单场景），共 ${results.reduce((a, r) => a + r.frames, 0)} 张，按每张间隔 ${INTERVAL} 秒折合 ${hours.toFixed(2)} 小时，用默认规则跑一遍；这些画面里没有异常聚集，所以任何提示都算误报。相邻两张实际只隔约 0.8 秒，人走动得比真实 ${INTERVAL} 秒间隔少，静止度偏高，这个测法偏严。`,
  detection: { sequence: 'surge', types },
  date: new Date().toISOString().slice(0, 10),
};
console.log(`\n误报 ${alerts} 次 / ${out.hours} 小时 = ${out.perHour} 次/小时（要求 ≤3）；突增示例识别出：${types.join('、') || '无'}`);
if (process.argv.includes('--write')) {
  const f = path.join(root, 'public', 'selftest.json');
  const st = JSON.parse(fs.readFileSync(f, 'utf8')); st.falseAlarm = out; fs.writeFileSync(f, JSON.stringify(st, null, 2) + '\n');
  console.log(`已写入 ${f}`);
}
