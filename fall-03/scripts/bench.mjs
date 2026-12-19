import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detect, load } from '../lib/detect.mjs';

const dir = process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'bench');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => fs.readFileSync(path.join(dir, f)));
await load();
await detect(files[0], { tiles: true });
const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
const out = {};
for (const tiles of [false, 'auto', true]) {
  const t = [];
  for (const b of files) { const r = await detect(b, { tiles }); t.push(r.ms.total); }
  out[tiles === true ? 'alwaysTiles' : tiles === 'auto' ? 'tilesOnDemand' : 'fullOnly'] = { medianMs: med(t), meanMs: Math.round(t.reduce((a, b) => a + b, 0) / t.length), maxMs: Math.max(...t), frames: t.length };
}
const line = JSON.stringify({ cpu: os.cpus()[0].model, cores: os.cpus().length, platform: `${process.platform}-${process.arch}`, node: process.version, threads: process.env.ORT_THREADS || 'default', mem: `${Math.round(process.memoryUsage().rss / 1048576)} MB rss`, ...out });
console.log(line);
if (process.argv[4]) fs.writeFileSync(process.argv[4], line + '\n');
