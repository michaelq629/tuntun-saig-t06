import { SCENARIOS, customScenario } from './world.mjs';
import { negotiate } from './negotiate.mjs';
import { voiceLog } from './voice.mjs';
import { makeDiary } from './diary.mjs';
import { PERSONAS } from './personas.mjs';
import { STYLE_LIMITS, defaultStyle, normalizeStyle, sameStyle, specFromStyle, styleKey, styleProblems, skeletonLine, lineFollowsStyle } from './style-spec.mjs';

const BATTERY_SCENARIOS = [
  ...Object.values(SCENARIOS),
  customScenario({ food: 'zhou', place: 'library', deadline: '23:30', maxFee: 20 }),
  customScenario({ food: 'mianwo', place: 'teachA', deadline: '06:30', maxFee: 1 }),
];
const BATTERY_ANSWERS = [[], ['yes', 'yes', 'yes'], ['no', 'yes', 'no', 'yes'], ['no', 'no', 'no'], ['yes', 'no', 'no'], ['yes', 'yes', 'no'], ['yes', 'no', 'yes']];
const VERDICT_CACHE_MAX = 300;
const verdicts = new Map();

async function firstFailure(personaId, spec) {
  if (!lineFollowsStyle(skeletonLine(spec), spec)) return { kind: 'skeleton' };
  for (const base of BATTERY_SCENARIOS) {
    const sc = structuredClone(base); sc.me.persona = personaId;
    for (const answers of BATTERY_ANSWERS) {
      const log = negotiate(sc, answers, { auto: !answers.length });
      const lines = await voiceLog(log, sc, { llm: false, meSpec: spec });
      const bad = Object.values(lines).find((l) => l.speaker === 'me' && !l.check.ok);
      if (bad) return { kind: 'line', line: bad };
      if (log.outcome === 'pending') continue;
      const diary = await makeDiary(log, sc, { llm: false, meSpec: spec });
      if (!diary.check.ok) return { kind: 'diary' };
    }
  }
  return null;
}

async function explain(personaId, style, failure) {
  const passes = async (variant) => !(await firstFailure(personaId, specFromStyle(personaId, variant)));
  const problems = [];
  const roomy = { ...style, alwaysCatchphrase: false, len: [style.len[0], STYLE_LIMITS.lenCeiling] };
  const badWords = [];
  if (!(await passes(roomy))) {
    for (const t of style.never) if (await passes({ ...roomy, never: roomy.never.filter((x) => x !== t) })) badWords.push(t);
    for (const t of badWords) problems.push({ zh: `“${t}”是说清价格、时间、地点或你的决定时要用到的，不能禁`, en: `"${t}" is needed to state the price, time, place or your decision, so it can't be banned` });
  }
  const cleaned = { ...style, never: style.never.filter((t) => !badWords.includes(t)) };
  if (!(await passes(cleaned))) {
    const withoutAlways = { ...cleaned, alwaysCatchphrase: false };
    if (style.alwaysCatchphrase && await passes(withoutAlways)) {
      problems.push({ zh: '句子这么短，再每句都带口头禅就说不清价格和地点了：把最长字数调大一点，或者关掉“每句话都带一个口头禅”', en: 'Lines this short can\'t carry a catchphrase plus the price and place: raise the longest length or turn off "use a catchphrase in every message"' });
    } else {
      let fixedAt = 0;
      for (let hi = style.len[1] + 1; hi <= STYLE_LIMITS.lenCeiling && !fixedAt; hi++) if (await passes({ ...cleaned, len: [style.len[0], hi] })) fixedAt = hi;
      if (fixedAt) problems.push({ zh: `最长 ${style.len[1]} 个字说不清价格、时间和地点，至少要 ${fixedAt} 个字`, en: `${style.len[1]} characters can't fit the price, time and place; use at least ${fixedAt}` });
    }
  }
  if (problems.length) return problems;
  return [failure.kind === 'skeleton'
    ? { zh: '这几条设置互相矛盾，它没法说出一句符合全部要求的话', en: 'These settings contradict each other; no line can satisfy all of them' }
    : { zh: '这组设置下它没法把事情说清楚，换一换试试', en: 'With these settings it can\'t state the facts clearly; try changing something' }];
}

export function isDefaultStyle(personaId, raw) {
  return !raw || sameStyle(raw, defaultStyle(personaId));
}

export async function checkStyle(personaId, raw) {
  if (!PERSONAS[personaId]) return { ok: false, problems: [{ zh: '不认识这个性格', en: 'Unknown personality' }] };
  if (isDefaultStyle(personaId, raw)) return { ok: true, isDefault: true, spec: PERSONAS[personaId] };
  const problems = styleProblems(raw);
  if (problems.length) return { ok: false, problems };
  const style = normalizeStyle(raw);
  const key = `${personaId}|${styleKey(style)}`;
  if (verdicts.has(key)) return verdicts.get(key);
  const spec = specFromStyle(personaId, style);
  const failure = await firstFailure(personaId, spec);
  const verdict = failure ? { ok: false, problems: await explain(personaId, style, failure) } : { ok: true, isDefault: false, spec };
  if (verdicts.size >= VERDICT_CACHE_MAX) verdicts.delete(verdicts.keys().next().value);
  verdicts.set(key, verdict);
  return verdict;
}
