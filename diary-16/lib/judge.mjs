import { PERSONAS, PERSONA_IDS } from './personas.mjs';
import { askJson, keyOf, FAST } from './llm.mjs';

export const JUDGE_MODEL = FAST;

function order(text) {
  const h = parseInt(keyOf('order', text).slice(0, 8), 16);
  const ids = PERSONA_IDS.slice();
  for (let i = ids.length - 1; i > 0; i--) { const j = (h >>> (i * 3)) % (i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids;
}

async function judgeOne(text, opts = {}) {
  const ids = order(text);
  const letters = ['A', 'B', 'C'];
  const sys = '你是一个说话风格鉴定员。下面有三只性格不同的小猪智能体“豚豚”。给你一句话，判断最可能是哪一只说的。只输出 JSON：{"guess":"A/B/C 之一","why":"不超过 15 个字"}';
  const user = `${ids.map((id, i) => `${letters[i]}：${PERSONAS[id].zh}——${PERSONAS[id].tagline.zh}`).join('\n')}\n\n这句话：「${text}」`;
  const r = await askJson({ system: sys, user, model: opts.model || JUDGE_MODEL, temperature: 0, cacheKey: keyOf('judge', opts.model || JUDGE_MODEL, user), noCache: opts.noCache, timeoutMs: 20000, maxTokens: 100 });
  const i = letters.indexOf(String(r.data.guess || '').trim().toUpperCase().slice(0, 1));
  return { guess: i >= 0 ? ids[i] : null, why: String(r.data.why || ''), order: ids };
}

export async function blindJudge(texts, opts = {}) {
  return Promise.all(texts.map((t) => judgeOne(t, opts).catch(() => ({ guess: null, why: 'error' }))));
}
