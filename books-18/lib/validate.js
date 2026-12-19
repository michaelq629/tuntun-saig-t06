import { saleItemById, ingredientById, specOf, DEFAULT_SPEC } from './catalog.js';
import { isWeightUnit, toJin, round, formatYuan, COUNT_UNITS } from './numbers.js';

export const MAX_SALE_QTY = 1000;
export const LARGE_SALE_QTY = 300;
export const MAX_PURCHASE_FEN = 5_000_000;
export const PRICE_SANITY_RATIO = 3;
const SALE_COUNT_UNITS = new Set(['碗', '份', '个', '杯', '笼', '盒', '单', '盘', '只', null]);

const note = (level, zh, en) => ({ level, zh, en });

export function validateEntry(raw) {
  return raw.kind === 'purchase' ? validatePurchase(raw) : validateSale(raw);
}

function validateSale(raw) {
  const item = saleItemById(raw.itemId);
  const checks = [];
  if (!item) return invalid(raw, note('error', '菜单里没有这道菜，请从列表里选。', 'This dish is not on the menu - pick one from the list.'));
  let specId = raw.spec ?? null;
  if (item.specs.length > 1 && !item.specs.some((s) => s.id === specId)) {
    specId = DEFAULT_SPEC;
    checks.push(note('warn', '没说大碗还是小碗，先按小碗记，不对可以改。', 'No size was said, so it is recorded as small - change it if needed.'));
  }
  const spec = specOf(item, specId);
  const qty = Number(raw.qty);
  if (!Number.isFinite(qty) || qty <= 0) checks.push(note('error', '没听清卖了多少，请填上数量。', 'The quantity was not clear - please fill it in.'));
  else if (!Number.isInteger(qty)) checks.push(note('error', `卖出的份数应该是整数，听到的是 ${qty}。`, `Units sold must be a whole number; heard ${qty}.`));
  else if (qty > MAX_SALE_QTY) checks.push(note('error', `一天卖 ${qty}${item.unit} 超出常理，请核对。`, `${qty} in one day is not plausible - please check.`));
  else if (qty > LARGE_SALE_QTY) checks.push(note('warn', `${qty}${item.unit} 比平时多很多，请确认。`, `${qty} is far more than usual - please confirm.`));
  if (!SALE_COUNT_UNITS.has(raw.unit ?? null)) checks.push(note('error', `菜按“${item.unit}”卖，不能按“${raw.unit}”记。`, `This dish is sold by the ${item.unit}, not by ${raw.unit}.`));
  const validQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const amount = Math.round(validQty * spec.price);
  if (raw.totalFen !== null && raw.totalFen !== undefined && validQty && raw.totalFen !== amount) {
    checks.push(note('warn', `你说收了 ${formatYuan(raw.totalFen)} 元，按菜单价 ${formatYuan(spec.price)} 元 × ${validQty} 算是 ${formatYuan(amount)} 元，先按菜单价记。`, `You said ${formatYuan(raw.totalFen)} yuan; at the menu price ${formatYuan(spec.price)} x ${validQty} it is ${formatYuan(amount)} yuan, which is what gets recorded.`));
  }
  return {
    kind: 'sale', itemId: item.id, name: item.name, specId: spec.id, specName: item.specs.length > 1 ? spec.name : null,
    qty: validQty, unit: item.unit, unitPrice: spec.price, amount, heard: raw.heard ?? null, checks, ok: !checks.some((c) => c.level === 'error'),
  };
}

function validatePurchase(raw) {
  const ing = ingredientById(raw.itemId);
  const checks = [];
  if (!ing) return invalid(raw, note('error', '没认出是什么货，请从列表里选。', 'Could not tell what was bought - pick it from the list.'));
  let qty = Number(raw.qty);
  let unit = raw.unit ?? ing.units[0];
  if (!Number.isFinite(qty) || qty <= 0) { checks.push(note('error', '没听清进了多少，请填上数量。', 'The quantity was not clear - please fill it in.')); qty = 0; }
  if (isWeightUnit(unit)) {
    if (unit !== '斤') checks.push(note('ok', `${round(qty, 3)}${unit} 换算成 ${toJin(qty, unit)} 斤（1 公斤 = 2 斤，1 两 = 0.1 斤）。`, `${round(qty, 3)} ${unit} converted to ${toJin(qty, unit)} jin (1 kg = 2 jin, 1 liang = 0.1 jin).`));
    qty = toJin(qty, unit);
    unit = '斤';
  }
  if (!ing.units.includes(unit)) {
    const known = COUNT_UNITS.includes(unit);
    checks.push(note(known ? 'warn' : 'error', `${ing.name.zh}一般按${ing.units.join('/')}进，你说的是“${unit}”，请核对。`, `${ing.name.en} is usually bought by ${ing.units.join('/')}; you said ${unit} - please check.`));
  }
  let amount = raw.totalFen ?? null;
  let unitPrice = null;
  if (raw.unitPriceFen !== null && raw.unitPriceFen !== undefined) {
    unitPrice = isWeightUnit(raw.priceUnit ?? '') ? Math.round(raw.unitPriceFen / toJin(1, raw.priceUnit)) : raw.unitPriceFen;
    const priceUnit = isWeightUnit(raw.priceUnit ?? '') ? '斤' : raw.priceUnit ?? unit;
    const computed = priceUnit === unit ? Math.round(qty * unitPrice) : null;
    if (amount === null && computed !== null) amount = computed;
    else if (amount !== null && computed !== null && Math.abs(amount - computed) > 100) {
      checks.push(note('warn', `单价 × 数量 = ${formatYuan(computed)} 元，和你说的总价 ${formatYuan(amount)} 元对不上，先按总价记。`, `Unit price x quantity = ${formatYuan(computed)} yuan, which does not match the total you said (${formatYuan(amount)} yuan); the total is recorded.`));
    } else if (computed === null && amount === null) {
      checks.push(note('error', `单价是按“${raw.priceUnit}”说的，数量是按“${unit}”说的，算不出总价，请填上。`, `The price was per ${raw.priceUnit} but the quantity was in ${unit}; please fill in the total.`));
    }
  }
  if (amount === null) checks.push(note('error', '没听到花了多少钱，请填上总价。', 'No price was heard - please fill in the total.'));
  else if (amount <= 0 || amount > MAX_PURCHASE_FEN) checks.push(note('error', `${formatYuan(amount)} 元不像一次进货的价钱，请核对。`, `${formatYuan(amount)} yuan does not look like a purchase total - please check.`));
  if (amount !== null && qty > 0 && unitPrice === null) unitPrice = Math.round(amount / qty);
  if (amount !== null && qty > 0 && ing.refPrice && unit === (ing.refUnit ?? '斤')) {
    const perUnit = amount / qty;
    if (perUnit > ing.refPrice * PRICE_SANITY_RATIO || perUnit < ing.refPrice / PRICE_SANITY_RATIO) {
      checks.push(note('warn', `折合 ${formatYuan(Math.round(perUnit))} 元/${unit}，平时大约 ${formatYuan(ing.refPrice)} 元/${unit}，请核对有没有听错。`, `That is ${formatYuan(Math.round(perUnit))} yuan per ${unit}; it is usually about ${formatYuan(ing.refPrice)} - please check it was heard right.`));
    }
  }
  return {
    kind: 'purchase', itemId: ing.id, name: ing.name, specId: null, specName: null,
    qty: round(qty, 3), unit, unitPrice, amount: amount ?? 0, heard: raw.heard ?? null, checks, ok: !checks.some((c) => c.level === 'error'),
  };
}

function invalid(raw, check) {
  return {
    kind: raw.kind === 'purchase' ? 'purchase' : 'sale', itemId: null, name: { zh: raw.heard ?? '?', en: raw.heard ?? '?' }, specId: null, specName: null,
    qty: Number(raw.qty) || 0, unit: raw.unit ?? null, unitPrice: null, amount: raw.totalFen ?? 0, heard: raw.heard ?? null, checks: [check], ok: false,
  };
}

export function sameEntry(a, b) {
  return a.kind === b.kind && a.itemId === b.itemId && (a.specId ?? null) === (b.specId ?? null) && a.qty === b.qty && a.unit === b.unit && a.amount === b.amount;
}
