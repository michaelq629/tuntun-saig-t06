import fs from 'node:fs';
import path from 'node:path';
import { finalProb, HEADS as LIVE_HEADS, PROMPTS } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const HEADS = process.env.HEADS_FILE ? JSON.parse(fs.readFileSync(process.env.HEADS_FILE, 'utf8')) : LIVE_HEADS;
const db = JSON.parse(fs.readFileSync(path.join(here, '.scratch', process.env.FEATS || 'feats.json'), 'utf8'));
const vec = (s) => new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer);
const set = process.env.SET || 'holdout2';
const idx = JSON.parse(fs.readFileSync(path.join(here, 'samples', set, 'index.json'), 'utf8'));
const rows = idx.items.map((it) => {
  const d = db[`${set}/${it.file}`] || { persons: [] };
  const c = Math.max(0, ...d.persons.map((p) => finalProb(HEADS.cover, vec(p.head), PROMPTS.head, 'cover').p));
  const b = Math.max(0, ...d.persons.map((p) => finalProb(HEADS.bundle, vec(p.body), PROMPTS.body, 'bundle').p));
  return { file: it.file, kind: it.kind, label: it.label, zh: it.zh, cover: c, bundle: b, hitCover: c >= HEADS.cover.thr, hitBundle: b >= HEADS.bundle.thr, persons: d.persons.length };
});
const pos = (l) => rows.filter((r) => r.label === l), neg = rows.filter((r) => !r.label);
const per = {}; for (const r of neg) { const k = (per[r.kind] ||= [0, 0]); k[1]++; if (r.hitCover || r.hitBundle) k[0]++; }
const out = { set, scoredAt: new Date().toISOString(), thresholds: { cover: HEADS.cover.thr, bundle: HEADS.bundle.thr }, alpha: { cover: HEADS.cover.alpha, bundle: HEADS.bundle.alpha },
  cover: `${pos('cover').filter((r) => r.hitCover).length}/${pos('cover').length}`, bundle: `${pos('bundle').filter((r) => r.hitBundle).length}/${pos('bundle').length}`,
  falseAlarms: `${neg.filter((r) => r.hitCover || r.hitBundle).length}/${neg.length}`, rate: +(neg.filter((r) => r.hitCover || r.hitBundle).length / neg.length).toFixed(4),
  perKind: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, `${v[0]}/${v[1]}`])),
  errors: rows.filter((r) => (r.label ? !(r.label === 'cover' ? r.hitCover : r.hitBundle) : r.hitCover || r.hitBundle)).map((r) => `${r.file} ${r.kind} ${r.zh} c${r.cover} b${r.bundle}`) };
fs.writeFileSync(process.env.OUT || path.join(here, 'eval', `${set === 'holdout2' ? 'unseen2' : set === 'holdout3' ? 'unseen3' : set}.json`), JSON.stringify({ ...out, rows }, null, 1));
console.log(JSON.stringify(out, null, 1));
