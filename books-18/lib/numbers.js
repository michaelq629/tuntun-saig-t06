const DIGITS = { 零: 0, 〇: 0, 一: 1, 幺: 1, 二: 2, 两: 2, 俩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const SMALL_UNITS = { 十: 10, 百: 100, 千: 1000 };
const FULL_WIDTH_DIGITS = /[０-９．]/g;

export const NUMBER_PATTERN = '(?:\\d+(?:\\.\\d+)?|[零〇一幺二两俩三四五六七八九十百千万点]+)';

export function toHalfWidth(text) {
  return String(text ?? '').replace(FULL_WIDTH_DIGITS, (c) => (c === '．' ? '.' : String(c.charCodeAt(0) - 0xff10)));
}

function parseChineseInteger(text) {
  let total = 0;
  let section = 0;
  let digit = null;
  let lastUnit = 0;
  let sawZero = false;
  let digitFollowsUnit = false;
  for (const ch of text) {
    if (ch in DIGITS) {
      if (digit !== null && !sawZero) return null;
      if (DIGITS[ch] === 0) { sawZero = true; digit = null; continue; }
      digit = DIGITS[ch];
      digitFollowsUnit = lastUnit > 0 && !sawZero;
    } else if (ch in SMALL_UNITS) {
      const unit = SMALL_UNITS[ch];
      section += (digit ?? (unit === 10 ? 1 : null) ?? NaN) * unit;
      if (Number.isNaN(section)) return null;
      digit = null; lastUnit = unit; sawZero = false; digitFollowsUnit = false;
    } else if (ch === '万') {
      total += (section + (digit ?? 0)) * 10000;
      section = 0; digit = null; lastUnit = 10000; sawZero = false; digitFollowsUnit = false;
    } else {
      return null;
    }
  }
  if (digit !== null) section += digitFollowsUnit ? digit * (lastUnit / 10) : digit;
  return total + section;
}

export function parseNumber(raw) {
  const text = toHalfWidth(raw).trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  const [whole, fraction] = text.split('点');
  if (fraction !== undefined) {
    const intPart = whole ? parseChineseInteger(whole) : 0;
    if (intPart === null || !fraction || ![...fraction].every((c) => c in DIGITS)) return null;
    return Number(`${intPart}.${[...fraction].map((c) => DIGITS[c]).join('')}`);
  }
  return parseChineseInteger(text);
}

const WEIGHT_TO_JIN = { 斤: 1, 公斤: 2, 千克: 2, kg: 2, 克: 1 / 500, g: 1 / 500, 两: 0.1 };
const UNIT_ALIASES = { 块: null, 元: null, 千克: '公斤', kg: '公斤', g: '克', 笼: '笼', 屉: '笼' };
export const COUNT_UNITS = ['碗', '份', '个', '杯', '笼', '盒', '单', '箱', '袋', '瓶', '桶', '罐', '包', '板', '条', '把', '件', '只', '盘', '根', '提'];
export const WEIGHT_UNITS = Object.keys(WEIGHT_TO_JIN);
const UNIT_PATTERN = [...WEIGHT_UNITS, ...COUNT_UNITS].sort((a, b) => b.length - a.length).join('|');

export function isWeightUnit(unit) {
  return unit in WEIGHT_TO_JIN;
}

export function canonicalUnit(unit) {
  return UNIT_ALIASES[unit] ?? unit;
}

export function toJin(qty, unit) {
  return round(qty * WEIGHT_TO_JIN[unit], 3);
}

export function round(value, places = 2) {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

const QUANTITY_RE = new RegExp(`(${NUMBER_PATTERN}|半)\\s*(${UNIT_PATTERN})(半|(${NUMBER_PATTERN})\\s*两)?`, 'g');

export function findQuantities(text) {
  const clean = toHalfWidth(text);
  const found = [];
  for (const m of clean.matchAll(QUANTITY_RE)) {
    const [whole, numText, unitRaw, tail, tailNum] = m;
    let qty = numText === '半' ? 0.5 : parseNumber(numText);
    if (qty === null) continue;
    let unit = canonicalUnit(unitRaw);
    if (unit === '两' && /^[两俩]$/.test(numText)) continue;
    if (tail === '半') qty += 0.5;
    if (tailNum !== undefined && unit === '斤') {
      const liang = parseNumber(tailNum);
      if (liang !== null) qty += liang / 10;
    } else if (tailNum !== undefined) {
      continue;
    }
    found.push({ qty: round(qty, 3), unit, text: whole, index: m.index });
  }
  return found;
}

export function parseQuantityPhrase(phrase) {
  const [first] = findQuantities(phrase ?? '');
  if (first) return { qty: first.qty, unit: first.unit };
  const bare = parseNumber(String(phrase ?? '').replace(/[^\d.零〇一幺二两俩三四五六七八九十百千万点]/g, ''));
  return bare === null ? null : { qty: bare, unit: null };
}

const MONEY_RE = new RegExp(`(${NUMBER_PATTERN})\\s*(?:块钱|块|元钱|元)(?:\\s*(${NUMBER_PATTERN})(?!\\s*(?:${UNIT_PATTERN}))\\s*(?:(?:毛|角)\\s*([零〇一二两三四五六七八九\\d])?\\s*分?)?)?|(${NUMBER_PATTERN})\\s*(?:毛|角)(?:钱)?`, 'g');

export function findMoney(text) {
  const clean = toHalfWidth(text);
  const found = [];
  for (const m of clean.matchAll(MONEY_RE)) {
    const [whole, yuanText, jiaoText, fenText, onlyJiao] = m;
    let fen;
    if (onlyJiao !== undefined) {
      const jiao = parseNumber(onlyJiao);
      if (jiao === null || jiao > 9) continue;
      fen = jiao * 10;
    } else {
      const yuan = parseNumber(yuanText);
      if (yuan === null) continue;
      fen = Math.round(yuan * 100);
      if (jiaoText !== undefined) {
        const jiao = parseNumber(jiaoText);
        if (jiao === null || jiao > 9) continue;
        fen += jiao * 10;
      }
      if (fenText !== undefined) fen += parseNumber(fenText) ?? 0;
    }
    found.push({ fen, text: whole, index: m.index });
  }
  return found;
}

const MONEY_LEAD = '(?:花了|花|一共|总共|共计|共|合计|总计|收了|收入|进账|卖了|付了|给了|总价|用了)';
const BARE_MONEY_RE = new RegExp(`${MONEY_LEAD}\\s*(${NUMBER_PATTERN})(?![\\d零〇一二两三四五六七八九十百千万点]|\\s*(?:块|元|毛|角|${UNIT_PATTERN}))`, 'g');

export function findBareMoney(text) {
  const clean = toHalfWidth(text);
  const found = [];
  for (const m of clean.matchAll(BARE_MONEY_RE)) {
    const yuan = parseNumber(m[1]);
    if (yuan !== null) found.push({ fen: Math.round(yuan * 100), text: m[0], index: m.index });
  }
  return found;
}

export function parseMoneyPhrase(phrase) {
  const [money] = findMoney(phrase ?? '');
  if (money) return money.fen;
  const [bare] = findBareMoney(phrase ?? '');
  if (bare) return bare.fen;
  const plain = parseNumber(String(phrase ?? '').replace(/[^\d.零〇一幺二两俩三四五六七八九十百千万点]/g, ''));
  return plain === null ? null : Math.round(plain * 100);
}

export function formatYuan(fen) {
  if (fen === null || fen === undefined) return '';
  const sign = fen < 0 ? '-' : '';
  const abs = Math.abs(fen);
  return `${sign}${abs % 100 === 0 ? abs / 100 : (abs / 100).toFixed(2).replace(/0$/, '')}`;
}
