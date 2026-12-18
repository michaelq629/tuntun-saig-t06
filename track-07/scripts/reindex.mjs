// Refresh the index after targets were regenerated, and fold in the tight-crop vectors.
//  1. images named on the command line (or every T*/D* image with --targets) are re-detected and fully re-featured
//  2. every region gets its tight-crop vector: from library/tight-*.jsonl when present, else embedded here
//  3. writes index.json, vectors.bin (tight), vectors-square.bin (old square crops, for comparison), colours.bin, layouts.bin
// Usage: node scripts/reindex.mjs [--targets] [ids...]
import fs from 'node:fs';
import path from 'node:path';
import { decode } from '../lib/image.mjs';
import { detect, indexRegions, embedTight, whiteBalance, colours, layout, CDIM, LDIM } from '../lib/track.mjs';

const LIB = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), 'library');
const idx = JSON.parse(fs.readFileSync(path.join(LIB, 'index.json'), 'utf8'));
const read = (f, d) => { const b = fs.readFileSync(path.join(LIB, f)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const sq = read(fs.existsSync(path.join(LIB, 'vectors-square.bin')) ? 'vectors-square.bin' : 'vectors.bin'), C = read('colours.bin'), L = read('layouts.bin');
let r = 0;
for (const e of idx.images) { const n = e.regions.length; e.sq = sq.slice(r * 512, (r + n) * 512); e.col = C.slice(r * CDIM, (r + n) * CDIM); e.lay = L.slice(r * LDIM, (r + n) * LDIM); r += n; }
const tight = new Map();
for (const f of fs.readdirSync(LIB).filter((x) => /^tight-\d+\.jsonl$/.test(x))) for (const line of fs.readFileSync(path.join(LIB, f), 'utf8').split('\n').filter(Boolean)) { const { id, v } = JSON.parse(line); tight.set(id, new Map(v)); }
const redo = new Set(process.argv.slice(2).filter((a) => !a.startsWith('--')));
if (process.argv.includes('--targets')) for (const e of idx.images) if (/^[TD]\d/.test(e.id)) redo.add(e.id);
const t0 = Date.now(); let embedded = 0;
for (const e of idx.images) {
  const have = redo.has(e.id) ? null : tight.get(e.id);
  if (have && e.regions.every((_, i) => have.has(i))) { e.vec = Float32Array.from(e.regions.flatMap((_, i) => have.get(i))); continue; }
  const img = decode(fs.readFileSync(path.join(LIB, e.file)));
  if (redo.has(e.id)) {
    e.regions = await detect(img);
    const f = await indexRegions(img, e.regions); e.sq = f.vectors; e.col = f.colours; e.lay = f.layouts;
  }
  const need = e.regions.map((_, i) => i).filter((i) => !have?.has(i));
  const vs = await embedTight(img, need.map((i) => e.regions[i].box)); embedded += vs.length;
  const m = new Map(have || []); need.forEach((i, k) => m.set(i, vs[k]));
  e.vec = Float32Array.from(e.regions.flatMap((_, i) => [...m.get(i)]));
}
const cat = (k) => Buffer.concat(idx.images.map((e) => Buffer.from(e[k].buffer, e[k].byteOffset, e[k].byteLength)));
fs.writeFileSync(path.join(LIB, 'vectors.bin'), cat('vec')); fs.writeFileSync(path.join(LIB, 'vectors-square.bin'), cat('sq'));
fs.writeFileSync(path.join(LIB, 'colours.bin'), cat('col')); fs.writeFileSync(path.join(LIB, 'layouts.bin'), cat('lay'));
fs.writeFileSync(path.join(LIB, 'index.json'), JSON.stringify({ ...idx, reindexedAt: new Date().toISOString(), vectors: 'tight', images: idx.images.map(({ sq: a, col, lay, vec, ...e }) => e) }));
console.log(`reindexed ${redo.size} images, embedded ${embedded} tight crops here, ${Math.round((Date.now() - t0) / 1000)} s`);
