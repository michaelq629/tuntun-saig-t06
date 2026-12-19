import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const file = process.argv[2];
let text = fs.readFileSync(file); if (file.endsWith('.gz')) text = zlib.gunzipSync(text);
const lines = text.toString('utf8').trim().split('\n');
const head = JSON.parse(lines[0]), K = head.kinds;
const meta = {}, by = {};
for (const l of lines.slice(1)) {
  const r = JSON.parse(l), [name, n] = r, s = name.split('/')[0];
  meta[s] ||= JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', s, 'index.json'), 'utf8'));
  const p = n ? Object.fromEntries(K.map((k, i) => [k, r[6 + i]])) : null;
  (by[s] ||= []).push({ i: Number(name.match(/f(\d+)\.jpg$/)[1]), p });
}
for (const s in by) by[s].sort((a, b) => a.i - b.i);

const SCORE = {
  fight: (p) => (p ? p.fight : 0),
  beat: (p) => (p && K.every((k) => k === 'fight' || p.fight > p[k]) ? p.fight : 0),
};
function fire(sc, { t, k, m, s }) {
  const hot = sc.map((v) => v >= t);
  for (let i = 0; i < sc.length; i++) {
    if (!hot[i]) continue;
    let n = 0, strong = false;
    for (let j = Math.max(0, i - m + 1); j <= i; j++) if (hot[j]) { n++; if (sc[j] >= s) strong = true; }
    if (n >= k && strong) { let key = i; while (key > 0 && hot[key - 1]) key--; return { at: i, key }; }
  }
  return null;
}
const RUBRIC = ['play', 'hug', 'perform'];
function measure(cfg, splits, list = Object.keys(by).filter((s) => !meta[s].aug && splits.includes(meta[s].split))) {
  let F = 0, f = 0, N = 0, fa = 0, A = 0, aa = 0; const wrong = [];
  for (const s of list) {
    const ev = fire(by[s].map((x) => SCORE[cfg.score](x.p)), cfg), L = meta[s].label;
    if (L === 'fight') { F++; if (ev) f++; else wrong.push(s); }
    else { A++; if (ev) aa++; if (RUBRIC.includes(L)) { N++; if (ev) { fa++; wrong.push(s); } } }
  }
  return { F, f, N, fa, A, aa, recall: f / (F || 1), fpr: fa / (N || 1), wrong };
}
const grid = [];
for (const score of Object.keys(SCORE)) for (const t of [0.4, 0.5, 0.6, 0.7, 0.8]) for (const [k, m] of [[2, 3], [3, 4], [3, 5], [4, 5]]) for (const s of [0, 0.8, 0.85, 0.9, 0.95]) {
  if (s && s <= t) continue;
  const cfg = { score, t, k, m, s };
  grid.push({ cfg, old: measure(cfg, ['tune', 'holdout']) });
}
const ok = grid.filter((g) => g.old.recall >= 0.85).sort((a, b) => a.old.fa - b.old.fa || b.old.f - a.old.f);
const top = Number(process.argv[process.argv.indexOf('--top') + 1]) || 15;
const fmt = (g) => `${g.cfg.score.padEnd(5)} t${g.cfg.t} ${g.cfg.k}/${g.cfg.m} strong${g.cfg.s || '-'}`.padEnd(32);
console.log(`model ${head.model} · ${head.machine?.cpu} · ${lines.length - 1} pictures`);
console.log('— on tuning + held-out 1 (selection data) —');
for (const g of ok.slice(0, top)) console.log(fmt(g), `recall ${g.old.f}/${g.old.F}  rubric FA ${g.old.fa}/${g.old.N}  all-neg FA ${g.old.aa}/${g.old.A}  wrong: ${g.old.wrong.join(',')}`);
const best = ok.filter((g) => g.old.fa === ok[0].old.fa && g.old.f === ok[0].old.f);
const pick = best[Math.floor(best.length / 2)];
if (pick) {
  const h2 = measure(pick.cfg, ['holdout2']), all = measure(pick.cfg, ['tune', 'holdout', 'holdout2']);
  console.log(`\nPICK ${fmt(pick)} (middle of ${best.length} tied configs)`);
  console.log(`held-out 2 (scored once): recall ${h2.f}/${h2.F}, rubric FA ${h2.fa}/${h2.N}, all-neg FA ${h2.aa}/${h2.A}  wrong: ${h2.wrong.join(',')}`);
  console.log(`all data: recall ${all.f}/${all.F} = ${(all.recall * 100).toFixed(1)}%, rubric FA ${all.fa}/${all.N} = ${(all.fpr * 100).toFixed(1)}%`);
  console.log(JSON.stringify({ pick: pick.cfg }));
}
