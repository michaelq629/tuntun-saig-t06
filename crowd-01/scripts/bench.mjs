// Speed benchmark (criterion ③ ≤1 s per image) with the exact runtime pipeline, on whatever machine runs it.
// Each built-in sample image is analysed `rounds` times; per image we print the median and slowest processing time
// (decode + counting model; person boxes for display are timed separately, as on the page) and PASS/FAIL ≤1 s.
// Usage: node scripts/bench.mjs [rounds=3]      (on the Mac: ./bench-mac.sh)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load, providerName } from '../lib/infer.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rounds = Math.max(1, Number(process.argv[2]) || 3);
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
// the 5 public-dataset images + every 3rd frame of the 12-frame sequence (same 768-px files the page sends)
const images = [...read('samples/ds/index.json').map((s) => s.file), ...read('samples/seq01/index.json').frames.filter((_, i) => i % 3 === 0)];
const med = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

const load1 = os.loadavg()[0];
console.log(`机器 Machine: ${os.cpus()[0]?.model || os.arch()} · ${os.cpus().length} 核 cores · ${os.platform()} ${os.arch()} · Node ${process.versions.node}`);
if (load1 > os.cpus().length * 0.5) console.log(`注意：机器正忙（负载 ${load1.toFixed(1)}），时间会偏长；关掉其他程序（包括正在运行的服务）后再测更准。`);
const t0 = Date.now(); await load(); console.log(`模型加载 Models loaded in ${Date.now() - t0} ms (${providerName()})\n`);
await analyze(fs.readFileSync(path.join(root, images[0]))); // warm-up, not counted

console.log('图片 Image'.padEnd(26) + '人数'.padStart(6) + '中位 median'.padStart(14) + '最慢 slowest'.padStart(14) + '  结果');
let fails = 0; const all = [];
for (const rel of images) {
  const buf = fs.readFileSync(path.join(root, rel)); const t = []; let n = 0;
  for (let r = 0; r < rounds; r++) { const res = await analyze(buf); t.push(res.ms.total); n = res.count; }
  all.push(...t);
  const ok = Math.max(...t) <= 1000; if (!ok) fails++;
  console.log(rel.replace('samples/', '').padEnd(26) + String(Math.round(n)).padStart(6) + `${med(t)} ms`.padStart(14) + `${Math.max(...t)} ms`.padStart(14) + `  ${ok ? 'PASS ✓' : 'FAIL ✗'}`);
}
console.log(`\n${all.length} 次处理 runs · 中位 median ${med(all)} ms · 最慢 slowest ${Math.max(...all)} ms`);
console.log(fails ? `FAIL ✗  ${fails} / ${images.length} 张图有超过 1 秒的情况` : `PASS ✓  全部 ${images.length} 张图每次都 ≤1 秒 / every image ≤1 s on every run`);
process.exit(fails ? 1 : 0);
