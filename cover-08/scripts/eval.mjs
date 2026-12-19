import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, CFG } from '../lib/detect.mjs';
import { createCameras } from '../lib/cameras.mjs';
import { hits, DEFAULTS, cleanSettings, beijingToday, setDefaultThresholds } from '../public/rules.js';
import { HEADS } from '../lib/detect.mjs';
import { KINDS } from './make-index.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const S = path.join(here, 'samples');
setDefaultThresholds({ cover: HEADS.cover.thr, bundle: HEADS.bundle.thr });
const ST = cleanSettings(DEFAULTS);
const idx = (set) => JSON.parse(fs.readFileSync(path.join(S, set, 'index.json'), 'utf8'));
const times = [];
const bagRatio = (r) => { const p = r.persons[0]; if (!p) return null; const [x, y, w, h] = p.box;
  const on = (r.bags || []).filter((b) => { const cx = b.box[0] + b.box[2] / 2, cy = b.box[1] + b.box[3] / 2; return cx > x - w * 0.5 && cx < x + w * 1.5 && cy > y && cy < y + h; });
  return on.length ? { kind: on[0].kind, ratio: +(Math.max(...on.map((b) => b.box[3])) / h).toFixed(2) } : null; };
const maxOf = (r, f) => Math.max(0, ...r.persons.filter((p) => p.head).map(f));
async function run(file, meta, thr = ST) {
  const r = await analyze(fs.readFileSync(file));
  times.push(r.ms.total);
  const h = hits(r, thr);
  const row = { ...meta, cover: +maxOf(r, (p) => p.head.cover).toFixed(3), bundle: +maxOf(r, (p) => p.body.bundle).toFixed(3),
    zsCover: +maxOf(r, (p) => p.head.zs).toFixed(3), zsBundle: +maxOf(r, (p) => p.body.zs).toFixed(3),
    hitCover: h.cover.length > 0, hitBundle: h.bundle.length > 0, persons: r.persons.length, bag: bagRatio(r), small: r.persons.filter((p) => p.small).length, ms: r.ms.total };
  process.stdout.write(ok(row) ? '.' : 'x');
  return row;
}
const ok = (r) => (r.label ? (r.label === 'cover' ? r.hitCover : r.hitBundle) : !r.hitCover && !r.hitBundle);
const summary = (rows) => {
  const c = rows.filter((r) => r.label === 'cover'), b = rows.filter((r) => r.label === 'bundle'), n = rows.filter((r) => !r.label);
  const f = n.filter((r) => r.hitCover || r.hitBundle).length;
  return { images: rows.length, cover: { pos: c.length, found: c.filter((r) => r.hitCover).length }, bundle: { pos: b.length, found: b.filter((r) => r.hitBundle).length },
    negatives: { n: n.length, false: f, rate: n.length ? f / n.length : 0 } };
};
const load = os.loadavg()[0].toFixed(1);

const holdRows = [];
const UNSEEN = process.env.UNSEEN || 'holdout2';
for (const it of idx(UNSEEN).items) holdRows.push(await run(path.join(S, UNSEEN, it.file), { set: UNSEEN, file: it.file, kind: it.kind, label: it.label, zh: it.zh, en: it.en }));
const holdout = summary(holdRows);
const disjoint = null;
const veilRows = holdRows.filter((r) => r.kind === 'veil');

const cv = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'cv.json'), 'utf8'));
const TUNING = ['cover', 'bundle', 'hanfu', 'cosplay', 'hatmask', 'ethnic', 'veil', 'normal', 'holdout', ...(process.env.POOL_EXTRA ? process.env.POOL_EXTRA.split(',') : [])];
const tunRows = TUNING.flatMap((set) => idx(set).items.map((it) => {
  const k = `${set}/${it.file}`, cvC = cv.cover[k] ?? 0, cvB = cv.bundle[k] ?? 0;
  return { set, file: it.file, kind: it.kind, label: it.label, zh: it.zh, en: it.en, cover: cvC, bundle: cvB, hitCover: cvC >= ST.coverThr, hitBundle: cvB >= ST.bundleThr };
}));
const tuning = summary(tunRows);

const negRows = [...tunRows, ...holdRows].filter((r) => !r.label);
const perKind = {};
for (const r of negRows) {
  const k = (perKind[r.kind] ||= { n: 0, false: 0, zh: KINDS[r.kind][0], en: KINDS[r.kind][1], maxCover: 0, maxBundle: 0 });
  k.n++; k.false += r.hitCover || r.hitBundle ? 1 : 0; k.maxCover = Math.max(k.maxCover, r.cover); k.maxBundle = Math.max(k.maxBundle, r.bundle);
}
const allNeg = { n: negRows.length, false: negRows.filter((r) => r.hitCover || r.hitBundle).length };
allNeg.rate = allNeg.false / allNeg.n;

const zs = summary(holdRows.map((r) => ({ ...r, hitCover: r.zsCover >= 0.5, hitBundle: r.zsBundle >= 0.5 })));

const sweep = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((t) => {
  const s = summary(holdRows.map((r) => ({ ...r, hitCover: r.cover >= t, hitBundle: r.bundle >= t })));
  return { t, cover: s.cover.found / s.cover.pos, bundle: s.bundle.found / s.bundle.pos, fp: s.negatives.rate };
});

const scenes = [];
for (const sc of JSON.parse(fs.readFileSync(path.join(S, 'scenes.json'), 'utf8'))) {
  const out = {};
  for (const [label, hhmm] of [['night', '23:00'], ['day', '14:00']]) {
    const cams = createCameras(), base = beijingToday(hhmm), settings = { ...ST, enabled: true }, steps = [];
    for (const f of sc.frames) {
      const r = await analyze(fs.readFileSync(path.join(S, f.sample))); times.push(r.ms.total);
      const st = cams.step({ camera: sc.camera, at: base + f.dt * 1000, res: r, settings });
      steps.push({ dt: f.dt, kind: st.decision.kind, prompts: st.decision.prompts });
    }
    const first = steps.find((s) => s.prompts.length);
    out[label] = { steps, prompted: steps.flatMap((s) => s.prompts), firstAt: first ? first.dt : null };
  }
  const got = out.night.prompted[0] || null;
  scenes.push({ id: sc.id, zh: sc.zh, en: sc.en, expect: sc.expect, got, firstAt: out.night.firstAt, prompts: out.night.prompted.length,
    dayPrompts: out.day.prompted.length, ok: got === sc.expect && out.night.prompted.length <= 1 && out.day.prompted.length === 0, steps: out.night.steps.map((s) => s.kind) });
  process.stdout.write('S');
}

const CONDS = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], blur: ['虚焦', 'Out of focus'], lowres: ['低清 JPEG', 'Low-res JPEG'] };
const AUG = path.join(here, 'eval-data');
const hl = Object.fromEntries(['holdout', 'holdout2', 'holdout3', 'holdout4'].filter((set) => fs.existsSync(path.join(S, set, 'index.json'))).flatMap((set) => idx(set).items).map((i) => [i.file, i]));
const edgeRows = [];
if (fs.existsSync(AUG)) for (const c of Object.keys(CONDS)) {
  for (const f of fs.readdirSync(path.join(AUG, c)).sort()) {
    const it = hl[f.split('__')[1]];
    edgeRows.push(await run(path.join(AUG, c, f), { set: `aug:${c}`, cond: c, file: f, kind: it.kind, label: it.label }));
  }
}
const conditions = Object.entries(CONDS).map(([c, [zh, en]]) => {
  const s = summary(edgeRows.filter((r) => r.cond === c));
  return { c, zh, en, pos: s.cover.pos + s.bundle.pos, found: s.cover.found + s.bundle.found, cover: s.cover, bundle: s.bundle, negatives: s.negatives };
});
const gen = [];
for (const it of idx('edge').items.filter((i) => i.file.startsWith('g_'))) gen.push(await run(path.join(S, 'edge', it.file), { file: it.file, kind: it.kind, label: it.label, zh: it.zh, en: it.en }));
console.log();

const sorted = [...times].sort((a, b) => a - b);
const strip = ({ set, file, kind, label, zh, en, cover, bundle, zsCover, zsBundle, hitCover, hitBundle, small, persons }) => ({ set, file, kind, label, zh, en, cover, bundle, zsCover, zsBundle, hitCover, hitBundle, small, persons });
const res = {
  generated: new Date().toISOString(), model: `${CFG.detModel} + ${CFG.visModel} + heads`, thresholds: { cover: ST.coverThr, bundle: ST.bundleThr }, durationSec: ST.durationSec,
  unseenSet: UNSEEN, holdout, disjoint, veilHoldout: { n: veilRows.length, false: veilRows.filter((r) => r.hitCover || r.hitBundle).length }, tuning, negatives: { all: allNeg, holdout: holdout.negatives, perKind }, zeroShot: zs, sweep, scenes,
  edge: { conditions, generated: gen.map(strip) },
  bagDiag: (() => { const pos = holdRows.filter((r) => r.label === 'bundle'), neg = holdRows.filter((r) => r.kind === 'normal');
    const f = (rs) => ({ n: rs.length, withBag: rs.filter((r) => r.bag).length, tall: rs.filter((r) => r.bag && r.bag.ratio >= 0.6).length, kinds: rs.filter((r) => r.bag).map((r) => `${r.bag.kind}:${r.bag.ratio}`) });
    return { bundles: f(pos), normal: f(neg) }; })(),
  errors: [...tunRows.map((r) => ({ ...r, cv: true })), ...holdRows].filter((r) => !ok(r)).map((r) => ({ ...strip(r), cv: !!r.cv })),
  trainedOn: JSON.parse(fs.readFileSync(path.join(here, 'lib', 'heads.json'), 'utf8')).cover.trainedOn,
  timing: { images: times.length, p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1),
    cpu: os.cpus()[0].model.replace(/\s+/g, ' ').trim(), threads: Math.min(8, Number(process.env.ORT_THREADS) || 2), load: `${load} / ${os.cpus().length}` },
  rows: holdRows.map(strip),
};
fs.mkdirSync(path.join(here, 'eval'), { recursive: true });
fs.writeFileSync(path.join(here, 'eval', 'results.json'), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ holdout, disjoint, veil: res.veilHoldout, bagDiag: res.bagDiag, tuning, negatives: { all: allNeg, perKind }, zeroShot: zs, scenes: scenes.map((s) => `${s.id} ${s.ok ? 'ok' : 'FAIL'} got=${s.got} at=${s.firstAt} day=${s.dayPrompts}`),
  edge: conditions.map((c) => `${c.c} ${c.found}/${c.pos} fp ${c.negatives.false}/${c.negatives.n}`), gen: gen.map((g) => `${g.file} c${g.cover} b${g.bundle}`), timing: res.timing }, null, 1));
