import fs from 'node:fs';
import path from 'node:path';
import ort from 'onnxruntime-node';
import { Tokenizer } from '../lib/tokenizer.mjs';
import { HEAD, BODY } from '../lib/prompts.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const M = path.join(here, '..', 'models');
const s = await ort.InferenceSession.create(path.join(M, 'clip-text.onnx'), { intraOpNumThreads: 2, executionProviders: ['cpu'] });
const tok = new Tokenizer(path.join(M, 'vocab.txt'));
async function embed(groups) {
  const out = [];
  for (const [k, list] of Object.entries(groups)) for (const t of list) {
    const ids = tok.encode(t);
    const r = await s.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), attention_mask: new ort.Tensor('int64', BigInt64Array.from(ids.map(() => 1n)), [1, ids.length]) });
    const v = Array.from(r.text_embeds.data); const n = Math.hypot(...v);
    out.push({ k, t, v: v.map((x) => Math.round((x / n) * 1e5) / 1e5) });
  }
  return out;
}
const res = { head: await embed(HEAD), body: await embed(BODY) };
fs.writeFileSync(path.join(here, '..', 'lib', 'prompt-embeds.json'), JSON.stringify(res));
console.log('wrote', res.head.length, 'head +', res.body.length, 'body prompt vectors');
