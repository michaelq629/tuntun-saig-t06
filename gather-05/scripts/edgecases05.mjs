import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load } from '../lib/infer.mjs';
import { evaluateSequence } from '../lib/sequence.mjs';
import { FULL } from '../public/geometry.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [degradedRoot, conditionList] = process.argv.slice(2);
if (!degradedRoot || !conditionList) {
  console.error('用法 / usage: node scripts/edgecases05.mjs <degraded-root> <cond,...>   (root holds surge/<cond>/ and v5/<cond>/)');
  process.exit(1);
}
const MIDDLE_ZONE = { name: '中部', pts: [[0.2, 0.35], [0.8, 0.35], [0.85, 0.95], [0.15, 0.95]], wl: 'none' };
const ZONES = {
  surge: JSON.parse(fs.readFileSync(path.join(ROOT, 'samples/surge/index.json'), 'utf8')).zones,
  v5: [{ name: '全画面', pts: FULL, wl: 'none' }, MIDDLE_ZONE],
};

async function runCondition(set, condition) {
  const dir = path.join(degradedRoot, set, condition);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort();
  const results = [];
  for (const file of files) results.push(await analyze(fs.readFileSync(path.join(dir, file)), { boxes: false }));
  const fired = evaluateSequence(results, ZONES[set]).events.filter((e) => e.fired);
  return { set, condition, frames: files.length, types: [...new Set(fired.map((e) => e.type))], prompts: fired.length, firstAt: fired.map((e) => `${e.type}@${e.k + 1}`) };
}

await load();
const report = [];
for (const condition of conditionList.split(',')) {
  for (const set of Object.keys(ZONES)) {
    const result = await runCondition(set, condition);
    report.push(result);
    console.log(JSON.stringify(result));
  }
}
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(report, null, 1));
