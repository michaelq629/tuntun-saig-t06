// Scoring shared by the self-test (scripts/eval.mjs) and the edge-case test (scripts/edge-eval.mjs).
// cache: file → { dets } (raw detections at a low threshold); images: entries of eval/coco/labels.json.
import { zoneHits, footPoint, inPoly, iou } from '../public/rules.js';

export const MATCH_IOU = 0.5;
// Fixed test zone for still pictures: the lower middle of the frame, where a street camera sees the roadway.
export const TEST_ZONE = { type: 'noentry', points: [[0.2, 0.4], [0.8, 0.4], [1, 1], [0, 1]] };

// 3-class accuracy. 为什么这样算：按 COCO 惯例，交并比 ≥0.5 才算"找到"；太小(<32×32)或人群区域里的检测不算对也不算错。
// A labelled object is found when a detection of any of the three classes overlaps it with IoU ≥ 0.5 (each detection
// used once, best overlap first). Found with the right class = correct. Detections on unlabelled small objects or crowd
// regions are ignored, as in the COCO benchmark; any other detection is a false detection.
export function classify(images, cache, conf, MIN) {
  const per = Object.fromEntries(['motor', 'nonmotor', 'person'].map((c) => [c, { gt: 0, correct: 0, wrongClass: 0, wrongClassDet: 0, missed: 0, false: 0 }]));
  for (const im of images) {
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

// No-entry prompts on stills: recall on labelled vehicles inside TEST_ZONE, false prompts on vehicle-free pictures.
export function zoneStills(images, cache, conf) {
  let gtIn = 0, found = 0, falsePos = 0, falseNeg = 0, negImages = 0, posImages = 0;
  for (const im of images) {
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

