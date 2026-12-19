import fs from 'node:fs';
import path from 'node:path';
import { decodeJpeg, squareBox } from '../lib/image.mjs';
import { detectObjects, embedCrops, handZones, bodyZones, meanLuma, CFG } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const list = [];
const AUGDIRS = (process.env.AUGDIRS || '').split(',').filter(Boolean).map((x) => x.split(':'));
const indexOf = (set) => Object.fromEntries(JSON.parse(fs.readFileSync(path.join(here, 'samples', set, 'index.json'))).items.map((i) => [i.file, i]));
for (const [dir, tag] of AUGDIRS) for (const c of fs.readdirSync(path.join(here, dir)).sort()) for (const f of fs.readdirSync(path.join(here, dir, c)).sort()) {
  const [s, file] = f.split('__'), it = indexOf(s)[file];
  list.push({ set: `${tag}:${c}`, src: s, file, kind: it.kind, blade: it.blade, cond: c, slight: !!it.slight, p: path.join(here, dir, c, f) });
}
for (const set of AUGDIRS.length ? [] : ['conceal', 'conceal2', 'blade', 'confuser', 'holdout', 'edge']) {
  for (const it of JSON.parse(fs.readFileSync(path.join(here, 'samples', set, 'index.json'))).items) list.push({ set, file: it.file, kind: it.kind, blade: it.blade, cond: it.cond || null, p: path.join(here, 'samples', set, it.file) });
}
for (const c of AUGDIRS.length ? [] : (process.env.CONDS || 'night,lowres,blur,motion').split(',')) for (const f of fs.readdirSync(path.join(here, 'eval-data', c)).sort()) {
  const [s, file] = f.split('__');
  if (s === 'blade' ? Number(file.match(/b(\d+)/)[1]) % 4 !== 0 : !file.endsWith('_1.jpg')) continue;
  list.push({ set: `aug:${c}`, file, kind: s === 'blade' ? 'blade' : file.split('_')[0], blade: s === 'blade', cond: c, p: path.join(here, 'eval-data', c, f) });
}
const done = new Set(process.env.RESUME && AUGDIRS.length && fs.existsSync(process.env.RESUME) ? fs.readFileSync(process.env.RESUME, 'utf8').split('\n').filter(Boolean).map((l) => { const j = JSON.parse(l); return `${j.set}/${j.src}__${j.file}`; }) : []);
const done0 = new Set(process.env.RESUME && fs.existsSync(process.env.RESUME) ? fs.readFileSync(process.env.RESUME, 'utf8').split('\n').filter(Boolean).map((l) => { const j = JSON.parse(l); return `${j.set}/${j.file}`; }) : []);
const r4 = (e) => Array.from(e, (v) => Math.round(v * 1e4) / 1e4);
for (const it of list) {
  if (done.has(`${it.set}/${it.src}__${it.file}`) || done0.has(`${it.set}/${it.file}`)) continue;
  const img = decodeJpeg(fs.readFileSync(it.p));
  const dets = await detectObjects(img, 0.01);
  const persons = dets.filter((d) => d.kind === 'person' && d.box[3] > img.h * CFG.minPersonH).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, 3);
  const BAG = ['backpack', 'handbag', 'suitcase'];
  const objects = dets.filter((d) => d.kind !== 'person' && !BAG.includes(d.kind) && d.score >= 0.04).slice(0, 4);
  const bags = dets.filter((d) => BAG.includes(d.kind) && d.score >= 0.1).slice(0, 3);
  const crops = [];
  const RT = !!process.env.RUNTIME_CROPS;
  persons.slice(0, RT ? 2 : 3).forEach((p, pi) => {
    handZones(p).forEach((z, k) => crops.push({ src: 'hand', person: pi, side: k ? 'R' : 'L', box: z }));
    const b = bodyZones(p);
    crops.push({ src: 'waist', person: pi, box: b.waist }); if (!RT) crops.push({ src: 'upper', person: pi, box: b.upper });
  });
  if (!RT) bags.forEach((o) => crops.push({ src: 'bag', kind: o.kind, det: o.score, box: squareBox(o.box, 0.3).map(Math.round) }));
  objects.forEach((o) => crops.push({ src: 'object', kind: o.kind, det: o.score, box: squareBox(o.box, 0.35, Math.min(img.w, img.h) * 0.08).map(Math.round) }));
  const plain = crops.length ? await embedCrops(img, crops.map((c) => c.box)) : [];
  const luma = meanLuma(img);
  const enh = crops.length && luma < 0.45 && !RT ? await embedCrops(img, crops.map((c) => c.box), { enhance: true }) : [];
  crops.forEach((c, i) => { c.e = r4(plain[i]); if (enh.length) c.g = r4(enh[i]); });
  const { p, ...meta } = it;
  process.stdout.write(JSON.stringify({ ...meta, w: img.w, h: img.h, luma: +luma.toFixed(3), dets: dets.filter((d) => d.kind === 'person' || d.score >= 0.01).slice(0, 40), crops }) + '\n');
  process.stderr.write('.');
}
process.stderr.write(`\n${list.length} pictures\n`);
