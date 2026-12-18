// Build the labelled test set from COCO val2017 (CC BY 4.0 annotations; images from Flickr under their own licences,
// listed per image in eval/coco/labels.json). Deterministic: images are taken in id order.
//   positives: images with at least one vehicle of the order's classes (≥32×32 px)      → 3-class accuracy + zone recall
//   negatives: street-free of vehicles — ≥2 people and no vehicle of any kind          → false prompts
// Usage: node scripts/coco-subset.mjs <instances_val2017.json> [positives=300] [negatives=300]
import fs from 'node:fs';
import path from 'node:path';

const [annFile, nPos = 300, nNeg = 300] = process.argv.slice(2);
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'eval', 'coco');
const ann = JSON.parse(fs.readFileSync(annFile, 'utf8'));
const CLS = { 1: ['person', 'person'], 2: ['nonmotor', 'bicycle'], 3: ['motor', 'car'], 4: ['nonmotor', 'motorcycle'], 6: ['motor', 'bus'], 8: ['motor', 'truck'] };
const ANY_VEHICLE = new Set([2, 3, 4, 5, 6, 7, 8, 9]); // incl. airplane, train, boat
const MIN = 32 * 32;
const byImg = new Map();
for (const a of ann.annotations) (byImg.get(a.image_id) || byImg.set(a.image_id, []).get(a.image_id)).push(a);
const licences = Object.fromEntries(ann.licenses.map((l) => [l.id, l.name]));

const pos = [], neg = [];
for (const img of [...ann.images].sort((a, b) => a.id - b.id)) {
  const as = byImg.get(img.id) || [];
  const veh = as.filter((a) => [2, 3, 4, 6, 8].includes(a.category_id) && !a.iscrowd && a.bbox[2] * a.bbox[3] >= MIN);
  const people = as.filter((a) => a.category_id === 1 && !a.iscrowd).length;
  if (veh.length && pos.length < Number(nPos)) pos.push(img);
  else if (!as.some((a) => ANY_VEHICLE.has(a.category_id)) && people >= 2 && neg.length < Number(nNeg)) neg.push(img);
}
const entry = (img, set) => ({
  file: img.file_name, set, w: img.width, h: img.height, licence: licences[img.license], url: img.flickr_url,
  // objects to find: the three classes, not crowd regions, at least 32×32 px
  objects: (byImg.get(img.id) || []).filter((a) => CLS[a.category_id] && !a.iscrowd && a.bbox[2] * a.bbox[3] >= MIN)
    .map((a) => ({ cls: CLS[a.category_id][0], kind: CLS[a.category_id][1], box: a.bbox.map(Math.round) })),
  // smaller objects and crowd regions of these classes: a detection there is neither right nor wrong (COCO practice)
  ignore: (byImg.get(img.id) || []).filter((a) => CLS[a.category_id] && (a.iscrowd || a.bbox[2] * a.bbox[3] < MIN))
    .map((a) => ({ cls: CLS[a.category_id][0], box: a.bbox.map(Math.round), crowd: !!a.iscrowd })),
});
const labels = [...pos.map((i) => entry(i, 'positive')), ...neg.map((i) => entry(i, 'negative'))];
fs.mkdirSync(path.join(OUT, 'images'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'labels.json'), JSON.stringify({ source: 'COCO val2017 (cocodataset.org), annotations CC BY 4.0', minArea: MIN, images: labels }));

let i = 0;
const worker = async () => {
  while (i < labels.length) {
    const l = labels[i++], f = path.join(OUT, 'images', l.file);
    if (fs.existsSync(f)) continue;
    const r = await fetch(`http://images.cocodataset.org/val2017/${l.file}`);
    if (r.ok) fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); else console.log('fail', l.file, r.status);
  }
};
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`positives ${pos.length}, negatives ${neg.length}, objects ${labels.reduce((s, l) => s + l.objects.length, 0)}`);
