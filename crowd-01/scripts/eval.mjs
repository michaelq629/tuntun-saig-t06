// Accuracy + speed self-test with the exact runtime pipeline (lib/infer.mjs).
// Usage: node scripts/eval.mjs <dir-with-meta.json> [N] [size] [mode]
// meta.json = [{file, count}] (ShanghaiTech test sets converted to JPEG).
import fs from 'node:fs'; import path from 'node:path';
import { analyze, load } from '../lib/infer.mjs';
const [dir, N = '40', size = '1024', mode = 'auto'] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
const step = Math.max(1, Math.floor(meta.length / Number(N)));
const pick = meta.filter((_, i) => i % step === 0).slice(0, Number(N));
await load();
await analyze(fs.readFileSync(path.join(dir, pick[0].file)), { maxSide: Number(size), mode }); // warm-up
const rows = [];
for (const m of pick) {
  const r = await analyze(fs.readFileSync(path.join(dir, m.file)), { maxSide: Number(size), mode });
  rows.push({ file: m.file, gt: m.count, pred: r.count, err: (r.count - m.count) / m.count, model: r.model, method: r.method, ms: r.ms.total });
}
const abs = rows.map((r) => Math.abs(r.err)).sort((a, b) => a - b);
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
const sum = { dir: path.basename(dir), n: rows.length, size: Number(size), mode, meanAbsErrPct: +(100 * abs.reduce((a, b) => a + b, 0) / abs.length).toFixed(1), medianAbsErrPct: +(100 * abs[Math.floor(abs.length / 2)]).toFixed(1), within10pct: +(abs.filter((e) => e <= 0.1).length / abs.length * 100).toFixed(0), biasPct: +(100 * rows.reduce((a, r) => a + r.err, 0) / rows.length).toFixed(1), msMedian: ms[Math.floor(ms.length / 2)], msP90: ms[Math.floor(ms.length * 0.9)] };
console.log(JSON.stringify(sum));
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ summary: sum, rows }, null, 1));
