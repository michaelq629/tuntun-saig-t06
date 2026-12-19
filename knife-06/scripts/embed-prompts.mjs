import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ort from 'onnxruntime-node';
import { Tokenizer } from '../lib/tokenizer.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const M = path.join(here, '..', 'models');
const src = process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : '../lib/prompts.mjs';
const out = process.argv[3] || path.join(here, '..', 'lib', 'prompt-embeds.json');
const mod = await import(src);
const groups = mod.POOL || { blade: mod.POSITIVE, ...mod.NEGATIVE };
const s = await ort.InferenceSession.create(path.join(M, 'clip-text.onnx'), { intraOpNumThreads: 2, executionProviders: ['cpu'] });
const tok = new Tokenizer(path.join(M, 'vocab.txt'));
const items = Object.entries(groups).flatMap(([k, l]) => l.map((t) => ({ t, k })));
const res = [];
for (const it of items) {
  const ids = tok.encode(it.t);
  const r = await s.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), attention_mask: new ort.Tensor('int64', BigInt64Array.from(ids.map(() => 1n)), [1, ids.length]) });
  const v = Array.from(r.text_embeds.data); const n = Math.hypot(...v);
  res.push({ ...it, v: v.map((x) => Math.round((x / n) * 1e5) / 1e5) });
}
fs.writeFileSync(out, JSON.stringify(res));
console.log('wrote', res.length, 'prompt vectors →', out);
