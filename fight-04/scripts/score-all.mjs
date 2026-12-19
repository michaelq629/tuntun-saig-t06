import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeWithEmb, load, CFG } from '../lib/detect.mjs';
import { iou } from '../lib/image.mjs';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const SAMPLES = path.join(ROOT, 'samples');
const KINDS = ['fight', 'play', 'hug', 'dance', 'perform', 'sport', 'normal'];
const REF = fs.existsSync(path.join(ROOT, 'eval', 'ref-groups.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'ref-groups.json'), 'utf8')) : {};
const t0 = performance.now(); await load(); const loadMs = Math.round(performance.now() - t0);
const rows = [], ms = [], embOut = fs.createWriteStream(path.join(ROOT, 'emb.jsonl'));
let groupSame = 0, groupDiff = 0, missing = 0;
for (const d of fs.readdirSync(SAMPLES).sort().filter((x) => !process.env.ONLY || x.startsWith(process.env.ONLY))) {
  const idx = path.join(SAMPLES, d, 'index.json');
  if (!fs.existsSync(idx)) continue;
  for (const f of JSON.parse(fs.readFileSync(idx, 'utf8')).frames) {
    const file = path.join(SAMPLES, d, f), name = `${d}/${f}`;
    if (!fs.existsSync(file)) { missing++; continue; }
    const r = await analyzeWithEmb(fs.readFileSync(file));
    ms.push(r.ms.total);
    const g = r.groups[0];
    const ref = REF[name];
    if (ref !== undefined) { const same = (!g && !ref) || (g && ref && iou(g.box, ref) > 0.95); same ? groupSame++ : groupDiff++; }
    rows.push(g ? [name, g.n, ...g.box, ...KINDS.map((k) => +(g.by[k] || 0).toFixed(4))] : [name, 0]);
    if (g) embOut.write(JSON.stringify({ name, emb: r.emb[0] }) + '\n');
  }
}
embOut.end();
ms.sort((a, b) => a - b);
const q = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
console.log(JSON.stringify({ machine: { cpu: os.cpus()[0].model.trim(), cores: os.cpus().length, arch: process.arch, platform: process.platform, node: process.version, loadavg: os.loadavg().map((x) => +x.toFixed(2)) },
  model: CFG.visModel, threads: Number(process.env.ORT_THREADS) || 2, loadModelsMs: loadMs, pictures: ms.length, missing,
  timing: { p50: q(0.5), p90: q(0.9), p95: q(0.95), max: ms[ms.length - 1], under1s: +(ms.filter((v) => v <= 1000).length / ms.length).toFixed(3) },
  groupsVsReference: { same: groupSame, different: groupDiff }, kinds: KINDS, when: new Date().toISOString() }));
for (const r of rows) console.log(JSON.stringify(r));
