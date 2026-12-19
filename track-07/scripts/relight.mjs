// Apply the same adaptive light correction (lib/track.mjs normalizeLight) to every library image and re-feature its regions (square-crop CLIP vector, colours, colour layout) from the
// corrected image, so a corrected query is compared with corrected snapshots.
// Usage: node scripts/relight.mjs            (every image, keeps the detected boxes)
//        node scripts/relight.mjs --only ID… (just these images, re-detected: e.g. after regenerating one)
import fs from 'node:fs';
import path from 'node:path';
import { decode } from '../lib/image.mjs';
import { detect, indexRegions, normalizeLight, CDIM, LDIM } from '../lib/track.mjs';

const LIB = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), 'library');
const idx = JSON.parse(fs.readFileSync(path.join(LIB, 'index.json'), 'utf8'));
const read = (f) => { const b = fs.readFileSync(path.join(LIB, f)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice(); };
const only = process.argv.includes('--only') ? new Set(process.argv.slice(process.argv.indexOf('--only') + 1)) : null;
const V0 = read('vectors.bin'), C0 = read('colours.bin'), L0 = read('layouts.bin');
const V = [], C = [], L = []; // per image, so a re-detected image may change its number of regions
let r = 0, n = 0; const t0 = Date.now();
for (const e of idx.images) {
  const k0 = e.regions.length;
  V.push(V0.slice(r * 512, (r + k0) * 512)); C.push(C0.slice(r * CDIM, (r + k0) * CDIM)); L.push(L0.slice(r * LDIM, (r + k0) * LDIM)); r += k0;
  if (only && !only.has(e.id)) continue;
  const { img, reason } = normalizeLight(decode(fs.readFileSync(path.join(LIB, e.file))));
  e.light = reason;
  if (only) { e.regions = await detect(img); if (!e.regions.length) { V[V.length - 1] = new Float32Array(0); C[C.length - 1] = new Float32Array(0); L[L.length - 1] = new Float32Array(0); } }
  if (e.regions.length) {
    const f = await indexRegions(img, e.regions);
    V[V.length - 1] = f.vectors; C[C.length - 1] = f.colours; L[L.length - 1] = f.layouts; n++;
    if (n % 20 === 0) console.log(`${n} corrected ${Math.round((Date.now() - t0) / 1000)}s`);
  }
}
const cat = (a) => Buffer.concat(a.map((x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength)));
fs.writeFileSync(path.join(LIB, 'vectors.bin'), cat(V)); fs.writeFileSync(path.join(LIB, 'colours.bin'), cat(C)); fs.writeFileSync(path.join(LIB, 'layouts.bin'), cat(L));
fs.writeFileSync(path.join(LIB, 'index.json'), JSON.stringify({ ...idx, light: 'normalizeLight', images: idx.images }));
console.log(`re-featured ${n} images in ${Math.round((Date.now() - t0) / 1000)} s`);
