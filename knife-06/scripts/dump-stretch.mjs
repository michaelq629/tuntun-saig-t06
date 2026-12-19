import fs from 'node:fs';
import path from 'node:path';
import { decodeJpeg } from '../lib/image.mjs';
import { embedCrops, cropContrast } from '../lib/detect.mjs';
const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const OBJ = ['knife', 'baseball bat', 'scissors', 'toothbrush', 'cell phone', 'fork', 'spoon'];
const want = (process.env.SETS || '').split(',');
const lines = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((d) => want.some((w) => (w.endsWith(':') ? d.set.startsWith(w) : d.set === w)));
for (const d of lines) {
  const file = d.set.startsWith('held:') ? path.join(here, 'eval-held', d.cond, `${d.src}__${d.file}`) : d.set.startsWith('train:') ? path.join(here, 'eval-train', d.cond, `${d.src}__${d.file}`) : path.join(here, 'samples', d.set, d.file);
  const img = decodeJpeg(fs.readFileSync(file));
  const cs = d.crops.filter((c) => ['hand', 'waist'].includes(c.src) && c.person < 2).concat(d.crops.filter((c) => c.src === 'object' && OBJ.includes(c.kind)).slice(0, 2));
  const con = cs.map((c) => cropContrast(img, c.box));
  const e = await embedCrops(img, cs.map((c) => c.box), { stretch: true });
  process.stdout.write(JSON.stringify({ set: d.set, file: d.file, src: d.src, blade: d.blade, crops: cs.map((c, i) => ({ src: c.src, person: c.person, kind: c.kind, contrast: +con[i].toFixed(3), e: c.e, s: Array.from(e[i], (v) => Math.round(v * 1e4) / 1e4) })) }) + '\n');
  process.stderr.write('.');
}
