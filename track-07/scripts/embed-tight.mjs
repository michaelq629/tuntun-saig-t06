// Re-embed every indexed region as a TIGHT crop: the box itself (5 % margin), letterboxed onto neutral grey,
// so the vector describes the person/object and not the street or the neighbours next to them.
// Writes library/tight-<shard>.json; scripts/merge-tight.mjs folds them into vectors.bin. Usage: node scripts/embed-tight.mjs [shard/shards]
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
const s = { vision: await ort.InferenceSession.create(path.join(MODELS, 'clip-vision.onnx'), { graphOptimizationLevel: 'all', intraOpNumThreads: Number(process.env.ORT_THREADS) || 8, interOpNumThreads: 1 }) };
const out = []; const t0 = Date.now();
for (const [n, e] of idx.images.entries()) {
  if (n % shards !== shard) continue;
  const regs = e.regions.map((r, i) => [r, i]).filter(([r]) => big(e, r));
  const img = decode(fs.readFileSync(path.join(LIB, e.file)));
  for (let b = 0; b < regs.length; b += 8) {
    const batch = regs.slice(b, b + 8).map(([r]) => r);
    const x = new Float32Array(batch.length * 3 * 224 * 224);
    batch.forEach((r, k) => x.set(tightTensor(img, r.box), k * 3 * 224 * 224));
    const res = await s.vision.run({ pixel_values: new ort.Tensor('float32', x, [batch.length, 3, 224, 224]) });
    for (let k = 0; k < batch.length; k++) { const v = Float32Array.from(res.image_embeds.data.subarray(k * 512, (k + 1) * 512)); let q = 0; for (const a of v) q += a * a; q = Math.sqrt(q); out.push([e.id, regs[b + k][1], Array.from(v.map((a) => a / q))]); }
  }
  if (n % 10 === 0) console.log(`${n + 1}/${idx.images.length} ${Math.round((Date.now() - t0) / 1000)}s`);
}
fs.writeFileSync(path.join(LIB, `tight-${shard}.json`), JSON.stringify(out));
console.log(`done ${out.length} regions in ${Math.round((Date.now() - t0) / 1000)} s`);
