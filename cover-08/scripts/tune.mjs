import fs from 'node:fs';
import path from 'node:path';
import { finalProb, HEADS, PROMPTS } from '../lib/detect.mjs';
import { DEFAULTS } from '../public/rules.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const db = JSON.parse(fs.readFileSync(path.join(here, '.scratch', process.env.FEATS || 'feats.json'), 'utf8'));
const vec = (s) => new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer);
const useHold = process.argv.includes('--holdout');
const tc = DEFAULTS.coverThr, tb = DEFAULTS.bundleThr;
const rows = [];
for (const set of fs.readdirSync(path.join(here, 'samples')).filter((d) => fs.existsSync(path.join(here, 'samples', d, 'index.json')))) {
  const idx = JSON.parse(fs.readFileSync(path.join(here, 'samples', set, 'index.json'), 'utf8'));
  if ((set === 'holdout') !== useHold || set === 'edge' || set === 'scenes') continue;
  for (const it of idx.items) {
    const d = db[`${set}/${it.file}`]; if (!d) continue;
    const cover = Math.max(0, ...d.persons.map((p) => finalProb(HEADS.cover, vec(p.head), PROMPTS.head, 'cover').p));
    const bundle = Math.max(0, ...d.persons.map((p) => finalProb(HEADS.bundle, vec(p.body), PROMPTS.body, 'bundle').p));
    rows.push({ set, file: it.file, kind: it.kind, label: it.label, cover, bundle, n: d.persons.length });
  }
}
const kinds = [...new Set(rows.map((r) => r.kind))];
for (const k of kinds) {
  const r = rows.filter((x) => x.kind === k);
  const f = (x) => x.toFixed(2);
  console.log(k.padEnd(9), `n=${r.length}`, 'cover≥thr', r.filter((x) => x.cover >= tc).length, 'bundle≥thr', r.filter((x) => x.bundle >= tb).length,
    '| cover', r.map((x) => f(x.cover)).join(' '), '| bundle', r.map((x) => f(x.bundle)).join(' '));
}
const neg = rows.filter((r) => !r.label);
const fp = neg.filter((r) => r.cover >= tc || r.bundle >= tb);
console.log(`recall cover ${rows.filter((r) => r.label === 'cover' && r.cover >= tc).length}/${rows.filter((r) => r.label === 'cover').length}`,
  `bundle ${rows.filter((r) => r.label === 'bundle' && r.bundle >= tb).length}/${rows.filter((r) => r.label === 'bundle').length}`,
  `FP ${fp.length}/${neg.length}`, fp.map((r) => `${r.set}/${r.file}(${r.cover.toFixed(2)},${r.bundle.toFixed(2)})`).join(' '));
