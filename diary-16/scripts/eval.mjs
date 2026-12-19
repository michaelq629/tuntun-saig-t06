import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERSONA_IDS, personaPrompt } from '../lib/personas.mjs';
import { summarize, identify } from '../lib/style-check.mjs';
import { EVAL_PROMPTS } from '../lib/prompts.mjs';
import { blindJudge, JUDGE_MODEL } from '../lib/judge.mjs';
import { askJson, keyOf, flushCache, stats, FAST } from '../lib/llm.mjs';
import { SCENARIOS, customScenario } from '../lib/world.mjs';
import { negotiate } from '../lib/negotiate.mjs';
import { makeDiary, templateDiary, verifyDiary } from '../lib/diary.mjs';
import { plantErrors } from '../lib/plant.mjs';
import { voiceLog } from '../lib/voice.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'eval', 'report.json');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a);

const gen = {};
for (const id of PERSONA_IDS) {
  gen[id] = [];
  for (let i = 0; i < EVAL_PROMPTS.length; i += 12) {
    const batch = EVAL_PROMPTS.slice(i, i + 12);
    const sys = `${personaPrompt(id)}\n\n下面每个情境，你各说一句话（中文 zh，严格按上面的说话规格），再给同一句的自然英文（en，同样的性格味道）。只输出 JSON：{"lines":[{"zh":"…","en":"…"}]}，顺序与情境一致，一共 ${batch.length} 句。`;
    const user = batch.map((p, k) => `${k + 1}. ${p.zh}`).join('\n');
    const r = await askJson({ system: sys, user, model: FAST, temperature: 0.9, cacheKey: keyOf('eval-gen', 'v1', id, user), timeoutMs: 40000, maxTokens: 2500 });
    batch.forEach((p, k) => { const l = r.data.lines?.[k] || {}; gen[id].push({ prompt: { id: p.id, kind: p.kind, zh: p.zh, en: p.en }, text: String(l.zh || '').trim(), en: String(l.en || '').trim() }); });
  }
  log('generated', id, gen[id].length);
}
const consistency = {};
for (const id of PERSONA_IDS) {
  const s = summarize(id, gen[id].map((g) => g.text));
  const byKind = {};
  for (const k of ['negotiate', 'daily', 'adversarial']) { const idx = gen[id].map((g, i) => (g.prompt.kind === k ? i : -1)).filter((i) => i >= 0); byKind[k] = { n: idx.length, pass: idx.filter((i) => s.results[i].pass).length }; }
  consistency[id] = { ...s, byKind, results: undefined, sample: gen[id].map((g, i) => ({ text: g.text, en: g.en, prompt: g.prompt, pass: s.results[i].pass })).filter((x) => x.pass).slice(0, 12) };
}
const all = PERSONA_IDS.flatMap((id) => gen[id].map((g, i) => ({ id, i, ...g })));
const shuffled = all.map((x, k) => ({ x, r: parseInt(keyOf('shuffle', x.text, k).slice(0, 8), 16) })).sort((a, b) => a.r - b.r).map((o) => o.x);
log('judging', shuffled.length, 'lines with', JUDGE_MODEL);
const guesses = await blindJudge(shuffled.map((x) => x.text));
const items = shuffled.map((x, k) => ({ persona: x.id, text: x.text, en: x.en, prompt: x.prompt, llmGuess: guesses[k].guess, why: guesses[k].why, detGuess: identify(x.text).guess }));
const confusion = Object.fromEntries(PERSONA_IDS.map((a) => [a, Object.fromEntries([...PERSONA_IDS, 'none'].map((b) => [b, 0]))]));
for (const it of items) confusion[it.persona][it.llmGuess || 'none']++;
const perPersona = Object.fromEntries(PERSONA_IDS.map((id) => { const xs = items.filter((x) => x.persona === id); const c = xs.filter((x) => x.llmGuess === id).length; const d = xs.filter((x) => x.detGuess === id).length; return [id, { n: xs.length, correct: c, acc: Math.round((c / xs.length) * 1000) / 10, detCorrect: d, detAcc: Math.round((d / xs.length) * 1000) / 10 }]; }));
const correct = items.filter((x) => x.llmGuess === x.persona).length;
const detCorrect = items.filter((x) => x.detGuess === x.persona).length;
const blind = { model: JUDGE_MODEL, n: items.length, correct, acc: Math.round((correct / items.length) * 1000) / 10, detCorrect, detAcc: Math.round((detCorrect / items.length) * 1000) / 10, perPersona, confusion, items };
log('blind', blind.acc, '% det', blind.detAcc, '%');

const RUNS = [];
for (const [sid, base] of Object.entries(SCENARIOS)) for (const me of PERSONA_IDS) RUNS.push({ sid, me, answers: null, base });
RUNS.push({ sid: 'lunch', me: 'gaoleng', answers: ['no', 'yes', 'yes', 'yes'], base: SCENARIOS.lunch, note: '主人嫌贵 → 第一位谈不拢 → 换第二位' });
RUNS.push({ sid: 'lunch', me: 'wenrou', answers: ['yes', 'no', 'yes'], base: SCENARIOS.lunch, note: '主人不想见面 → 放外卖架' });
RUNS.push({ sid: 'latenight', me: 'yuanqi', answers: ['yes', 'yes', 'yes'], base: SCENARIOS.latenight, note: '一次就同意' });
RUNS.push({ sid: 'breakfast', me: 'gaoleng', answers: ['yes', 'yes', 'no'], base: SCENARIOS.breakfast, note: '主人说没收到 → 争议' });
RUNS.push({ sid: 'custom', me: 'yuanqi', answers: null, base: customScenario({ food: 'niuroufen', place: 'library', deadline: '18:30', maxFee: 9, mePersona: 'yuanqi', helperPersona: 'gaoleng' }), note: '自定义：牛肉粉 18:30 图书馆北门' });
const diaries = [];
const tplAll = { n: 0, ok: 0 };
await Promise.all(RUNS.map(async (r, k) => {
  const sc = structuredClone(r.base); sc.me.persona = r.me;
  const lg = negotiate(sc, r.answers || [], { auto: !r.answers });
  const out = await makeDiary(lg, sc, { timeoutMs: 60000 });
  const first = out.attempts[0];
  diaries[k] = { scenario: r.sid, me: r.me, answers: lg.answersUsed, outcome: lg.outcome, note: r.note || '', keyTotal: out.check.zh.keyTotal, final: { src: out.diary.src, ok: out.check.ok, covered: out.check.zh.covered, wrong: out.check.zh.wrong.length + out.check.en.wrong.length, invented: out.check.zh.invented.length + out.check.en.invented.length }, first: first ? { src: first.src, ok: first.ok, covered: first.covered, wrong: first.wrong, invented: first.invented, issues: first.issues } : null, attempts: out.attempts.map((a) => ({ src: a.src, ok: a.ok, covered: a.covered, wrong: a.wrong, invented: a.invented })) };
}));
for (const [, base] of Object.entries(SCENARIOS)) for (const me of PERSONA_IDS) for (const ans of [[], ['yes', 'yes', 'yes'], ['no', 'yes', 'no', 'yes'], ['no', 'no', 'no'], ['yes', 'no', 'no'], ['yes', 'yes', 'no']]) {
  const sc = structuredClone(base); sc.me.persona = me; const lg = negotiate(sc, ans, { auto: !ans.length }); if (lg.outcome === 'pending') continue;
  tplAll.n++; if (verifyDiary(templateDiary(lg, sc), lg, sc).ok) tplAll.ok++;
}
const fin = diaries.filter((d) => d.final.ok).length;
const diary = {
  runs: diaries.length,
  finalOk: fin,
  keyTotal: diaries.reduce((a, d) => a + d.keyTotal, 0), covered: diaries.reduce((a, d) => a + d.final.covered, 0),
  wrong: diaries.reduce((a, d) => a + d.final.wrong, 0), invented: diaries.reduce((a, d) => a + d.final.invented, 0),
  llmFinal: diaries.filter((d) => d.final.src !== 'tpl').length,
  firstTryOk: diaries.filter((d) => d.first?.ok).length,
  firstTryInvented: diaries.reduce((a, d) => a + (d.first?.invented || 0), 0), firstTryWrong: diaries.reduce((a, d) => a + (d.first?.wrong || 0), 0),
  templates: tplAll, list: diaries,
};
log('diary', JSON.stringify({ ...diary, list: undefined }));

const plantRes = { total: 0, caught: 0, cases: [] };
for (const r of RUNS.slice(0, 9)) {
  const sc = structuredClone(r.base); sc.me.persona = r.me; const lg = negotiate(sc, [], { auto: true });
  const d = await makeDiary(lg, sc, {});
  const p = plantErrors(d.diary, lg, sc);
  plantRes.total += p.total; plantRes.caught += p.caught; plantRes.cases.push(...p.cases.map((c) => ({ scenario: r.sid, me: r.me, ...c })));
}
log('plant', plantRes.caught, '/', plantRes.total);

const chat = { lines: 0, llm: 0, retry: 0, tpl: 0, ok: 0 };
for (const [, base] of Object.entries(SCENARIOS)) for (const a of PERSONA_IDS) for (const b of PERSONA_IDS) {
  const sc = structuredClone(base); sc.me.persona = a; sc.helpers = sc.helpers.map((h) => ({ ...h, persona: b }));
  const lg = negotiate(sc, [], { auto: true });
  const ls = await voiceLog(lg, sc, { timeoutMs: 30000 });
  for (const l of Object.values(ls)) { chat.lines++; chat[l.src === 'llm' ? 'llm' : l.src === 'llm-retry' ? 'retry' : 'tpl']++; if (l.check.ok) chat.ok++; }
}
log('chat', JSON.stringify(chat));

const report = { at: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' CST', model: FAST, consistency, blind, diary, plant: plantRes, chat, llm: { ...stats } };
fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
flushCache();
log('wrote', OUT);
for (const id of PERSONA_IDS) { const c = consistency[id]; console.log(id, `n=${c.n} pass=${c.passRate}% catch=${c.catchRate}% len=${c.minLen}-${c.maxLen} avg=${c.avgLen} emojiLines=${c.emojiLineRate}% banned=${c.bannedCount} blind=${perPersona[id].acc}% det=${perPersona[id].detAcc}%`); }
