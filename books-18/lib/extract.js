import { createHash } from 'node:crypto';
import { SALE_ITEMS, INGREDIENTS, resolveName, findSpec } from './catalog.js';
import { parseQuantityPhrase, parseMoneyPhrase, findQuantities } from './numbers.js';
import { parseByRules, normalizeText } from './rules.js';
import { validateEntry, sameEntry } from './validate.js';
import { chatJson, hasLlm } from './llm.js';

export const MAX_TEXT_CHARS = 300;

const SYSTEM_PROMPT = `你是小面馆“陶仙居鱼籽炸酱面”的记账助手。店主用口语说今天卖了什么、进了什么货。语音识别可能有同音错字（如“鱼子”=鱼籽，“偶夹”=藕夹，“烧卖”=烧麦）。
把这句话拆成一条条账目，只输出 JSON：{"entries":[{"kind":"sale|purchase","item":"...","size":"小碗|大碗|null","qty_phrase":"...","total_phrase":"...|null","unit_price_phrase":"...|null"}]}
规则：
- kind：卖出的菜是 sale，进的货/买的原料/耗材是 purchase。
- item：必须是下面清单里的标准名字，原样照抄。sale 用菜单，purchase 用原料清单。
- size：只有店主说了大碗/小碗才填，否则 null。
- qty_phrase：原话里表示数量的那几个字，带单位，照抄原文，不要换算，例如“三斤半”“二十三碗”“1.5公斤”“两箱”。
- total_phrase：原话里这一条的总金额那几个字，照抄，例如“一共九十块”“花了一百四”“收了480”；没说就 null。
- unit_price_phrase：原话里的单价那几个字，照抄，例如“十六块一斤”“一箱一百二”；没说就 null。
- 只说“炸酱面”“招牌面”就是鱼籽炸酱面；只有听到“素”字才是素炸酱面，听到“牛肉”才是牛肉鱼籽炸酱面。
- 一句话里先说大碗再说小碗，要拆成两条。没提到的东西不要编。
菜单（sale）：${SALE_ITEMS.map((i) => i.name.zh).join('、')}
原料清单（purchase）：${INGREDIENTS.map((i) => i.name.zh).join('、')}`;

function parseUnitPrice(phrase) {
  const text = String(phrase).replace(/^每/, '一');
  const [quantity] = findQuantities(text);
  const moneyText = quantity ? text.slice(0, quantity.index) + text.slice(quantity.index + quantity.text.length) : text;
  return { fen: parseMoneyPhrase(moneyText), unit: quantity && quantity.qty === 1 ? quantity.unit : null };
}

function fromLlmEntry(entry) {
  const kind = entry.kind === 'purchase' ? 'purchase' : 'sale';
  const item = resolveName(kind, entry.item);
  const quantity = parseQuantityPhrase(entry.qty_phrase);
  const unitPrice = entry.unit_price_phrase ? parseUnitPrice(entry.unit_price_phrase) : { fen: null, unit: null };
  return {
    kind,
    itemId: item?.id ?? null,
    heard: entry.item ?? null,
    qty: quantity?.qty ?? null,
    unit: quantity?.unit ?? null,
    spec: findSpec(String(entry.size ?? '')) ?? findSpec(String(entry.qty_phrase ?? '')),
    totalFen: entry.total_phrase ? parseMoneyPhrase(String(entry.total_phrase)) : null,
    unitPriceFen: unitPrice.fen,
    priceUnit: unitPrice.unit,
  };
}

export const cacheKey = (text) => createHash('sha256').update(normalizeText(text)).digest('hex').slice(0, 24);

export async function askLlm(text, cache) {
  const key = cacheKey(text);
  const cached = cache?.get(key);
  if (cached) return { raw: cached, cached: true };
  const answer = await chatJson(SYSTEM_PROMPT, normalizeText(text));
  const raw = Array.isArray(answer.entries) ? answer.entries : [];
  cache?.set(key, raw);
  return { raw, cached: false };
}

export async function extractEntries(text, { cache, useLlm = hasLlm() } = {}) {
  const started = Date.now();
  const ruleEntries = parseByRules(text).map(validateEntry);
  let llmEntries = null;
  let method = 'rules';
  let llmError = null;
  let cached = false;
  if (useLlm) {
    try {
      const answer = await askLlm(text, cache);
      cached = answer.cached;
      llmEntries = answer.raw.map(fromLlmEntry).map(validateEntry);
      method = 'llm';
    } catch (error) {
      llmError = error.message;
    }
  }
  const chosen = chooseEntries(llmEntries, ruleEntries);
  for (const entry of chosen) {
    entry.agree = llmEntries ? ruleEntries.some((r) => sameEntry(r, entry)) && llmEntries.some((l) => sameEntry(l, entry)) : null;
  }
  return { entries: chosen, method: llmEntries ? method : 'rules', cached, llmError, ms: Date.now() - started, ruleCount: ruleEntries.length };
}

const problems = (entries) => ({
  errors: entries.reduce((n, e) => n + e.checks.filter((c) => c.level === 'error').length, 0),
  warnings: entries.reduce((n, e) => n + e.checks.filter((c) => c.level === 'warn').length, 0),
});
const worse = (a, b) => a.errors > b.errors || (a.errors === b.errors && a.warnings > b.warnings);

function chooseEntries(llmEntries, ruleEntries) {
  if (!llmEntries || !llmEntries.length) return ruleEntries;
  if (!ruleEntries.length) return llmEntries;
  if (llmEntries.length === ruleEntries.length) {
    return llmEntries.map((entry, i) => (worse(problems([entry]), problems([ruleEntries[i]])) ? ruleEntries[i] : entry));
  }
  return worse(problems(llmEntries), problems(ruleEntries)) ? ruleEntries : llmEntries;
}
