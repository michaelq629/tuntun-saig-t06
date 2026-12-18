// Speed benchmark with the exact runtime pipeline: every sample image, several rounds, per-stage times.
// Usage: node scripts/bench.mjs [rounds=3]    (on the Mac: ./bench-mac.sh)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load, providerName } from '../lib/infer.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rounds = Number(process.argv[2]) || 3;
const idx = JSON.parse(fs.readFileSync(path.join(root, 'samples/ds/index.json'), 'utf8'));
const seq = JSON.parse(fs.readFileSync(path.join(root, 'samples/seq01/index.json'), 'utf8'));
const files = [...idx.map((s) => s.file), ...seq.frames.filter((_, i) => i % 3 === 0)].map((f) => path.join(root, f));
// The browser sends 768-px JPEGs; the sample files are larger, so this also times the server-side resize (pessimistic).
const t0 = Date.now(); await load(); const loadMs = Date.now() - t0;
await analyze(fs.readFileSync(files[0])); // warm-up
const rows = [];
for (let r = 0; r < rounds; r++) for (const f of files) { const res = await analyze(fs.readFileSync(f)); rows.push({ f: path.basename(f), n: res.count, ...res.ms }); }
const q = (k, p) => { const v = rows.map((x) => x[k]).sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(v.length * p))]; };
const cpu = os.cpus()[0]?.model || 'unknown';
console.log(`机器 ${cpu} · ${os.cpus().length} 核 · ${os.platform()} ${os.arch()} · 负载 ${os.loadavg()[0].toFixed(1)} · ONNX Runtime ${providerName()} · 模型加载 ${loadMs} ms`);
console.log(`${rows.length} 次处理（${files.length} 张 × ${rounds} 轮）`);
for (const k of ['decode', 'density', 'detect', 'total']) console.log(`  ${k.padEnd(8)} 中位 ${String(q(k, 0.5)).padStart(5)} ms   P90 ${String(q(k, 0.9)).padStart(5)} ms   最慢 ${String(q(k, 1)).padStart(5)} ms`);
const over = rows.filter((x) => x.total > 1000).length;
console.log(over ? `✗ ${over} 次超过 1 秒` : '✓ 全部 ≤1 秒');
