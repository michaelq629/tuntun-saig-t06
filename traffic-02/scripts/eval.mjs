// Self-test on labelled pictures. Writes eval/results.json, which the 说明 page and the judge panel show.
//   1. 3-class accuracy on COCO val2017 (eval/coco, from scripts/coco-subset.mjs)
//   2. no-entry-zone prompts on the same pictures: recall on vehicles in the zone, false prompts on vehicle-free pictures
//   3. no-entry-zone events on AI video sequences hand-labelled in samples/q*/index.json (see public/events.js)
// Usage: nice -n 19 node scripts/eval.mjs [--redetect]
import fs from 'node:fs';
import path from 'node:path';
import { detect, CFG } from '../lib/detect.mjs';
import { zoneHits, footPoint, inPoly, iou } from '../public/rules.js';
import { runSequence, scoreSequence } from '../public/events.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const COCO = path.join(here, 'eval', 'coco');
const DETS = path.join(COCO, 'dets.json');
const MATCH_IOU = 0.5;
// Fixed test zone for the still pictures: the lower middle of the frame, where a camera on a walking street sees the road.
export const TEST_ZONE = { type: 'noentry', points: [[0.2, 0.4], [0.8, 0.4], [1, 1], [0, 1]] };

const labels = JSON.parse(fs.readFileSync(path.join(COCO, 'labels.json'), 'utf8'));
// EVAL_MAX=n uses the first n positives and n negatives (quick runs on a busy machine).
const MAX = Number(process.env.EVAL_MAX) || Infinity;
labels.images = [...labels.images.filter((i) => i.set === 'positive').slice(0, MAX), ...labels.images.filter((i) => i.set === 'negative').slice(0, MAX)];
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7); // coco | seq: fill one detection cache only
const MIN = labels.minArea;

// Detect once at a low threshold and keep the raw boxes, so thresholds can be studied without re-running the model.
let cache = !process.argv.includes('--redetect') && fs.existsSync(DETS) ? JSON.parse(fs.readFileSync(DETS, 'utf8')) : {};
let n = 0;
for (const im of ONLY === 'seq' ? [] : labels.images) {
  if (!cache[im.file]) {
    const r = await detect(fs.readFileSync(path.join(COCO, 'images', im.file)), { conf: 0.1 });
    cache[im.file] = { dets: r.dets, ms: r.ms };
    if (++n % 10 === 0) { fs.writeFileSync(DETS, JSON.stringify(cache)); console.log(`detected ${n}`); }
  }
}
fs.writeFileSync(DETS, JSON.stringify(cache));
if (ONLY === 'seq') labels.images = labels.images.filter((im) => cache[im.file]);

// ---- 1. three-class accuracy ----
// A labelled object is found when a detection of any of the three classes overlaps it with IoU ≥ 0.5 (each detection
// used once, best overlap first). Found with the right class = correct. Detections on unlabelled small objects or crowd
// regions are ignored, as in the COCO benchmark; any other detection is a false detection.
function classify(conf) {
  const per = Object.fromEntries(['motor', 'nonmotor', 'person'].map((c) => [c, { gt: 0, correct: 0, wrongClass: 0, wrongClassDet: 0, missed: 0, false: 0 }]));
  for (const im of labels.images) {
    const dets = cache[im.file].dets.filter((d) => d.score >= conf);
    const used = new Set();
    for (const g of im.objects) {
      per[g.cls].gt++;
      let best = -1, bi = 0;
      dets.forEach((d, i) => { if (!used.has(i)) { const v = iou(d.box, g.box); if (v > bi) { bi = v; best = i; } } });
      if (bi >= MATCH_IOU) { used.add(best); if (dets[best].cls === g.cls) per[g.cls].correct++; else { per[g.cls].wrongClass++; per[dets[best].cls].wrongClassDet++; } } else per[g.cls].missed++;
    }
    dets.forEach((d, i) => {
      if (used.has(i)) return;
      const ignorable = d.box[2] * d.box[3] < MIN || im.ignore.some((g) => iou(d.box, g.box) >= MATCH_IOU || (g.crowd && inside(d.box, g.box)));
      if (!ignorable) per[d.cls].false++;
    });
  }
  const sum = (k) => Object.values(per).reduce((s, c) => s + c[k], 0);
  const all = { gt: sum('gt'), correct: sum('correct'), wrongClass: sum('wrongClass'), wrongClassDet: sum('wrongClassDet'), missed: sum('missed'), false: sum('false') };
  for (const c of [...Object.values(per), all]) {
    c.recall = c.correct / c.gt;                                   // of labelled objects, found with the right class
    c.precision = c.correct / (c.correct + c.false + c.wrongClassDet); // of what we report, right
    c.classAcc = c.correct / (c.correct + c.wrongClass);           // of objects found, given the right class
    c.f1 = (2 * c.precision * c.recall) / (c.precision + c.recall);
  }
  return { per, all };
}
const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3];

// ---- 2. zone prompts on stills ----
function zoneStills(conf) {
  let gtIn = 0, found = 0, falsePos = 0, falseNeg = 0, negImages = 0, posImages = 0;
  for (const im of labels.images) {
    const res = { w: im.w, h: im.h, dets: cache[im.file].dets.filter((d) => d.score >= conf) };
    const hits = zoneHits(res, [TEST_ZONE]).map((h) => h.det);
    const gts = im.objects.filter((g) => g.cls !== 'person' && inPoly(footPoint(g, im.w, im.h), TEST_ZONE.points));
    gtIn += gts.length;
    const used = new Set();
    for (const g of gts) { const i = hits.findIndex((d, j) => !used.has(j) && iou(d.box, g.box) >= 0.3); if (i >= 0) { used.add(i); found++; } }
    // a prompt is false when it matches no labelled vehicle at all (inside or outside the zone, any size)
    const allVeh = [...im.objects, ...im.ignore].filter((g) => g.cls !== 'person');
    const fp = hits.filter((d, j) => !used.has(j) && !allVeh.some((g) => iou(d.box, g.box) >= 0.3)).length;
    if (im.set === 'negative') { negImages++; falseNeg += fp; } else { posImages++; falsePos += fp; }
  }
  return { gtIn, found, recall: found / gtIn, negImages, falseOnNegatives: falseNeg, posImages, falseOnPositives: falsePos };
}

const conf = CFG.conf;
const cls = classify(conf);
const zones = zoneStills(conf);
const sweep = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5].map((c) => { const k = classify(c).all, z = zoneStills(c); return { conf: c, recall: k.recall, precision: k.precision, classAcc: k.classAcc, zoneRecall: z.recall, falseOnNegatives: z.falseOnNegatives }; });

// ---- 3. sequences ----
const seqDir = path.join(here, 'samples');
const SEQ_DETS = path.join(here, 'eval', 'seq-dets.json');
const seqCache = fs.existsSync(SEQ_DETS) ? JSON.parse(fs.readFileSync(SEQ_DETS, 'utf8')) : {};
const sequences = [];
for (const d of fs.readdirSync(seqDir).filter((x) => fs.existsSync(path.join(seqDir, x, 'index.json')) && /^q\d+/.test(x)).sort()) {
  const meta = JSON.parse(fs.readFileSync(path.join(seqDir, d, 'index.json'), 'utf8'));
  if (!meta.label) continue;
  const frames = [];
  for (const f of meta.items) {
    const key = `${d}/${f.file}`;
    if (!seqCache[key]) { if (ONLY === 'coco') break; seqCache[key] = await detect(fs.readFileSync(path.join(seqDir, d, f.file))); fs.writeFileSync(SEQ_DETS, JSON.stringify(seqCache)); }
    frames.push(seqCache[key]);
  }
  if (frames.length < meta.items.length) continue;
  sequences.push({ name: d, ...scoreSequence(runSequence(frames, meta.zones), meta.label, meta.items.length * meta.interval) });
}
const seqTot = sequences.reduce((s, q) => ({ events: s.events + q.events, found: s.found + q.found, falseAlarms: s.falseAlarms + q.falseAlarms, duplicates: s.duplicates + q.duplicates, seconds: s.seconds + q.seconds }), { events: 0, found: 0, falseAlarms: 0, duplicates: 0, seconds: 0 });

const previous = fs.existsSync(path.join(here, 'eval', 'results.json')) ? JSON.parse(fs.readFileSync(path.join(here, 'eval', 'results.json'), 'utf8')) : {};
const out = {
  date: new Date().toISOString(), model: 'YOLOX-m 640 (Apache-2.0)', conf, matchIoU: MATCH_IOU, minArea: MIN,
  dataset: { name: 'COCO val2017', licence: 'annotations CC BY 4.0; images Flickr, licence per image', positives: zones.posImages, negatives: zones.negImages },
  // Headline "三类识别准确率": of the objects the system finds, the share given the right class. Recall and precision
  // are reported next to it everywhere, so the number is never shown alone.
  headline: { accuracy: cls.all.classAcc, zh: '三类识别准确率＝检出的目标中类别判对的比例（交并比 ≥0.5 算检出）', en: '3-class accuracy = share of found objects given the right class (found = IoU ≥0.5)' },
  classes: cls, zoneStills: { zone: TEST_ZONE.points, ...zones, framesPerHour: 1800, falsePerHour: (zones.falseOnNegatives / zones.negImages) * 1800 },
  sequences: { list: sequences, ...seqTot, recall: seqTot.events ? seqTot.found / seqTot.events : null, falsePerHour: seqTot.seconds ? (seqTot.falseAlarms / seqTot.seconds) * 3600 : null },
  timing: previous.timing ?? null, // from scripts/bench.mjs
  sweep,
};
fs.writeFileSync(path.join(here, 'eval', 'results.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ classes: cls.all, per: cls.per, zones: out.zoneStills, seq: out.sequences, timing: out.timing, sweep }, null, 1));
