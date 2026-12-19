import { PERSONAS } from './personas.mjs';
import { PLACES, FOODS, PEOPLE } from './world.mjs';
import { checkLine, lenOf, emojisOf, isAllowedEmoji } from './style-check.mjs';

export const STYLE_LIMITS = {
  catchphrasesMin: 1, catchphrasesMax: 6, catchphraseChars: 6,
  lenFloor: 1, lenMinCeiling: 20, lenMaxFloor: 20, lenCeiling: 120, lenGap: 10,
  emojiMaxCap: 4, neverMax: 20, neverChars: 8,
};
export const EMOJI_PALETTE = ['✨', '🎉', '😆', '🍜', '💪', '🐷', '🥳', '🏃', '🌱', '🍵', '🌙', '🙂', '🌸', '😎', '👍', '🔥', '☕', '🍙'];
export const ENDING_PALETTE = ['！', '。', '？', '…', '～', '呢', '吧'];
export const LOCKED_NEVER = [{ re: /傻|蠢|笨蛋|滚|废物|垃圾|闭嘴|白痴/, zh: '骂人的话（不能取消）', en: 'insults (always on)', locked: true }];

const ASCII_TWIN = { '！': '!', '？': '?', '～': '~', '…': '...', '。': '.' };
const PUNCT_TOKEN = /^[！。？…～!?.~，,、；;：:]+$/;
const SENTENCE_END = /[。！？!?.…～~]+$/;
const TRAILING = /([\s\p{Extended_Pictographic}️‍]*)$/u;
const CLAUSE_SPLIT = /(?<=[，。！？；…～,.!?;])/;
const FILLERS = ['交给我吧', '我在这儿', '放心吧', '等我消息', '马上就好', '你看看'];
const FIXPOINT_ROUNDS = 3;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tokenRe = (t) => new RegExp([t, ASCII_TWIN[t]].filter(Boolean).map(escapeRe).join('|'));
const uniq = (xs) => [...new Set(xs)];
const cleanToken = (t) => String(t ?? '').replace(/\s+/g, '').trim();

export function defaultStyle(personaId) {
  const p = PERSONAS[personaId] || PERSONAS.yuanqi;
  return { catchphrases: [...p.catchphrases], alwaysCatchphrase: false, len: [...p.len], emoji: { set: [...p.emoji.set], max: p.emoji.max }, endings: [...p.endings], never: [...p.never] };
}

export function normalizeStyle(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const list = (xs, n) => uniq((Array.isArray(xs) ? xs : []).slice(0, n * 2).map(cleanToken).filter(Boolean)).slice(0, n);
  const num = (v) => Math.round(Number(v));
  return {
    catchphrases: list(raw.catchphrases, STYLE_LIMITS.catchphrasesMax + 1),
    alwaysCatchphrase: raw.alwaysCatchphrase === true,
    len: [num(raw.len?.[0]), num(raw.len?.[1])],
    emoji: { set: list(raw.emoji?.set, EMOJI_PALETTE.length + 1), max: num(raw.emoji?.max) },
    endings: list(raw.endings, ENDING_PALETTE.length + 1),
    never: list(raw.never, STYLE_LIMITS.neverMax + 1),
  };
}

export const sameStyle = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function canonical(s) {
  const n = normalizeStyle(s);
  return n && { ...n, catchphrases: [...n.catchphrases].sort(), emoji: { set: [...n.emoji.set].sort(), max: n.emoji.max }, endings: [...n.endings].sort(), never: [...n.never].sort() };
}
export const styleKey = (s) => JSON.stringify(canonical(s));

export function styleProblems(raw) {
  const s = normalizeStyle(raw);
  if (!s) return [{ zh: '设置格式不对', en: 'Settings are malformed' }];
  const L = STYLE_LIMITS; const out = [];
  const add = (zh, en) => out.push({ zh, en });
  if (s.catchphrases.length < L.catchphrasesMin) add('至少留一个口头禅', 'Keep at least one catchphrase');
  if (s.catchphrases.length > L.catchphrasesMax) add(`口头禅最多 ${L.catchphrasesMax} 个`, `At most ${L.catchphrasesMax} catchphrases`);
  for (const c of s.catchphrases) {
    if ([...c].length > L.catchphraseChars) add(`口头禅“${c}”太长了，最多 ${L.catchphraseChars} 个字`, `"${c}" is too long (max ${L.catchphraseChars} characters)`);
    if (/[\d¥￥:：]/.test(c) || emojisOf(c).length) add(`口头禅“${c}”里不能有数字、钱或表情`, `"${c}" can't contain numbers, money or emoji`);
  }
  const [lo, hi] = s.len;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) add('句子长短要填数字', 'Length must be numbers');
  else {
    if (lo < L.lenFloor || lo > L.lenMinCeiling) add(`最短要在 ${L.lenFloor}–${L.lenMinCeiling} 个字之间`, `Shortest must be ${L.lenFloor}–${L.lenMinCeiling} characters`);
    if (hi < L.lenMaxFloor || hi > L.lenCeiling) add(`最长要在 ${L.lenMaxFloor}–${L.lenCeiling} 个字之间（太短就说不清价格、时间和地点）`, `Longest must be ${L.lenMaxFloor}–${L.lenCeiling} characters (shorter can't fit price, time and place)`);
    if (hi - lo < L.lenGap) add(`最长要比最短多至少 ${L.lenGap} 个字`, `Longest must be at least ${L.lenGap} more than shortest`);
  }
  if (!Number.isFinite(s.emoji.max) || s.emoji.max < 0 || s.emoji.max > L.emojiMaxCap) add(`表情最多 0–${L.emojiMaxCap} 个`, `Emoji count must be 0–${L.emojiMaxCap}`);
  if (s.emoji.set.some((e) => !EMOJI_PALETTE.includes(e))) add('只能从给出的表情里挑', 'Pick emoji from the palette only');
  if (s.emoji.max > 0 && !s.emoji.set.length) add('想用表情的话，至少挑一个', 'Pick at least one emoji, or set the count to 0');
  if (!s.endings.length) add('至少选一个结尾的标点或语气词', 'Pick at least one ending');
  if (s.endings.some((e) => !ENDING_PALETTE.includes(e))) add('结尾只能从给出的几个里选', 'Pick endings from the list only');
  if (s.never.length > L.neverMax) add(`禁用词最多 ${L.neverMax} 个`, `At most ${L.neverMax} never-say words`);
  for (const t of s.never) {
    if ([...t].length > L.neverChars) add(`禁用词“${t}”太长了，最多 ${L.neverChars} 个字`, `"${t}" is too long (max ${L.neverChars} characters)`);
    if (/[\d¥￥:：.]/.test(t)) add(`“${t}”里有数字、时间或金额要用的符号，不能禁`, `"${t}" contains digits or symbols needed for times and money`);
    if (s.endings.some((e) => tokenRe(t).test(e) || tokenRe(e).test(t))) add(`“${t}”既在“结尾要带”里又在“从不说”里，互相矛盾`, `"${t}" is both a required ending and a never-say word`);
    for (const c of s.catchphrases) if (c.includes(t) || t.includes(c)) add(`口头禅“${c}”和禁用词“${t}”互相矛盾`, `Catchphrase "${c}" clashes with never-say "${t}"`);
    if (s.emoji.set.includes(t)) add(`表情 ${t} 既能用又被禁用，互相矛盾`, `${t} is both allowed and banned`);
  }
  for (const c of s.catchphrases) if (LOCKED_NEVER.some((b) => b.re.test(c))) add(`口头禅“${c}”是骂人的话，不行`, `"${c}" is an insult`);
  return out;
}

export function specFromStyle(personaId, raw) {
  const base = PERSONAS[personaId] || PERSONAS.yuanqi;
  const s = normalizeStyle(raw);
  const endingDesc = s.endings.map((e) => `“${e}”`).join('/');
  const spec = {
    id: base.id, zh: base.zh, en: base.en, tagline: base.tagline, color: base.color, tint: base.tint,
    custom: true, key: styleKey(s),
    catchphrases: s.catchphrases, catchEn: s.catchphrases, alwaysCatchphrase: s.alwaysCatchphrase,
    len: s.len,
    emoji: { min: 0, max: s.emoji.max, set: s.emoji.max ? s.emoji.set : [] },
    endings: s.endings,
    mustHave: [new RegExp(s.endings.map((e) => tokenRe(e).source).join('|'))],
    mustHaveDesc: { zh: `每句至少带${endingDesc}之一`, en: `each line has one of ${s.endings.join(' ')}` },
    never: s.never,
    banned: [...s.never.map((t) => ({ re: tokenRe(t), zh: `“${t}”`, en: `"${t}"`, token: t })), ...LOCKED_NEVER],
    examples: [], examplesEn: [],
  };
  base.examples.forEach((ex, i) => { if (checkLine(ex, spec).pass) { spec.examples.push(ex); spec.examplesEn.push(base.examplesEn[i]); } });
  return spec;
}

const endingTokens = (spec, lang) => (lang === 'en'
  ? (spec.endings.every((e) => ASCII_TWIN[e]) ? spec.endings.map((e) => (e === '…' ? '…' : ASCII_TWIN[e])) : [])
  : spec.endings);
const isBanned = (text, spec) => spec.banned.some((b) => b.re.test(text));
const pick = (list, text) => list[[...String(text)].reduce((a, c) => a + c.codePointAt(0), 0) % list.length];

function removeBanned(text, spec, lang) {
  const comma = lang === 'en' ? ',' : '，';
  let out = text;
  for (let round = 0; round < 6 && isBanned(out, spec); round++) {
    for (const b of spec.banned) {
      out = out.replace(new RegExp(b.re.source, `${b.re.flags.replace('g', '')}g`), (m) => (PUNCT_TOKEN.test(m) ? (isBanned(comma, spec) ? '' : comma) : ''));
    }
  }
  return out;
}

function fixEmoji(text, spec, kind) {
  let kept = 0;
  const max = spec.emoji.max;
  let out = text.replace(/\p{Extended_Pictographic}️?/gu, (e) => {
    const base = e.replace('️', '');
    if (isAllowedEmoji(base, spec.emoji.set) && kept < max) { kept++; return e; }
    return '';
  });
  const min = kind === 'diary' ? 0 : spec.emoji.min;
  while (kept < min && spec.emoji.set.length) { out = `${out.trimEnd()} ${pick(spec.emoji.set, out)}`; kept++; }
  return out;
}

function splitTail(text) {
  const tail = text.match(TRAILING)[1];
  return [text.slice(0, text.length - tail.length), tail];
}

function ensureEnding(text, spec, lang) {
  const tokens = endingTokens(spec, lang);
  if (!tokens.length) return text;
  const re = new RegExp(tokens.map((t) => tokenRe(t).source).join('|'));
  if (re.test(text)) return text;
  const t = tokens[0];
  const [body, tail] = splitTail(text);
  const bare = body.replace(SENTENCE_END, '').replace(/[，,、；;\s]+$/, '');
  const ending = PUNCT_TOKEN.test(t) ? t : `${t}${lang === 'en' ? '.' : ''}`;
  return `${bare}${ending}${tail}`;
}

function ensureCatchphrase(text, spec) {
  if (!spec.alwaysCatchphrase || spec.catchphrases.some((c) => text.includes(c))) return text;
  const shortest = [...spec.catchphrases].sort((a, b) => [...a].length - [...b].length)[0];
  return `${shortest}，${text.replace(/^[，。！？、\s]+/, '')}`;
}

function trimToLength(text, max) {
  if (lenOf(text) <= max) return text;
  const [body, tail] = splitTail(text);
  let acc = '';
  for (const part of body.split(CLAUSE_SPLIT)) { if (lenOf(acc + part) > max) break; acc += part; }
  if (!acc) for (const ch of body) { if (lenOf(acc + ch) > max) break; acc += ch; }
  return `${acc.replace(/[，,、；;\s]+$/, '')}${tail}`;
}

const NAMES = [...Object.values(PLACES), ...Object.values(FOODS), ...Object.values(PEOPLE).flatMap((p) => [p, p.tuntun])].map((x) => x.zh).sort((a, b) => b.length - a.length);
const COMPOUNDS = ['放在', '送到', '放到', '拿到', '收到', '找到', '一共', '跑腿费', '当面', '交接', '见面', '问题', '不同意', '同意', '冻结', '行不行', '可不可以'];
const UNBREAKABLE = new RegExp(`\\d{1,2}[:：]\\d{2}|[¥￥]\\s?\\d+|\\d+号[^，。！？]{0,3}|${[...NAMES, ...COMPOUNDS].map(escapeRe).join('|')}`, 'g');
const BREAK_BEFORE = /[在把也从给就还但跟和再要送放一请拿到]/;

function protectedMask(text) {
  const mask = new Array(text.length).fill(false);
  for (const m of text.matchAll(UNBREAKABLE)) for (let i = m.index + 1; i < m.index + m[0].length; i++) mask[i] = true;
  return mask;
}

function splitClause(part, maxClause) {
  if (lenOf(part) <= maxClause) return part;
  const mask = protectedMask(part);
  const ok = (i) => !mask[i] && lenOf(part.slice(0, i)) <= maxClause && lenOf(part.slice(0, i)) > 0;
  let cut = -1;
  for (let i = part.length - 1; i > 0 && cut < 0; i--) if (ok(i) && BREAK_BEFORE.test(part[i])) cut = i;
  for (let i = part.length - 1; i > 0 && cut < 0; i--) if (ok(i)) cut = i;
  if (cut < 0) return part;
  return `${part.slice(0, cut)}，${splitClause(part.slice(cut), maxClause)}`;
}

function splitLongClauses(text, maxClause) {
  if (!maxClause) return text;
  return text.split(CLAUSE_SPLIT).map((part) => {
    const [, lead, body, trail] = part.match(/^(\s*)(.*?)([，。！？；…～,.!?;]*)$/s);
    return `${lead}${splitClause(body, maxClause)}${trail}`;
  }).join('');
}

function padToLength(text, spec) {
  const min = spec.len[0];
  if (lenOf(text) >= min) return text;
  const pool = [...FILLERS, ...spec.catchphrases].filter((f) => !isBanned(f, spec));
  let out = text; let i = 0;
  while (lenOf(out) < min && i < pool.length * 3) {
    const [body, tail] = splitTail(out);
    const end = (body.match(SENTENCE_END) || [''])[0];
    out = `${body.replace(SENTENCE_END, '')}，${pool[i % pool.length]}${end}${tail}`;
    i++;
  }
  return out;
}

function tidy(text, lang) {
  return text.replace(/[，,]{2,}/g, lang === 'en' ? ',' : '，').replace(/[，,、](?=[。！？!?.…～~])/g, '').replace(/^[，。！？、,.\s]+/, '').replace(/ {2,}/g, ' ').trim();
}

export function pointsToYuan(text, lang = 'zh') {
  if (lang === 'en') return String(text).replace(/(\d+)\s*-?\s*(?:virtual\s+)?(?:points?|pts?)\b/gi, '¥$1').replace(/\bvirtual points\b|\bpoints\b|\bpts\b/gi, 'money');
  return String(text).replace(/(\d+)\s*积分/g, '¥$1').replace(/虚拟积分|积分/g, '钱');
}

export function enforceLine(text, personaOrSpec, { lang = 'zh', kind = 'line' } = {}) {
  const spec = typeof personaOrSpec === 'string' ? PERSONAS[personaOrSpec] : personaOrSpec;
  const isZh = lang === 'zh';
  const useLength = isZh && kind !== 'diary' && kind !== 'title';
  let out = pointsToYuan(String(text || ''), lang);
  for (let round = 0; round < FIXPOINT_ROUNDS; round++) {
    out = removeBanned(out, spec, lang);
    out = fixEmoji(out, spec, kind);
    if (isZh && kind !== 'diary' && kind !== 'title') out = splitLongClauses(out, spec.maxClause);
    if (useLength) {
      const reserve = spec.alwaysCatchphrase && !spec.catchphrases.some((c) => out.includes(c)) ? Math.min(...spec.catchphrases.map((c) => lenOf(c))) : 0;
      out = trimToLength(out, spec.len[1] - reserve);
    }
    if (isZh && kind !== 'title') out = ensureCatchphrase(out, spec);
    if (kind !== 'title') out = ensureEnding(out, spec, lang);
    if (useLength) out = padToLength(out, spec);
    out = tidy(out, lang);
  }
  return out;
}

export function lineFollowsStyle(text, personaOrSpec, { lang = 'zh', kind = 'line' } = {}) {
  const spec = typeof personaOrSpec === 'string' ? PERSONAS[personaOrSpec] : personaOrSpec;
  if (!String(text || '').trim()) return false;
  if (lang === 'zh') {
    const r = checkLine(text, spec, { kind: kind === 'title' ? 'diary' : kind });
    return kind === 'title' ? r.bannedHits.length === 0 && r.emojiOk : r.pass;
  }
  const em = emojisOf(text);
  const emojiFine = em.length <= spec.emoji.max && em.every((e) => isAllowedEmoji(e, spec.emoji.set)) && (kind === 'diary' || kind === 'title' || em.length >= spec.emoji.min);
  const endings = endingTokens(spec, 'en');
  const endingFine = kind === 'title' || !endings.length || new RegExp(endings.map((t) => tokenRe(t).source).join('|')).test(text);
  return emojiFine && endingFine && !isBanned(text, spec) && !/积分|\bpts\b|\bpoints?\b/i.test(text);
}

export function skeletonLine(spec) {
  const cp = [...spec.catchphrases].sort((a, b) => [...a].length - [...b].length)[0];
  return enforceLine(`${cp}，${FILLERS[0]}`, spec);
}
