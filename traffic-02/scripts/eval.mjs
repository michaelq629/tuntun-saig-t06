// Self-test on labelled pictures. Writes eval/results.json, which the 说明 page and the judge panel show.
//   1. 3-class accuracy on COCO val2017 (eval/coco, from scripts/coco-subset.mjs)
//   2. no-entry-zone prompts on the same pictures: recall on vehicles in the zone, false prompts on vehicle-free pictures
//   3. no-entry-zone events on AI video sequences hand-labelled in samples/q*/index.json (see public/events.js)
// Usage: nice -n 19 node scripts/eval.mjs [--redetect]
import fs from 'node:fs';
import path from 'node:path';
import { detect, CFG } from '../lib/detect.mjs';
import { classify, zoneStills, TEST_ZONE, MATCH_IOU } from '../lib/metrics.mjs';
import { runSequence, scoreSequence } from '../public/events.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const COCO = path.join(here, 'eval', 'coco');
const DETS = path.join(COCO, 'dets.json');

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

const conf = CFG.conf;
const cls = classify(labels.images, cache, conf, MIN);
const zones = zoneStills(labels.images, cache, conf);
const sweep = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5].map((c) => { const k = classify(labels.images, cache, c, MIN).all, z = zoneStills(labels.images, cache, c); return { conf: c, recall: k.recall, precision: k.precision, classAcc: k.classAcc, zoneRecall: z.recall, falseOnNegatives: z.falseOnNegatives }; });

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
