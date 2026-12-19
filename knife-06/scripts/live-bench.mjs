import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const base = process.argv[2] || 'http://localhost:5749';
const N = Number(process.argv[3]) || 60;
const files = ['blade', 'confuser', 'holdout', 'conceal', 'conceal2', 'edge'].flatMap((s) => fs.readdirSync(path.join(here, 'samples', s)).filter((f) => f.endsWith('.jpg')).sort().map((f) => path.join(here, 'samples', s, f)));
const step = Math.max(1, Math.floor(files.length / N));
const pick = Array.from({ length: N }, (_, i) => files[(i * step) % files.length]);
const server = [], wall = [], load0 = os.loadavg()[0];
for (const f of pick) {
  const body = fs.readFileSync(f), t = performance.now();
  const r = await fetch(`${base}/api/analyze`, { method: 'POST', body, headers: { 'content-type': 'image/jpeg' } });
  const j = await r.json();
  wall.push(performance.now() - t);
  if (!r.ok) throw new Error(`${f}: ${j.error}`);
  server.push(j.ms.total);
}
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
const sum = (a) => ({ p50: q(a, 0.5), p95: q(a, 0.95), max: Math.round(Math.max(...a)), over1s: a.filter((x) => x > 1000).length });
console.log(JSON.stringify({ base, requests: N, server: sum(server), wall: sum(wall), loadAvgStart: +load0.toFixed(1), loadAvgEnd: +os.loadavg()[0].toFixed(1) }));
