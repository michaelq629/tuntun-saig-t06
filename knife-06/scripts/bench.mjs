import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, load, CFG } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const ROUNDS = Number(process.argv[2]) || 2;
const files = ['blade', 'confuser', 'holdout', 'conceal', 'conceal2', 'edge'].flatMap((s) => fs.readdirSync(path.join(here, 'samples', s)).filter((f) => f.endsWith('.jpg')).map((f) => path.join(here, 'samples', s, f)));
const t0 = performance.now(); await load(); const loadMs = Math.round(performance.now() - t0);
const bufs = files.map((f) => fs.readFileSync(f));
await analyze(bufs[0]);
const load0 = os.loadavg()[0];
const ms = [];
for (let r = 0; r < ROUNDS; r++) for (const b of bufs) ms.push((await analyze(b)).ms.total);
ms.sort((a, b) => a - b);
const q = (p) => ms[Math.min(ms.length - 1, Math.floor(ms.length * p))];
console.log(JSON.stringify({ pictures: files.length, runs: ms.length, p50: q(0.5), p90: q(0.9), p95: q(0.95), max: ms.at(-1), over1s: ms.filter((x) => x > 1000).length, modelLoadMs: loadMs,
  cpu: os.cpus()[0].model.trim(), cores: os.cpus().length, threads: Number(process.env.ORT_THREADS) || 'default', loadAvgStart: +load0.toFixed(1), loadAvgEnd: +os.loadavg()[0].toFixed(1), model: `${CFG.detModel} + ${CFG.visModel}`, platform: `${process.platform}-${process.arch}` }));
