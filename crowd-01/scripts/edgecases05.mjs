// #05 under bad conditions: run the gathering sample and a normal-flow set from degraded copies
// (scripts/build/degrade.py) through the same model and rules as the page.
// Usage: node scripts/edgecases05.mjs <degraded-root> <cond,...>   (root contains surge/<cond>/ and v5/<cond>/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load } from '../lib/infer.mjs';
import { zoneCount, inZone, FULL } from '../public/geometry.js';
import { DEFAULT_RULES, evaluate, stillness } from '../public/gather-rules.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [degRoot, condArg] = process.argv.slice(2);
const MID = { name: '中部', pts: [[0.2, 0.35], [0.8, 0.35], [0.85, 0.95], [0.15, 0.95]], wl: 'none' };
const ZONES = {
  surge: JSON.parse(fs.readFileSync(path.join(root, 'samples/surge/index.json'), 'utf8')).zones,
  v5: [{ name: '全画面', pts: FULL, wl: 'none' }, MID],
};
async function run(set, cond) {
  const dir = path.join(degRoot, set, cond); const zones = ZONES[set];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort(); const fr = [];
  for (const [k, f] of files.entries()) {
    const res = await analyze(fs.readFileSync(path.join(dir, f)), { boxes: false });
    res.density.data = Float32Array.from(Buffer.from(res.density.b64, 'base64'), (b) => (b / 255) * res.density.scale);
    fr.push({ res, t: k * 90, zc: zones.map((z) => zoneCount(res, z.pts)), still: zones.map((z) => (k ? stillness(fr[k - 1].res, res, z.pts, inZone) : null)) });
  }
  const ev = evaluate(fr, zones, [], DEFAULT_RULES).filter((e) => e.fired);
  return { set, cond, frames: files.length, types: [...new Set(ev.map((e) => e.type))], prompts: ev.length, firstAt: ev.map((e) => `${e.type}@${e.k + 1}`) };
}
await load();
const out = [];
for (const cond of condArg.split(',')) for (const set of ['surge', 'v5']) { const r = await run(set, cond); out.push(r); console.log(JSON.stringify(r)); }
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
