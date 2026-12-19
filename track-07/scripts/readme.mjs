// Fill README.md and docs/DETAILS.md from their .tmpl.md templates with the measured numbers in eval/ (results, crossval, edge), so the
// README never drifts from what the self-test actually produced. Usage: node scripts/readme.mjs [night-before]
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', f), 'utf8'));
const r = J('results.json'), cv = J('crossval.json'), edge = J('edge.json');
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const night = edge.rows.find((x) => x.key === 'night');
const map = {
  R: pct(r.recall), P: pct(r.precision), RF: `${r.found}/${r.want}`, PF: `${r.found}/${r.hits}`, O: `${r.orderOk}/${r.queries}`, MS: Math.max(1, Math.round(r.slowestMs)),
  CVR: pct(cv.recall), CVP: pct(cv.precision), Z: r.th.z, NIGHT0: process.argv[2] || '10.4%', NIGHT1: night ? pct(night.recall) : '—',
  SWEEP: r.sweep.filter((s) => s.th >= 2 && s.th <= 3.5).map((s) => `| ${s.th} | ${pct(s.recall)} | ${pct(s.precision)} |`).join('\n'),
  EDGE: edge.rows.map((x) => `| ${x.zh} | ${pct(x.recall)} | ${pct(x.precision)} |`).join('\n'),
};
const render = (tmpl, out) => fs.writeFileSync(path.join(ROOT, out), fs.readFileSync(path.join(ROOT, tmpl), 'utf8').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in map ? String(map[k]) : m)));
render('README.tmpl.md', 'README.md');
render('docs/DETAILS.tmpl.md', 'docs/DETAILS.md');
console.log('README.md and docs/DETAILS.md written', Object.entries(map).filter(([k]) => !['SWEEP', 'EDGE'].includes(k)).map(([k, v]) => `${k}=${v}`).join(' '));
