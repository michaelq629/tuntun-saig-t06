import { askJson, keyOf, FAST } from './llm.mjs';
import { parseRequest, cnNum } from './parse.mjs';
import { PLACES } from './campus.mjs';

const PLACE_LIST = Object.values(PLACES).map((p) => p.zh).join('、');
const SYSTEM = `你是校园跑腿小助手的“听写员”。用户会用很口语的一句中文或英文说要别人帮忙带东西。
你只做一件事：把它改写成一句标准中文，格式严格是：
从<取货地点>带<东西>到<送达地点>，<HH:MM>前，跑腿费<数字>积分
规则：
- 地点只能从这些里选：${PLACE_LIST}。用户没说的部分就整段省略（比如没说取货地点，就不要写“从…”）。
- 时间：用户说了具体时间或“半小时内/1小时内”才写；“半小时内”这类保持原样写成“半小时内”。没说就省略。
- 跑腿费：只有用户明确说了数字才写，数字必须和用户说的一样；没说就省略整段。不要自己估价。
- 东西：用 2–10 个字概括，如“热干面”“一杯奶茶”“一个快递”。
- 如果这句话根本不是找人带东西/跑腿（比如闲聊、问天气、让人代考），is_request=false。
只输出 JSON：{"is_request": true/false, "canonical": "标准句"}`;

function numbersIn(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/\d+(?:\.\d+)?/g)) out.add(Number(m[0]));
  for (const m of String(text).matchAll(/[零〇一二两三四五六七八九十百千万]+/g)) { const v = cnNum(m[0]); if (Number.isFinite(v)) out.add(v); }
  if (/半/.test(text)) out.add(30);
  return out;
}

export async function understand(text, ctx, { noCache = false } = {}) {
  const base = ctx.parsed || parseRequest(text, ctx);
  const { data } = await askJson({ system: SYSTEM, user: String(text).slice(0, 300), model: FAST, temperature: 0, cacheKey: keyOf('understand-v1', text), timeoutMs: 6000, noCache, maxTokens: 200 });
  if (!data || data.is_request === false || typeof data.canonical !== 'string') return { ...base, llm: { used: true, isRequest: data?.is_request !== false, canonical: null } };
  const canon = data.canonical.slice(0, 120);
  const p = parseRequest(canon, ctx);
  const nums = numbersIn(text);
  if (p.src.fee === 'said' && !nums.has(p.askedFee)) { p.task.fee = base.task.fee; p.src.fee = base.src.fee; p.askedFee = base.askedFee; p.overCap = base.overCap; }
  const saidTime = /\d{1,2}\s*[:：点时]|\d+\s*(分钟|小时|min|hour|h\b)|半小时|半个小时|[一二两三四五六七八九十]+\s*[点时]|马上|尽快|赶紧|asap|o'clock|\d\s*(am|pm)\b|\bby\b|before|within|之前|以前|前送|之内|以内/i.test(text);
  if (p.src.deadline === 'said' && !saidTime) { p.task.deadlineMin = base.task.deadlineMin; p.src.deadline = base.src.deadline; p.deadlineHow = base.deadlineHow; }
  if (p.src.deadline === 'said') {
    const hm = /(\d{1,2}):(\d{2})/.exec(canon);
    if (hm && !nums.has(Number(hm[1])) && !nums.has(Number(hm[1]) - 12) && !/半小时|小时|分钟/.test(canon)) { p.task.deadlineMin = base.task.deadlineMin; p.src.deadline = base.src.deadline; }
  }
  for (const k of ['what', 'pickup', 'dropoff']) if (base.src[k] === 'said') { p.task[k] = base.task[k]; p.src[k] = 'said'; }
  if (base.src.fee === 'said') { p.task.fee = base.task.fee; p.src.fee = 'said'; p.askedFee = base.askedFee; p.overCap = base.overCap; }
  if (base.src.deadline === 'said') { p.task.deadlineMin = base.task.deadlineMin; p.src.deadline = 'said'; }
  for (const k of Object.keys(p.src)) if (p.src[k] === 'said' && base.src[k] !== 'said') p.src[k] = 'understood';
  p.raw = base.raw; p.notes = [...base.notes.filter((n) => !/没说从哪买/.test(n.zh) || p.src.pickup === 'default'), ...p.notes.filter((n) => !base.notes.some((b) => b.zh === n.zh))];
  p.llm = { used: true, isRequest: true, canonical: canon };
  return p;
}
