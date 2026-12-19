import fs from 'node:fs';
import path from 'node:path';
import { decodeJpeg } from '../lib/image.mjs';
import { detectPeople, embedCrops, headBox, bodyBox, meanLuma, CFG } from '../lib/detect.mjs';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const AUG = process.env.AUG;
const sets = AUG ? fs.readdirSync(AUG) : process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(path.join(here, 'samples'));
const out = path.join(here, '.scratch', process.env.FEATS || 'feats.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
const db = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
const b64 = (e) => Buffer.from(e.buffer).toString('base64');
for (const set of sets) {
  const dir = AUG ? path.join(AUG, set) : path.join(here, 'samples', set);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jpg')).sort()) {
    const key = AUG ? `aug:${set}/${f.replace('__', '/')}` : `${set}/${f}`; if (db[key]) continue;
    const img = decodeJpeg(fs.readFileSync(path.join(dir, f)));
    const det = await detectPeople(img);
    const ps = det.persons.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, CFG.maxPersons).filter((p) => p.box[3] >= img.h * CFG.minPersonH);
    const enhance = meanLuma(img) < CFG.darkLuma;
    const e = ps.length ? await embedCrops(img, ps.flatMap((p) => [headBox(p.box), bodyBox(p.box)]), { enhance }) : [];
    db[key] = { w: img.w, h: img.h, bags: det.bags, persons: ps.map((p, i) => ({ box: p.box, head: b64(e[2 * i]), body: b64(e[2 * i + 1]) })) };
    process.stdout.write('.');
  }
}
fs.writeFileSync(out, JSON.stringify(db));
console.log('\n', Object.keys(db).length, 'images');
