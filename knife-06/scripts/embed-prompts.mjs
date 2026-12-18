// 构建时运行一次：用 Chinese-CLIP 文本塔把 lib/prompts.mjs 的描述编码成向量，存到 lib/prompt-embeds.json。
// 运行时只加载图像塔（省掉约 400 MB 文本塔内存）。Usage: nice -n 19 node scripts/embed-prompts.mjs
import fs from 'node:fs';
import path from 'node:path';
import ort from 'onnxruntime-node';
import { Tokenizer } from '../lib/tokenizer.mjs';
import { POSITIVE, NEGATIVE } from '../lib/prompts.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const M = path.join(here, '..', 'models');
const s = await ort.InferenceSession.create(path.join(M, 'clip-text.onnx'), { intraOpNumThreads: 4, executionProviders: ['cpu'] });
const tok = new Tokenizer(path.join(M, 'vocab.txt'));
const items = [...POSITIVE.map((t) => ({ t, k: 'blade' })), ...Object.entries(NEGATIVE).flatMap(([k, l]) => l.map((t) => ({ t, k })))];
const out = [];
for (const it of items) {
  const ids = tok.encode(it.t);
  const r = await s.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), attention_mask: new ort.Tensor('int64', BigInt64Array.from(ids.map(() => 1n)), [1, ids.length]) });
  const v = Array.from(r.text_embeds.data); const n = Math.hypot(...v);
  out.push({ ...it, v: v.map((x) => Math.round((x / n) * 1e5) / 1e5) });
}
fs.writeFileSync(path.join(here, '..', 'lib', 'prompt-embeds.json'), JSON.stringify(out));
console.log('wrote', out.length, 'prompt vectors');
