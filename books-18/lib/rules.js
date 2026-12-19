import { findSaleItems, findIngredients, findSpec } from './catalog.js';
import { NUMBER_PATTERN, toHalfWidth, findQuantities, findMoney, findBareMoney, parseNumber, isWeightUnit, WEIGHT_UNITS, COUNT_UNITS } from './numbers.js';

const SALE_MARKERS = /卖|售|出了|走了|收了|营业额|流水/;
const PURCHASE_MARKERS = /进了|进货|进|买了|买|采购|拿了|订了|换了|补了|补货|到货|花了|付了/;
const CLAUSE_SPLIT = /[，,。！!？?；;、\n]+|\s{1,}|还有|另外|然后|再就是|以及/;
const ALL_UNITS = [...WEIGHT_UNITS, ...COUNT_UNITS].sort((a, b) => b.length - a.length).join('|');
const MONEY_WORD = '(?:块钱|块|元钱|元)';
const PRICE_AFTER_RE = new RegExp(`(${NUMBER_PATTERN})\\s*${MONEY_WORD}?(?:\\s*([零〇一二两三四五六七八九\\d])(?!\\s*(?:${ALL_UNITS})))?\\s*(?:钱)?\\s*[一每](${ALL_UNITS})`, 'g');
const PRICE_BEFORE_RE = new RegExp(`(?:[一每]|单价每?)(${ALL_UNITS})\\s*(${NUMBER_PATTERN})\\s*(?:${MONEY_WORD}(?:\\s*([零〇一二两三四五六七八九\\d])(?![\\d零〇一二两三四五六七八九十百千万]))?)?`, 'g');
const TOTAL_LEAD = /(一共|总共|共计|合计|总计|花了|共|收了|付了|总价)\s*$/;

const MISHEARD = [
  [/(^|[，,。；;\s])(净|近|尽|劲|金)(了|货)/g, '$1进$3'],
  [/[减剪检捡见]水面/g, '碱水面'],
  [/鱼[子仔]/g, '鱼籽'],
  [/[偶呕][夹家]|藕家/g, '藕夹'],
  [/[鲁滷]蛋/g, '卤蛋'],
  [/烧卖/g, '烧麦'],
  [/[淡单]酒/g, '蛋酒'],
  [/联合|连藕|莲偶|连偶|联藕/g, '莲藕'],
  [/([:：，,]\s*)(\d+)\.(\d)1(斤|公斤|个|箱|袋|瓶|桶|罐)/g, '$1$2块$3一$4'],
];

function fixBowlHeardAsWan(text) {
  return text.replace(/(\d{1,3}|[一二两三四五六七八九十百]+)万/g, (match, number, offset) => {
    const after = text.slice(offset + match.length);
    const clauseBefore = text.slice(0, offset).split(/[，,。；;]/).pop();
    const itemFollows = findSaleItems(after).some((hit) => hit.index === 0);
    const saleClauseEnds = /^\s*([，,。；;！!]|$)/.test(after) && SALE_MARKERS.test(clauseBefore) && findSaleItems(clauseBefore).length > 0;
    return itemFollows || saleClauseEnds ? `${number}碗` : match;
  });
}

export function normalizeText(text) {
  let clean = toHalfWidth(text)
    .replace(/([一-鿿])\s+(?=[一-鿿\d])/g, '$1')
    .replace(/(\d)\s+(?=[一-鿿])/g, '$1')
    .replace(/[“”"'『』「」（）()【】]/g, '')
    .trim();
  for (const [pattern, replacement] of MISHEARD) clean = clean.replace(pattern, replacement);
  return fixBowlHeardAsWan(clean);
}

function clauseKind(clause) {
  const sale = clause.search(SALE_MARKERS);
  const purchase = clause.search(PURCHASE_MARKERS);
  if (sale < 0 && purchase < 0) return null;
  if (sale < 0) return 'purchase';
  if (purchase < 0) return 'sale';
  return sale < purchase ? 'sale' : 'purchase';
}

function yuanFromParts(yuanText, jiaoText) {
  const yuan = parseNumber(yuanText);
  if (yuan === null) return null;
  const jiao = jiaoText ? parseNumber(jiaoText) : 0;
  return Math.round(yuan * 100) + (jiao ?? 0) * 10;
}

function findUnitPrices(text) {
  const prices = [];
  for (const m of text.matchAll(PRICE_AFTER_RE)) {
    const hasMoneyWord = new RegExp(MONEY_WORD).test(m[0]);
    if (!hasMoneyWord) continue;
    const fen = yuanFromParts(m[1], m[2]);
    if (fen !== null) prices.push({ fen, unit: m[3], index: m.index, end: m.index + m[0].length });
  }
  for (const m of text.matchAll(PRICE_BEFORE_RE)) {
    const fen = yuanFromParts(m[2], m[3]);
    if (fen !== null) prices.push({ fen, unit: m[1], index: m.index, end: m.index + m[0].length });
  }
  return prices;
}

function overlaps(a, ranges) {
  return ranges.some((r) => a.index < r.end && a.index + a.text.length > r.index);
}

function readRegion(region) {
  const unitPrices = findUnitPrices(region);
  const priceRanges = unitPrices.map((p) => ({ index: p.index, end: p.end }));
  const quantities = findQuantities(region).filter((q) => !overlaps(q, priceRanges));
  const money = [...findMoney(region), ...findBareMoney(region).map((b) => ({ ...b, bare: true }))]
    .filter((m) => !overlaps(m, priceRanges))
    .sort((a, b) => a.index - b.index);
  const totals = dedupeMoney(money);
  const total = totals.find((m) => TOTAL_LEAD.test(region.slice(0, m.index + (m.bare ? 2 : 0)))) ?? totals[totals.length - 1] ?? null;
  let quantity = quantities[0] ?? null;
  if (!quantity) {
    const bare = region.replace(/[^\d.零〇一二两三四五六七八九十百千万点]+/g, ' ').trim().split(' ')[0];
    const value = bare && !money.length ? parseNumber(bare) : null;
    if (value) quantity = { qty: value, unit: null };
  }
  return {
    qty: quantity?.qty ?? null,
    unit: quantity?.unit ?? null,
    spec: findSpec(region),
    totalFen: total?.fen ?? null,
    unitPriceFen: unitPrices[0]?.fen ?? null,
    priceUnit: unitPrices[0]?.unit ?? null,
  };
}

function dedupeMoney(list) {
  const kept = [];
  for (const m of list) if (!kept.some((k) => m.index < k.index + k.text.length && m.index + m.text.length > k.index)) kept.push(m);
  return kept;
}

function weighedGoods(clause) {
  const byWeight = findQuantities(clause).some((q) => isWeightUnit(q.unit));
  return byWeight ? findIngredients(clause).map((hit) => ({ ...hit, kind: 'purchase' })) : [];
}

function itemsFor(kind, clause) {
  const sales = findSaleItems(clause).map((hit) => ({ ...hit, kind: 'sale' }));
  if (kind === 'sale') return sales.length ? sales : weighedGoods(clause);
  if (kind === 'purchase') return findIngredients(clause).map((hit) => ({ ...hit, kind: 'purchase' }));
  return sales.length ? sales : findIngredients(clause).map((hit) => ({ ...hit, kind: 'purchase' }));
}

function regionsFor(clause, hits) {
  const firstQty = findQuantities(clause)[0];
  const quantityFirst = firstQty && firstQty.index < hits[0].index && hits.length > 1;
  return hits.map((hit, i) => {
    if (quantityFirst) {
      const start = i === 0 ? 0 : hits[i - 1].index + hits[i - 1].alias.length;
      return clause.slice(start, hit.index + hit.alias.length) + (i === hits.length - 1 ? clause.slice(hit.index + hit.alias.length) : '');
    }
    const start = i === 0 ? 0 : hit.index;
    const end = i + 1 < hits.length ? hits[i + 1].index : clause.length;
    return clause.slice(start, end).replace(hit.alias, ' ');
  });
}

export function parseByRules(text) {
  const clauses = normalizeText(text).split(CLAUSE_SPLIT).map((c) => c.trim()).filter(Boolean);
  const entries = [];
  let kind = null;
  for (const clause of clauses) {
    kind = clauseKind(clause) ?? kind;
    const hits = itemsFor(kind, clause);
    if (!hits.length) {
      attachContinuation(entries, readRegion(clause));
      continue;
    }
    regionsFor(clause, hits).forEach((region, i) => {
      const hit = hits[i];
      entries.push({ kind: hit.kind, itemId: hit.item.id, heard: hit.alias, ...readRegion(region) });
    });
    kind = kind ?? hits[0].kind;
  }
  return entries.filter((e) => e.qty !== null || e.totalFen !== null);
}

function attachContinuation(entries, found) {
  const last = entries[entries.length - 1];
  if (!last) return;
  const isNewSize = found.qty !== null && found.spec && last.kind === 'sale' && last.qty !== null && found.spec !== last.spec;
  if (isNewSize) {
    entries.push({ ...last, qty: found.qty, unit: found.unit ?? last.unit, spec: found.spec, totalFen: found.totalFen, unitPriceFen: null, priceUnit: null });
    return;
  }
  if (last.qty === null && found.qty !== null) { last.qty = found.qty; last.unit = found.unit; }
  if (!last.spec && found.spec) last.spec = found.spec;
  if (last.totalFen === null && found.totalFen !== null) last.totalFen = found.totalFen;
  if (last.unitPriceFen === null && found.unitPriceFen !== null) { last.unitPriceFen = found.unitPriceFen; last.priceUnit = found.priceUnit; }
}
