// Speed test for "单张图片处理 ≤1 秒": detects N labelled pictures one by one at normal priority (as the service runs)
// and stores the timing in eval/results.json. Usage: node scripts/bench.mjs [N=30]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detect } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const N = Number(process.argv[2]) || 30;
const labels = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'coco', 'labels.json'), 'utf8')).images.slice(0, N);
await detect(fs.readFileSync(path.join(here, 'eval', 'coco', 'images', labels[0].file))); // warm-up, not counted
const load = os.loadavg()[0];
const t = [];
for (const im of labels) t.push((await detect(fs.readFileSync(path.join(here, 'eval', 'coco', 'images', im.file)))).ms.total);
t.sort((a, b) => a - b);
const timing = { images: t.length, p50: t[Math.floor(t.length / 2)], p95: t[Math.min(t.length - 1, Math.floor(t.length * 0.95))], max: t[t.length - 1], over1s: t.filter((x) => x > 1000).length,
  threads: Number(process.env.ORT_THREADS) || 6, cpu: os.cpus()[0].model.trim(), loadAtStart: Math.round(load * 10) / 10, cores: os.cpus().length };
const f = path.join(here, 'eval', 'results.json');
const r = JSON.parse(fs.readFileSync(f, 'utf8'));
fs.writeFileSync(f, JSON.stringify({ ...r, timing }, null, 1));
console.log(timing);
