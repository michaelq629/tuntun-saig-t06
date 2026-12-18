// Edge-case test: the same labelled COCO pictures under synthetic conditions (scripts/edge-augment.py), hard subsets of
// the clean set (small and overlapping objects), and AI-generated confusers (samples/edge/c*.jpg). Adds "edge" to
// eval/results.json. Usage: nice -n 19 node scripts/edge-eval.mjs
import fs from 'node:fs';
import path from 'node:path';
import { detect, CFG } from '../lib/detect.mjs';
import { classify, zoneStills } from '../lib/metrics.mjs';
import { iou, isVehicle } from '../public/rules.js';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const EDGE = path.join(here, 'eval', 'edge');
const DETS = path.join(EDGE, 'dets.json');
const labels = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'coco', 'labels.json'), 'utf8'));
const MIN = labels.minArea, conf = CFG.conf;
const base = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'coco', 'dets.json'), 'utf8'));
const { conditions, files } = JSON.parse(fs.readFileSync(path.join(EDGE, 'index.json'), 'utf8'));
const images = files.map((f) => labels.images.find((i) => i.file === f));
const cache = fs.existsSync(DETS) ? JSON.parse(fs.readFileSync(DETS, 'utf8')) : {};
const run = async (key, file) => {
  if (!cache[key]) { cache[key] = { dets: (await detect(fs.readFileSync(file), { conf: 0.1 })).dets }; fs.writeFileSync(DETS, JSON.stringify(cache)); }
  return cache[key];
};

const row = (name, imgs, dets) => {
  const c = classify(imgs, dets, conf, MIN).all, z = zoneStills(imgs, dets, conf);
  return { name, pictures: imgs.length, objects: c.gt, classAcc: c.classAcc, recall: c.recall, precision: c.precision, zoneRecall: z.recall, zoneVehicles: z.gtIn, falseOnNegatives: z.falseOnNegatives, negatives: z.negImages };
};
const conditionsOut = [row('clean', images, base)];
for (const cond of conditions) {
  const dets = {};
  for (const im of images) dets[im.file] = await run(`${cond}/${im.file}`, path.join(EDGE, cond, im.file));
  conditionsOut.push(row(cond, images, dets));
  console.log(cond, 'done');
}

// Hard subsets of the clean labelled set: only recall is meaningful when objects are filtered.
const evaluated = labels.images.filter((i) => base[i.file]);
const subset = (keep) => {
  const imgs = evaluated.map((im) => ({ ...im, objects: im.objects.filter((g) => keep(g, im)), ignore: [...im.ignore, ...im.objects.filter((g) => !keep(g, im))] }));
  const c = classify(imgs, base, conf, MIN);
  return { objects: c.all.gt, recall: c.all.recall, classAcc: c.all.classAcc, nonmotorRecall: c.per.nonmotor.recall };
};
const area = (g) => g.box[2] * g.box[3];
const subsets = {
  small: subset((g) => area(g) < 64 * 64),                                           // 32–64 px: distant objects
  overlapping: subset((g, im) => im.objects.some((o) => o !== g && iou(o.box, g.box) > 0.1)), // occluded / crowded
  large: subset((g) => area(g) >= 64 * 64),
};

// Confusers: pictures with things that are not vehicles (or vehicles nobody rides); expected per picture by hand.
const CONFUSERS = {
  c01_parked_bikes: { expectVehicles: 'bikes', zh: '无人骑的停放自行车', en: 'parked bicycles, no rider' },
  c02_car_poster: { expectVehicles: 0, zh: '汽车广告海报、橱窗玩具车', en: 'car poster, toy car in a window' },
  c03_boxes: { expectVehicles: 0, zh: '快递纸箱、手推车', en: 'delivery boxes, hand trolley' },
  c04_umbrellas: { expectVehicles: 0, zh: '雨天打伞的人群', en: 'crowd with umbrellas' },
  c05_wheelchair: { expectVehicles: 0, zh: '轮椅、婴儿车', en: 'wheelchair, baby stroller' },
};
const confusers = [];
for (const [k, v] of Object.entries(CONFUSERS)) {
  const f = path.join(here, 'samples', 'edge', `${k}.jpg`);
  if (!fs.existsSync(f)) continue;
  const d = (await run(`confuser/${k}`, f)).dets.filter((x) => x.score >= conf);
  confusers.push({ name: k, ...v, motor: d.filter((x) => x.cls === 'motor').length, nonmotor: d.filter((x) => x.cls === 'nonmotor').length, vehicles: d.filter(isVehicle).length });
}

const f = path.join(here, 'eval', 'results.json');
const r = JSON.parse(fs.readFileSync(f, 'utf8'));
fs.writeFileSync(f, JSON.stringify({ ...r, edge: { pictures: images.length, conditions: conditionsOut, subsets, confusers } }, null, 1));
console.table(conditionsOut.map((c) => ({ c: c.name, acc: c.classAcc.toFixed(3), rec: c.recall.toFixed(3), prec: c.precision.toFixed(3), zone: c.zoneRecall.toFixed(3), fneg: c.falseOnNegatives })));
console.log(JSON.stringify({ subsets, confusers }));
