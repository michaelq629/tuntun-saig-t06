import fs from 'node:fs';
import { decodeJpeg, iou } from '../lib/image.mjs';
import { detectPeople, embedCrops, headBox, bodyBox, faceBox, torsoBox, mirrorImage, mirrorBox, meanLuma, CFG } from '../lib/detect.mjs';

const [jobsFile, outFile] = process.argv.slice(2);
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
const [shardIndex, shardCount] = (process.env.SHARD || '0/1').split('/').map(Number);
const reuse = process.env.REUSE ? JSON.parse(fs.readFileSync(process.env.REUSE, 'utf8')) : {};
const mirroredPersons = Number(process.env.MIRRORED_PERSONS || 0);
const deadline = Number(process.env.DEADLINE_MS || Infinity);
const CHECKPOINT_EVERY = 25;
const db = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
const b64 = (e) => Buffer.from(e.buffer).toString('base64');
const save = () => fs.writeFileSync(outFile, JSON.stringify(db));
const CROPS = { head: headBox, body: bodyBox, face: faceBox, torso: torsoBox };

function reusedEmbeddings(key, box) {
  const old = reuse[key]?.persons.find((p) => iou(p.box, box) > 0.98);
  return old ? { head: old.head, body: old.body } : {};
}

async function dumpOne(job) {
  const img = decodeJpeg(fs.readFileSync(job.file));
  const detected = await detectPeople(img);
  const minHeight = img.h * (job.minPersonH ?? CFG.minPersonH);
  const persons = detected.persons.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])
    .slice(0, job.maxPersons ?? CFG.maxPersons).filter((p) => p.box[3] >= minHeight);
  const enhance = meanLuma(img) < CFG.darkLuma;
  const out = [];
  for (const [rank, p] of persons.entries()) {
    const known = reusedEmbeddings(job.key, p.box);
    const missing = Object.keys(CROPS).filter((name) => !known[name]);
    const embeddings = await embedCrops(img, missing.map((name) => CROPS[name](p.box)), { enhance });
    const entry = { box: p.box, ...known, reusedHeadBody: Boolean(known.head) };
    missing.forEach((name, i) => { entry[name] = b64(embeddings[i]); });
    if (rank < mirroredPersons) {
      const mirrored = mirrorImage(img), box = mirrorBox(p.box, img.w);
      const [headMirrored, bodyMirrored] = await embedCrops(mirrored, [headBox(box), bodyBox(box)], { enhance });
      Object.assign(entry, { headMirrored: b64(headMirrored), bodyMirrored: b64(bodyMirrored) });
    }
    out.push(entry);
  }
  db[job.key] = { w: img.w, h: img.h, bags: detected.bags, persons: out };
}

let done = 0;
for (const [i, job] of jobs.entries()) {
  if (i % shardCount !== shardIndex || db[job.key]) continue;
  if (Date.now() > deadline) { console.log('deadline reached'); break; }
  try { await dumpOne(job); } catch (err) { console.log('skip', job.key, err.message); continue; }
  if (++done % CHECKPOINT_EVERY === 0) { save(); console.log(done, 'images'); }
}
save();
console.log('finished', done, 'new images,', Object.keys(db).length, 'total');
