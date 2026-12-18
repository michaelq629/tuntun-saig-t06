// The snapshot library: built-in simulated snapshots (prebuilt index shipped with the package) plus images
// the user uploads, indexed on the fly. Each image keeps one 512-d vector per region
// (whole frame + every detected person) in memory; a query is one text encoding and a dot product per region.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { decode } from './image.mjs';
import { detectPersons, embedRegions, embedTexts, regionBoxes } from './models.mjs';
import { dot, scoreImage, splitParts } from './rank.mjs';
import { COLORS, ZH, accepts, colorMatch, colorTerms, dominant, personColors } from './colors.mjs';

const COLOR_BONUS = 0.05; // per unit of colour share, added to the CLIP score of a person who passes the colour check
// Main grid: within this similarity of the best match, no padding. Narrow without a colour check (measured main-grid
// precision 32% at 0.06 -> 61% at 0.02, top-5 unchanged); wider when every shown person passed the colour check.
const MAIN_GAP = 0.02, MAIN_GAP_COLOR = 0.06;
const MAIN_MAX = 24;

// CLIP's own colour judgement of a person crop: the 11 colour sentences per body part, encoded once.
let colorPrompts = null;
const loadColorPrompts = async () => (colorPrompts ??= {
  upper: await embedTexts(COLORS.map((c) => `穿${ZH[c]}色衣服的人`)),
  lower: await embedTexts(COLORS.map((c) => `穿${ZH[c]}色裤子的人`)),
});
/** Rank (0 = best) of `color` among the 11 colour sentences for region `r` of an image. */
function clipColorRank(vectors, r, prompts, color) {
  const off = r * 512, k = COLORS.indexOf(color);
  const mine = dot(prompts[k], vectors, off);
  return prompts.reduce((n, p, j) => n + (j !== k && dot(p, vectors, off) > mine ? 1 : 0), 0);
}

const minutes = (iso) => { const m = /T(\d{2}):(\d{2})/.exec(iso); return m ? +m[1] * 60 + +m[2] : 0; };
const hm = (s) => (s ? +s.slice(0, 2) * 60 + +s.slice(3, 5) : null);

/** Detect people and embed every region of one image. */
// 为什么逐人建索引：一张抓拍里常有好几个人，整图向量会把他们“平均”掉；民警描述的是其中某一个人。
// 所以每个人单独裁剪、单独编码，查询时按“最像的那个人”给整张图打分。颜色也在入库时按人测好，查询时不用再解码图片。
export async function indexImage(buf) {
  const img = decode(buf);
  const persons = await detectPersons(img);
  personColors(img, persons).forEach((c, i) => { persons[i].colors = c; });
  const vecs = await embedRegions(img, regionBoxes(img, persons));
  return { w: img.w, h: img.h, persons, vecs };
}

/** On-disk index: index.json (entries) + vectors.bin (Float32, regions x 512 in entry order). */
export function readIndex(dir) {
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
  /**
   * Rank the filtered images for a description. Every candidate is returned, best first, each with `main`:
   * true for the results shown in the main grid (colour check passed, close to the best match), false for
   * "possibly related". `colors` reports the measured colour of the matched person per named garment.
   */
  // 为什么分“主结果”和“可能相关”：凑满 24 张会把不符合的人混进来，民警会误判。只有颜色核对通过、
  // 且与最佳结果足够接近的才进主结果（不凑数）；其余放进“可能相关”并写明原因，仍可人工查看。
  async search(text, filters, opts) {
    const parts = splitParts(text);
    const terms = colorTerms(text);
    const [full, ...partVecs] = await embedTexts([text, ...parts]);
    const prompts = terms.length ? await loadColorPrompts() : null;
    const check = (e) => (terms.length ? (i) => {
      const c = e.persons[i].colors;
      if (!c) return { ok: true, bonus: 0 }; // indexed before the colour check existed
      const ok = terms.every((t) => accepts(c[t.part], t.color, clipColorRank(e.vectors, i + 1, prompts[t.part], t.color)));
      return { ok, bonus: COLOR_BONUS * Math.min(...terms.map((t) => colorMatch(c[t.part], t.color))) };
    } : null);
    const ranked = this.filter(filters)
      .map((e) => ({ e, ...scoreImage(e.vectors, e.persons.length + 1, full, partVecs, opts, check(e)) }))
      .sort((p, q) => (q.colorOk - p.colorOk) || q.score - p.score);
    const top = ranked.find((r) => r.colorOk)?.score ?? -Infinity;
    let shown = 0;
    for (const r of ranked) {
      r.main = r.colorOk && r.score >= top - (opts?.mainGap ?? (terms.length ? MAIN_GAP_COLOR : MAIN_GAP)) && shown < MAIN_MAX;
      if (r.main) shown++;
      const c = r.region ? r.e.persons[r.region - 1].colors : null;
      r.colors = terms.map((t) => ({ ...t, share: c ? Math.round(colorMatch(c[t.part], t.color) * 100) / 100 : null, seen: c ? dominant(c[t.part]) : null }));
    }
    return ranked;
  }
}
