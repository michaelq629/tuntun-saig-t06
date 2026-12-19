import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load } from '../lib/infer.mjs';
import { evaluateSequence, DEFAULT_INTERVAL_SEC } from '../lib/sequence.mjs';
import { FULL } from '../public/geometry.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const samplePath = (name) => path.join(ROOT, 'samples', name);
const MIDDLE_ZONE = { name: '中部', pts: [[0.2, 0.35], [0.8, 0.35], [0.85, 0.95], [0.15, 0.95]], wl: 'none' };
const DEFAULT_ZONES = [{ name: '全画面', pts: FULL, wl: 'none' }, MIDDLE_ZONE];

function loadSet(dir) {
  const indexFile = path.join(dir, 'index.json');
  if (fs.existsSync(indexFile)) {
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    return { files: index.frames.map((f) => path.join(ROOT, f)), zones: index.zones };
  }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => path.join(dir, f));
  return { files, zones: DEFAULT_ZONES };
}

async function runSet(name, dir) {
  const { files, zones } = loadSet(dir);
  const results = [];
  for (const file of files) results.push(await analyze(fs.readFileSync(file), { boxes: false }));
  const { events } = evaluateSequence(results, zones);
  const fired = events.filter((e) => e.fired);
  const fireList = fired.map((e) => `[第${e.k + 1}张 ${e.type} ${zones[e.zone].name}]`).join(' ');
  console.log(`${name.padEnd(10)} ${files.length} 张  提示 ${fired.length}  白名单拦下 ${events.length - fired.length}  ${fireList}`);
  return { name, frames: files.length, minutes: ((files.length - 1) * DEFAULT_INTERVAL_SEC) / 60, fired };
}

await load();
const normalDir = samplePath('fa');
const normalSets = fs.readdirSync(normalDir).filter((d) => fs.statSync(path.join(normalDir, d)).isDirectory()).map((d) => [d, path.join(normalDir, d)]);
const results = [];
for (const [name, dir] of [...normalSets, ['queue', samplePath('queue')], ['perf', samplePath('perf')]]) results.push(await runSet(name, dir));
const alerts = results.reduce((sum, r) => sum + r.fired.length, 0);
const frames = results.reduce((sum, r) => sum + r.frames, 0);
const hours = results.reduce((sum, r) => sum + r.minutes, 0) / 60;
const surge = await runSet('surge', samplePath('surge'));
const types = [...new Set(surge.fired.map((e) => e.type))];
const summary = {
  perHour: Math.round((alerts / hours) * 100) / 100, alerts, hours: Math.round(hours * 100) / 100, sequences: results.length, frames,
  method: `${results.length} 段正常人流 AI 连续画面（含排队区、表演区白名单场景），共 ${frames} 张，按每张间隔 ${DEFAULT_INTERVAL_SEC} 秒折合 ${hours.toFixed(2)} 小时，用默认规则跑一遍；这些画面里没有异常聚集，所以任何提示都算误报。相邻两张实际只隔约 0.8 秒，人走动得比真实 ${DEFAULT_INTERVAL_SEC} 秒间隔少，静止度偏高，这个测法偏严。`,
  detection: { sequence: 'surge', types },
  date: new Date().toISOString().slice(0, 10),
};
console.log(`\n误报 ${alerts} 次 / ${summary.hours} 小时 = ${summary.perHour} 次/小时（要求 ≤3）；突增示例识别出：${types.join('、') || '无'}`);
if (process.argv.includes('--write')) {
  const file = path.join(ROOT, 'public', 'selftest.json');
  fs.writeFileSync(file, JSON.stringify({ falseAlarm: summary }, null, 2) + '\n');
  console.log(`已写入 ${file}`);
}
