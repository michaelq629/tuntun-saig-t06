// The snapshot library: built-in simulated snapshots (prebuilt index shipped with the package) plus images
// the user uploads, indexed on the fly. Each image keeps one 512-d vector per region
// (whole frame + every detected person) in memory; a query is one text encoding and a dot product per region.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { decode } from './image.mjs';
import { detectPersons, embedRegions, embedTexts, regionBoxes } from './models.mjs';
import { scoreImage, splitParts } from './rank.mjs';

const minutes = (iso) => { const m = /T(\d{2}):(\d{2})/.exec(iso); return m ? +m[1] * 60 + +m[2] : 0; };
const hm = (s) => (s ? +s.slice(0, 2) * 60 + +s.slice(3, 5) : null);

/** Detect people and embed every region of one image. */
export async function indexImage(buf) {
  const img = decode(buf);
  const persons = await detectPersons(img);
  const vecs = await embedRegions(img, regionBoxes(img, persons));
  return { w: img.w, h: img.h, persons, vecs };
}

/** On-disk index: index.json (entries) + vectors.bin (Float32, regions x 512 in entry order). */
function readIndex(dir) {
  const f = path.join(dir, 'index.json');
  if (!fs.existsSync(f)) return [];
  const entries = JSON.parse(fs.readFileSync(f, 'utf8')).images;
  const buf = fs.readFileSync(path.join(dir, 'vectors.bin'));
  const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  let off = 0;
  for (const e of entries) { const n = (e.persons.length + 1) * 512; e.vectors = all.slice(off, off + n); off += n; }
  return entries;
}
export function writeIndex(dir, entries, extra = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'vectors.bin'), Buffer.concat(entries.map((e) => Buffer.from(e.vectors.buffer, e.vectors.byteOffset, e.vectors.byteLength))));
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ ...extra, images: entries.map(({ vectors, ...e }) => e) }));
}

export class Library {
  /** @param {{builtinDir:string, dataDir:string}} dirs */
  constructor({ builtinDir, dataDir }) {
    this.builtinDir = builtinDir; this.dataDir = dataDir;
    this.uploadDir = path.join(dataDir, 'images');
  }

  init() {
    const manifest = JSON.parse(fs.readFileSync(path.join(this.builtinDir, 'cameras.json'), 'utf8'));
    this.cameras = manifest.cameras.map((c) => ({ ...c, builtin: true }));
    const extraCams = path.join(this.dataDir, 'cameras.json');
    if (fs.existsSync(extraCams)) this.cameras.push(...JSON.parse(fs.readFileSync(extraCams, 'utf8')));
    this.builtin = readIndex(this.builtinDir).map((e) => ({ ...e, source: 'builtin', url: `/library/${e.file}` }));
    this.uploads = readIndex(this.dataDir).map((e) => ({ ...e, source: 'upload', url: `/uploads/${e.file}` }));
    return this;
  }

  get images() { return [...this.builtin, ...this.uploads]; }
  get(id) { return this.images.find((e) => e.id === id); }
  imagePath(e) { return e.source === 'builtin' ? path.join(this.builtinDir, e.file) : path.join(this.dataDir, e.file); }

  addCamera(name) {
    const used = new Set(this.cameras.map((c) => c.id));
    let n = 1; while (used.has(`C${String(n).padStart(2, '0')}`)) n++;
    const cam = { id: `C${String(n).padStart(2, '0')}`, name: name.slice(0, 20), location: { x: 0.15 + ((n * 0.37) % 0.7), y: 0.2 + ((n * 0.53) % 0.6) } };
    this.cameras.push(cam);
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(path.join(this.dataDir, 'cameras.json'), JSON.stringify(this.cameras.filter((c) => !c.builtin), null, 1));
    return cam;
  }

  /** Index an uploaded JPG/PNG and keep it. `time` is ISO 8601 with offset. */
  async add(buf, { camera, time, name }) {
    if (!this.cameras.some((c) => c.id === camera)) throw new Error(`未知摄像头 ${camera}`);
    const t0 = performance.now();
    const r = await indexImage(buf);
    const id = `U-${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10)}`;
    const old = this.uploads.findIndex((e) => e.id === id);
    if (old >= 0) this.uploads.splice(old, 1);
    const ext = buf[0] === 0xff ? 'jpg' : 'png';
    fs.mkdirSync(this.uploadDir, { recursive: true });
    fs.writeFileSync(path.join(this.uploadDir, `${id}.${ext}`), buf);
    const e = { id, file: `images/${id}.${ext}`, name: String(name || '').slice(0, 80), camera, time, w: r.w, h: r.h, persons: r.persons, vectors: Float32Array.from(r.vecs.flatMap((v) => [...v])), source: 'upload', url: `/uploads/images/${id}.${ext}` };
    this.uploads.push(e);
    writeIndex(this.dataDir, this.uploads);
    return { entry: e, ms: Math.round(performance.now() - t0) };
  }

  remove(id) {
    const i = this.uploads.findIndex((e) => e.id === id);
    if (i < 0) return false;
    const [e] = this.uploads.splice(i, 1);
    fs.rmSync(path.join(this.dataDir, e.file), { force: true });
    writeIndex(this.dataDir, this.uploads);
    return true;
  }

  /** Images passing the explicit filters (time of day, date, cameras, source). */
  filter({ from, to, date, cameras, source } = {}) {
    const a = hm(from), b = hm(to);
    return this.images.filter((e) => {
      const m = minutes(e.time);
      if (a != null && m < a) return false;
      if (b != null && m > b) return false;
      if (date && !e.time.startsWith(date)) return false;
      if (cameras?.length && !cameras.includes(e.camera)) return false;
      if (source && e.source !== source) return false;
      return true;
    });
  }

  /** Rank the filtered images for a description. Returns all candidates scored, best first. */
  async search(text, filters, opts) {
    const parts = splitParts(text);
    const [full, ...partVecs] = await embedTexts([text, ...parts]);
    return this.filter(filters)
      .map((e) => ({ e, ...scoreImage(e.vectors, e.persons.length + 1, full, partVecs, opts) }))
      .sort((p, q) => q.score - p.score);
  }
}
