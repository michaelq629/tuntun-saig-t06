// Colour-layout signature of every indexed region (pure JS, no model): library/layouts.bin, regions x LDIM.
// Usage: node scripts/build-layout.mjs
import fs from 'node:fs';
import path from 'node:path';
import { decode } from '../lib/image.mjs';
import { layout, whiteBalance } from '../lib/track.mjs';

const LIB = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), 'library');
const { images } = JSON.parse(fs.readFileSync(path.join(LIB, 'index.json'), 'utf8'));
const parts = [];
for (const e of images) {
  const img = decode(fs.readFileSync(path.join(LIB, e.file))), g = whiteBalance(img);
  for (const r of e.regions) parts.push(Buffer.from(layout(img, r.box, g).buffer));
}
fs.writeFileSync(path.join(LIB, 'layouts.bin'), Buffer.concat(parts));
console.log(`layouts for ${parts.length} regions`);
