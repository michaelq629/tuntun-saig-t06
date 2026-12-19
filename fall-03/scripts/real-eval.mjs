import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { detect } from '../lib/detect.mjs';
import { waitForMemory } from './lib/memguard.mjs';
import { runSequence, DEFAULTS } from '../public/fall.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = process.argv[2];
const OUT = path.join(here, 'eval', 'real');
const DETS = path.join(here, 'eval', 'dets.json'), RESULTS = path.join(here, 'eval', 'results.json');
const full = JSON.parse(fs.readFileSync(DETS, 'utf8'));
const csv = (f) => Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n').slice(1).filter(Boolean).map((l) => { const [name, , ...d] = l.split(','); return [name.trim(), d.join(',').trim()]; }));
const clips = [];
for (const subj of fs.readdirSync(SRC).filter((d) => d.startsWith('Subject')).sort()) for (const type of ['Fall', 'ADL']) {
  const desc = csv(path.join(SRC, subj, `${type}.csv`));
  for (const f of fs.readdirSync(path.join(SRC, subj, type)).filter((x) => x.endsWith('.mp4')).sort()) {
    const id = `s${subj.replace(/\D/g, '')}_${type.toLowerCase()}_${f.replace('.mp4', '')}`;
    const d = desc[f] || '';
    clips.push({ id, src: path.join(SRC, subj, type, f), label: type === 'Fall' ? 'fall' : 'normal', desc: d, furniture: type === 'ADL' && /(bed|sofa|couch)/i.test(d) && /(sleep|lying|lie)/i.test(d) });
  }
}
let n = 0; const byHash = {};
for (const c of clips) {
  const dir = path.join(OUT, c.id);
  if (!fs.existsSync(path.join(dir, 'f00.jpg'))) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('nice', ['-n', '19', 'ffmpeg', '-loglevel', 'error', '-y', '-i', c.src, '-vf', 'tpad=stop_mode=clone:stop_duration=14,fps=1,scale=960:-2', '-q:v', '4', '-start_number', '0', path.join(dir, 'f%02d.jpg')]);
  }
  c.frames = fs.readdirSync(dir).filter((f) => /^f\d+\.jpg$/.test(f)).sort();
  for (const f of c.frames) {
    const key = `real:${c.id}/${f}`;
    if (full[key]) continue;
    const buf = fs.readFileSync(path.join(dir, f)), h = crypto.createHash('sha1').update(buf).digest('hex');
    if (byHash[h]) { full[key] = byHash[h]; continue; }
    await waitForMemory();
    const r = await detect(buf, { tiles: false });
    full[key] = byHash[h] = { w: r.w, h: r.h, people: r.people, ms: r.ms };
    if (++n % 40 === 0) { fs.writeFileSync(DETS, JSON.stringify(full)); console.log('detected', n); }
  }
}
fs.writeFileSync(DETS, JSON.stringify(full));
const rows = clips.map((c) => {
  const ev = runSequence(c.frames.map((f, i) => ({ t: i, people: full[`real:${c.id}/${f}`].people })), DEFAULTS).events;
  return { id: c.id, label: c.label, desc: c.desc, furniture: c.furniture, alerted: ev.length > 0, latency: ev[0]?.latency ?? null };
});
const cnt = (l) => ({ n: l.length, alerted: l.filter((r) => r.alerted).length });
const falls = rows.filter((r) => r.label === 'fall'), adl = rows.filter((r) => r.label === 'normal');
const real = { at: new Date().toISOString(), dataset: 'GMDCSA-24 (Alam et al. 2024; MIT on GitHub, CC BY 4.0 on Zenodo)', clips: rows.length,
  falls: cnt(falls), adl: cnt(adl), adlFurniture: cnt(adl.filter((r) => r.furniture)), adlOther: cnt(adl.filter((r) => !r.furniture)),
  latencyMax: Math.max(...falls.filter((r) => r.latency != null).map((r) => r.latency)), rows };
const R = JSON.parse(fs.readFileSync(RESULTS, 'utf8')); R.real = real; fs.writeFileSync(RESULTS, JSON.stringify(R, null, 1));
console.log(`真实演员：跌倒召回 ${real.falls.alerted}/${real.falls.n}；日常动作提示 ${real.adl.alerted}/${real.adl.n}（其中床/沙发上躺下 ${real.adlFurniture.alerted}/${real.adlFurniture.n}，其他 ${real.adlOther.alerted}/${real.adlOther.n}）`);
