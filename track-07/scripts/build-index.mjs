// Build the #07 region index for every snapshot in library/images (offline, local models only).
// Reuses the #09 person embeddings when its index is given (same YOLOX + Chinese-CLIP, same crops), so only
// new images and object regions are embedded here. Usage: node scripts/build-index.mjs [<#09 library dir>]
import fs from 'node:fs';
import path from 'node:path';
import { decode } from '../lib/image.mjs';
import { detect, indexRegions, whiteBalance, colours } from '../lib/track.mjs';
import { embedRegions } from '../lib/models.mjs';
import { squareBox } from '../lib/image.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LIB = path.join(ROOT, 'library');
const base = JSON.parse(fs.readFileSync(path.join(LIB, 'base-manifest.json'), 'utf8'));
const targets = JSON.parse(fs.readFileSync(path.join(LIB, 'targets.json'), 'utf8'));
const list = [...base.images.map(({ id, camera, time, file }) => ({ id, camera, time, file })), ...targets.images.map(({ id, camera, time, file }) => ({ id, camera, time, file }))];

// #09 index: per image the whole frame + every person, 512-d each, in entry order
const B09 = process.argv[2];
const prev = new Map();
if (B09) {
  const { images } = JSON.parse(fs.readFileSync(path.join(B09, 'index.json'), 'utf8'));
  const buf = fs.readFileSync(path.join(B09, 'vectors.bin'));
  const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  let off = 0;
  for (const e of images) { const n = e.persons.length + 1; prev.set(e.id, { persons: e.persons, vecs: all.slice(off + 512, off + n * 512) }); off += n * 512; }
}
const t0 = Date.now();
const out = [];
for (const [n, im] of list.entries()) {
  const img = decode(fs.readFileSync(path.join(LIB, im.file)));
  const p = prev.get(im.id);
  if (p) {
    // people: reuse #09 boxes and embeddings; objects: detect and embed here
    const objs = (await detect(img)).filter((r) => r.kind !== 'person');
    const regions = [...p.persons.map((x) => ({ kind: 'person', ...x })), ...objs];
    const ov = await embedRegions(img, objs.map((r) => squareBox(r.box)));
    const gain = whiteBalance(img);
    const vectors = Float32Array.from([...p.vecs, ...ov.flatMap((v) => [...v])]);
    out.push({ ...im, w: img.w, h: img.h, regions, vectors, colours: Float32Array.from(regions.flatMap((r) => [...colours(img, r.box, gain)])) });
  } else {
    const regions = await detect(img);
    const { vectors, colours: cols } = await indexRegions(img, regions);
    out.push({ ...im, w: img.w, h: img.h, regions, vectors, colours: cols });
  }
  const regions = out.at(-1).regions;
  if (n % 20 === 0) console.log(`${n + 1}/${list.length} ${im.id} ${regions.length} regions ${Math.round((Date.now() - t0) / 1000)}s`);
}
fs.writeFileSync(path.join(LIB, 'vectors.bin'), Buffer.concat(out.map((e) => Buffer.from(e.vectors.buffer))));
fs.writeFileSync(path.join(LIB, 'colours.bin'), Buffer.concat(out.map((e) => Buffer.from(e.colours.buffer))));
fs.writeFileSync(path.join(LIB, 'index.json'), JSON.stringify({ builtAt: new Date().toISOString(), ms: Date.now() - t0, images: out.map(({ vectors, colours, ...e }) => e) }));
console.log(`done ${out.length} images, ${out.reduce((s, e) => s + e.regions.length, 0)} regions in ${Math.round((Date.now() - t0) / 1000)} s`);
