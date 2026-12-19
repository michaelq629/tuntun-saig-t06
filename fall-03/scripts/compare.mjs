import fs from 'node:fs';
import path from 'node:path';
import { loadSets } from './lib/score.mjs';
import { mergeTiles, needsTiles } from '../lib/detect.mjs';
import * as neu from '../public/fall.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const old = await import(path.resolve(process.argv[2]));
const full = JSON.parse(fs.readFileSync(path.join(here, 'eval/dets.json'))), tiles = JSON.parse(fs.readFileSync(path.join(here, 'eval/tiles.json')));
const G = { sample: 'samples', dev: 'eval/dev', holdout: 'eval/holdout' };
const key = (g, set, f) => (g === 'sample' ? `${set}/${f}` : `${g}:${set}/${f}`);
const withTiles = (det, tileCands) => (needsTiles(det.people, det.h) ? mergeTiles(det.people, tileCands || []) : det.people);
const stat = (rows) => { const f = rows.filter((x) => x.label === 'fall'), n = rows.filter((x) => x.label === 'normal'); return { fallsHit: f.filter((x) => x.hit).length, falls: f.length, normalsAlerted: n.filter((x) => x.hit).length, normals: n.length }; };
const out = {};
for (const g of Object.keys(G)) {
  const sets = loadSets(path.join(here, G[g]));
  const rowsOld = sets.map((s) => ({ label: s.label, hit: old.runSequence(s.frames.map((f, i) => ({ t: i, people: full[key(g, s.name, f)].people })), old.DEFAULTS).events.length > 0 }));
  const rowsNew = sets.map((s) => ({ label: s.label, hit: neu.runSequence(s.frames.map((f, i) => ({ t: i, people: withTiles(full[key(g, s.name, f)], tiles[key(g, s.name, f)]) })), neu.DEFAULTS).events.length > 0 }));
  out[g] = { before: stat(rowsOld), after: stat(rowsNew) };
  console.log(g.padEnd(8), JSON.stringify(out[g]));
}
const R = JSON.parse(fs.readFileSync(path.join(here, 'eval/results.json')));
R.compare = { beforeName: process.argv[3] || 'v1', ...out };
fs.writeFileSync(path.join(here, 'eval/results.json'), JSON.stringify(R, null, 1));
