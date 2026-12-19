import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { detect, mergeTiles, needsTiles } from '../lib/detect.mjs';
import { waitForMemory } from './lib/memguard.mjs';
import { DEFAULTS } from '../public/fall.js';
import { loadSets, score } from './lib/score.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const GROUPS = { sample: path.join(here, 'samples'), dev: path.join(here, 'eval', 'dev'), holdout: path.join(here, 'eval', 'holdout') };
const HOLDOUT = process.argv.includes('--holdout');
const use = HOLDOUT ? ['holdout'] : ['sample', 'dev'];
const DETS = path.join(here, 'eval', 'dets.json'), TILES = path.join(here, 'eval', 'tiles.json'), RESULTS = path.join(here, 'eval', 'results.json');
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
const full = read(DETS), tiles = read(TILES);
const keyOf = (g, set, f) => (g === 'sample' ? `${set}/${f}` : `${g}:${set}/${f}`);

const sets = use.flatMap((g) => (fs.existsSync(GROUPS[g]) ? loadSets(GROUPS[g]).map((s) => ({ ...s, group: g, key: `${g}:${s.name}` })) : []));
let n = 0; const ms = []; const byHash = {};
const save = () => { fs.writeFileSync(DETS, JSON.stringify(full)); fs.writeFileSync(TILES, JSON.stringify(tiles)); };
for (const s of sets) for (const f of s.frames) {
  const key = keyOf(s.group, s.name, f);
  if (!full[key] || !tiles[key]) {
    const buf = fs.readFileSync(path.join(GROUPS[s.group], s.name, f));
    const h = crypto.createHash('sha1').update(buf).digest('hex');
    if (byHash[h]) { full[key] ||= byHash[h].full; tiles[key] ||= byHash[h].tiles; } else {
      await waitForMemory();
      const r = await detect(buf, { only: full[key] ? 'tiles' : undefined, tiles: true });
      full[key] ||= { w: r.w, h: r.h, people: r.people.filter((p) => !p.tile), ms: r.ms };
      tiles[key] = r.cands;
      if (!full[key].msTiles) full[key].msTiles = r.ms.total;
      byHash[h] = { full: full[key], tiles: tiles[key] };
      if (++n % 20 === 0) { save(); console.log('detected', n); }
    }
  }
  ms.push(full[key].ms.total);
}
save();

const withTiles = (g, set, f) => { const key = keyOf(g, set, f), det = full[key]; return needsTiles(det.people, det.h) ? mergeTiles(det.people, tiles[key] || []) : det.people; };
const noTiles = (g, set, f) => full[keyOf(g, set, f)].people;
const run = (peopleOf, cfg = DEFAULTS, only) => score(sets.filter((s) => !only || s.group === only), (key, f) => { const [g, set] = key.split(':'); return peopleOf(g, set, f); }, cfg);
for (const s of sets) { s.title ||= { zh: s.name, en: s.name }; s.display = s.name; s.name = s.key; }

const main = run(withTiles), before = run(noTiles);
const sorted = [...ms].sort((a, b) => a - b);
const fmt = (r) => ({ recall: r.recall, fallsHit: r.fallsHit, falls: r.falls, fpRate: r.fpRate, normalsAlerted: r.normalsAlerted, normals: r.normals, latencyMax: r.latencyMax, latencyAvg: r.latencyAvg });
const out = read(RESULTS);
if (HOLDOUT) {
  out.holdout = { at: new Date().toISOString(), cfg: DEFAULTS, ...main, noTiles: fmt(before), sequences: sets.length };
} else {
  Object.assign(out, { at: new Date().toISOString(), cfg: DEFAULTS, model: 'RTMO-s 640 + 按需分块 / tiles on demand (OpenMMLab, Apache-2.0)', ...main,
    groups: Object.fromEntries(use.map((g) => [g, fmt(run(withTiles, DEFAULTS, g))])), noTiles: fmt(before),
    msPerFrame: { median: sorted[Math.floor(sorted.length / 2)], p90: sorted[Math.floor(sorted.length * 0.9)] }, frames: ms.length,
    holdSweep: [5, 8, 10, 12, 15].map((h) => { const r = run(withTiles, { ...DEFAULTS, holdSec: h }); return { holdSec: h, recall: r.recall, fpRate: r.fpRate, latencyMax: r.latencyMax }; }) });
}
fs.writeFileSync(RESULTS, JSON.stringify(out, null, 1));
for (const r of main.rows) console.log(r.ok ? '✓' : '✗', r.label.padEnd(6), r.name.padEnd(28), r.alerted ? `提示 @${r.alertAt}s 时延 ${r.latency}s` : '无提示');
console.log(`${HOLDOUT ? '留出集' : '开发集'}（分块）召回 ${main.fallsHit}/${main.falls}  误报 ${main.normalsAlerted}/${main.normals}  最长时延 ${main.latencyMax}s`);
console.log(`${HOLDOUT ? '留出集' : '开发集'}（不分块）召回 ${before.fallsHit}/${before.falls}  误报 ${before.normalsAlerted}/${before.normals}`);
