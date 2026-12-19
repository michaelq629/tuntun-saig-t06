import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { detect } from '../lib/detect.mjs';
import { waitForMemory } from './lib/memguard.mjs';
import { DEFAULTS } from '../public/fall.js';
import { loadSets, score } from './lib/score.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const SAMPLES = path.join(here, 'samples');
const EDGE = path.join(here, 'eval', 'edge');
const RESULTS = path.join(here, 'eval', 'results.json');
const base = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'dets.json'), 'utf8'));
const sets = loadSets(SAMPLES);

const occl = (set, f) => {
  const p = [...(base[`${set}/${f}`]?.people || [])].sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
  if (!p) return 'null';
  const [x, y, w, h] = p.box;
  return `drawbox=x=${x - 4}:y=${Math.round(y + h * 0.5)}:w=${w + 8}:h=${Math.round(h * 0.6)}:color=0x6b6b6b:t=fill`;
};
const CONDS = [
  { name: 'blur', zh: '失焦模糊（高斯 σ=4）', en: 'Out of focus (Gaussian σ=4)', vf: () => 'gblur=sigma=4', q: 4 },
  { name: 'lowres', zh: '低分辨率（1/4）＋ JPEG 强压缩', en: 'Quarter resolution + heavy JPEG', vf: () => 'scale=iw/4:-2,scale=iw*4:-2', q: 28 },
  { name: 'dark', zh: '夜间变暗＋噪点', en: 'Dark + sensor noise', vf: () => 'eq=brightness=-0.28:gamma=0.75,noise=alls=18:allf=t', q: 6 },
  { name: 'occlusion', zh: '遮挡：人框下半部用灰块盖住', en: 'Occlusion: lower half of the person box covered', vf: occl, q: 4 },
];
const only = process.argv.slice(2);
const prev = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
const out = [];
for (const c of CONDS.filter((x) => !only.length || only.includes(x.name))) {
  const cache = {}; const byHash = {};
  for (const s of sets) {
    fs.mkdirSync(path.join(EDGE, c.name, s.name), { recursive: true });
    for (const f of s.frames) {
      const dst = path.join(EDGE, c.name, s.name, f);
      if (!fs.existsSync(dst)) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(SAMPLES, s.name, f), '-vf', c.vf(s.name, f), '-q:v', String(c.q), dst]);
      const detsFile = `${dst}.json`;
      if (fs.existsSync(detsFile)) { cache[`${s.name}/${f}`] = JSON.parse(fs.readFileSync(detsFile, 'utf8')); continue; }
      const buf = fs.readFileSync(dst), h = crypto.createHash('sha1').update(buf).digest('hex');
      if (!byHash[h]) await waitForMemory();
      const r = byHash[h] || (await detect(buf)).people;
      byHash[h] = r; cache[`${s.name}/${f}`] = r; fs.writeFileSync(detsFile, JSON.stringify(r));
    }
  }
  const r = score(sets, (set, f) => cache[`${set}/${f}`], DEFAULTS);
  out.push({ name: c.name, zh: c.zh, en: c.en, recall: r.recall, fpRate: r.fpRate, fallsHit: r.fallsHit, falls: r.falls, normalsAlerted: r.normalsAlerted, normals: r.normals, latencyMax: r.latencyMax });
  console.log(c.name, `召回 ${r.fallsHit}/${r.falls}`, `误报 ${r.normalsAlerted}/${r.normals}`);
}
const keep = (prev.edge?.conditions || []).filter((x) => !out.some((o) => o.name === x.name));
prev.edge = { at: new Date().toISOString(), conditions: [...keep, ...out].sort((a, b) => CONDS.findIndex((c) => c.name === a.name) - CONDS.findIndex((c) => c.name === b.name)) };
fs.writeFileSync(RESULTS, JSON.stringify(prev, null, 1));
