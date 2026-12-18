// Re-embed every indexed region as a TIGHT crop: the box itself (5 % margin), letterboxed onto neutral grey,
// so the vector describes the person/object and not the street or the neighbours next to them.
// Writes library/tight-<shard>.jsonl; scripts/merge-tight.mjs folds them into vectors.bin. Usage: node scripts/embed-tight.mjs [shard/shards]
import fs from 'node:fs';
import path from 'node:path';
import ort from 'onnxruntime-node';
import { decode, resample } from '../lib/image.mjs';
import { MODELS } from '../lib/models.mjs';
import { tightTensor } from '../lib/track.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LIB = path.join(ROOT, 'library');
const idx = JSON.parse(fs.readFileSync(path.join(LIB, 'index.json'), 'utf8'));
const [shard, shards] = (process.argv[2] || '0/1').split('/').map(Number);
export const big = (e, r) => r.box[3] >= 0.15 * e.h; // background figures (<15 % of frame height) are not matched
// vision encoder only (the text encoder and detector are not needed here: less memory, no swapping)
const s = { vision: await ort.InferenceSession.create(path.join(MODELS, 'clip-vision.onnx'), { graphOptimizationLevel: 'all', intraOpNumThreads: Math.min(4, Number(process.env.ORT_THREADS) || 4), interOpNumThreads: 1 }) };
// resumable: one JSON line per image in library/tight-<shard>.jsonl, images already there are skipped
const OUT = path.join(LIB, `tight-${shard}.jsonl`);
// done = every image already in ANY tight-*.jsonl (earlier runs may have used other shard counts);
// target / decoy images (T*, D*) are skipped: scripts/reindex.mjs re-detects and embeds them itself
const done = new Set();
for (const f of fs.readdirSync(LIB).filter((x) => /^tight-\d+\.jsonl$/.test(x))) for (const l of fs.readFileSync(path.join(LIB, f), 'utf8').split('\n')) { try { done.add(JSON.parse(l).id); } catch { /* partial last line */ } }
for (const e of idx.images) if (/^[TD]\d/.test(e.id)) done.add(e.id);
let out = []; const t0 = Date.now();
for (const [n, e] of idx.images.entries()) {
  if (n % shards !== shard || done.has(e.id)) continue;
  const regs = e.regions.map((r, i) => [r, i]).filter(([r]) => big(e, r));
  const img = decode(fs.readFileSync(path.join(LIB, e.file)));
  for (let b = 0; b < regs.length; b += 8) {
    const batch = regs.slice(b, b + 8).map(([r]) => r);
    const x = new Float32Array(batch.length * 3 * 224 * 224);
    batch.forEach((r, k) => x.set(tightTensor(img, r.box), k * 3 * 224 * 224));
    const res = await s.vision.run({ pixel_values: new ort.Tensor('float32', x, [batch.length, 3, 224, 224]) });
    for (let k = 0; k < batch.length; k++) { const v = Float32Array.from(res.image_embeds.data.subarray(k * 512, (k + 1) * 512)); let q = 0; for (const a of v) q += a * a; q = Math.sqrt(q); out.push([regs[b + k][1], Array.from(v.map((a) => +(a / q).toFixed(6)))]); }
  }
  fs.appendFileSync(OUT, JSON.stringify({ id: e.id, v: out }) + '\n'); out = [];
  if (true) console.log(`${n + 1}/${idx.images.length} ${Math.round((Date.now() - t0) / 1000)}s`);
}
console.log(`done shard ${shard} in ${Math.round((Date.now() - t0) / 1000)} s`);
