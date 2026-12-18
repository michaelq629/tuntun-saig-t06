// Build-time: index the built-in snapshot library (person detection + Chinese-CLIP embeddings) so the
// package starts instantly. Writes library/cameras.json, library/index.json and library/vectors.bin.
// Usage: ORT_THREADS=8 node scripts/build-index.mjs
//        node scripts/build-index.mjs --colors-only   (re-measure clothing colours only; keeps the embeddings)
import fs from 'node:fs';
import path from 'node:path';
import { indexImage, readIndex, writeIndex } from '../lib/library.mjs';
import { decode } from '../lib/image.mjs';
import { personColors } from '../lib/colors.mjs';

const LIB = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'library');
const manifest = JSON.parse(fs.readFileSync(path.join(LIB, 'manifest.json'), 'utf8'));

// Simulated cameras: Chinese names and positions on the #10 board map (0-1 of its width / height).
const cameras = [
  { id: 'C01', name: '地铁站出口', location: { x: 0.28, y: 0.35 } },
  { id: 'C02', name: '步行街', location: { x: 0.55, y: 0.48 } },
  { id: 'C03', name: '十字路口', location: { x: 0.72, y: 0.3 } },
  { id: 'C04', name: '公交站', location: { x: 0.4, y: 0.7 } },
];
fs.writeFileSync(path.join(LIB, 'cameras.json'), JSON.stringify({ source: manifest.source, cameras }, null, 1));

if (process.argv.includes('--colors-only')) {
  const old = JSON.parse(fs.readFileSync(path.join(LIB, 'index.json'), 'utf8'));
  const entries = readIndex(LIB);
  for (const e of entries) personColors(decode(fs.readFileSync(path.join(LIB, e.file))), e.persons).forEach((c, i) => { e.persons[i].colors = c; });
  writeIndex(LIB, entries, { builtAt: old.builtAt, ms: old.ms, colorsAt: new Date().toISOString() });
  console.log(`colours measured for ${entries.reduce((s, e) => s + e.persons.length, 0)} people`);
  process.exit(0);
}

const entries = [];
const t0 = Date.now();
for (const im of manifest.images) {
  const f = path.join(LIB, im.file);
  if (!fs.existsSync(f)) { console.log('missing', im.id); continue; }
  const r = await indexImage(fs.readFileSync(f));
  entries.push({ id: im.id, file: im.file, camera: im.camera, time: im.time, w: r.w, h: r.h, persons: r.persons, vectors: Float32Array.from(r.vecs.flatMap((v) => [...v])) });
  if (entries.length % 20 === 0) console.log(`${entries.length}/${manifest.images.length} ${((Date.now() - t0) / entries.length).toFixed(0)} ms/image`);
}
writeIndex(LIB, entries, { builtAt: new Date().toISOString(), ms: Date.now() - t0 });
console.log(`indexed ${entries.length} images, ${entries.reduce((s, e) => s + e.persons.length, 0)} people in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
