import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENARIOS } from '../lib/world.mjs';
import { negotiate, cast as castOf } from '../lib/negotiate.mjs';
import { voiceLog } from '../lib/voice.mjs';
import { makeDiary, receipt } from '../lib/diary.mjs';
import { plantErrors } from '../lib/plant.mjs';
import { describe } from '../lib/story.mjs';
import { flushCache, stats } from '../lib/llm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'samples');
fs.mkdirSync(out, { recursive: true });

const PLAN = [
  { id: 1, scenario: 'lunch', mePersona: 'yuanqi', helperPersona: 'wenrou' },
  { id: 2, scenario: 'latenight', mePersona: 'gaoleng', helperPersona: 'yuanqi' },
  { id: 3, scenario: 'breakfast', mePersona: 'wenrou', helperPersona: null },
];

for (const p of PLAN) {
  const sc = structuredClone(SCENARIOS[p.scenario]);
  sc.me.persona = p.mePersona;
  if (p.helperPersona) sc.helpers = sc.helpers.map((h) => ({ ...h, persona: p.helperPersona }));
  const log0 = negotiate(sc, [], { auto: true });
  const answers = log0.answersUsed;
  const log = negotiate(sc, answers, {});
  const lines = await voiceLog(log, sc, {});
  const r = await makeDiary(log, sc, {});
  const cast = castOf(sc);
  const s = {
    id: p.id, scenario: p.scenario, mePersona: p.mePersona, helperPersona: p.helperPersona, answers,
    title: sc.title, date: sc.date, diary: r.diary, attempts: r.attempts,
    check: { ok: r.check.ok, zh: { keyTotal: r.check.zh.keyTotal, covered: r.check.zh.covered, wrong: r.check.zh.wrong.length, invented: r.check.zh.invented.length }, en: { keyTotal: r.check.en.keyTotal, covered: r.check.en.covered, wrong: r.check.en.wrong.length, invented: r.check.en.invented.length }, style: r.check.style.length },
    receipt: receipt(log, sc), log,
    lines: Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, { zh: v.zh, en: v.en, speaker: v.speaker, persona: v.persona, src: v.src, ok: v.check.ok }])),
    plant: plantErrors(r.diary, log, sc),
  };
  fs.writeFileSync(path.join(out, `diary-${p.id}.json`), JSON.stringify(s, null, 1));
  const md = [
    `# 豚豚日记样例 ${p.id}：${sc.title.zh}`, '',
    `> ${sc.date} · 我的豚豚：${cast.me.tuntun.zh}（${p.mePersona}）· 主人：${cast.me.owner.zh} · 全部人物虚构，钱包为演示余额，不扣真钱。豚豚形象为本题原创示意，仅用于本题，不得另作商用。`, '',
    `## ${r.diary.title.zh}`, '',
    ...r.diary.entries.map((e) => `- **${e.at || ''}** ${e.zh}  \n  <sub>引用事件 ${e.refs.join(', ')}</sub>`), '',
    r.diary.ending?.zh || '', '',
    `**事实核对（代码）**：关键事实 ${s.check.zh.covered}/${s.check.zh.keyTotal} 覆盖 · 记错 ${s.check.zh.wrong} · 编造 ${s.check.zh.invented} · 来源 ${r.diary.src}`, '',
    `**埋雷测试**：故意改错 ${s.plant.total} 处，抓出 ${s.plant.caught} 处`, '',
    '## English', '', `### ${r.diary.title.en}`, '', ...r.diary.entries.map((e) => `- **${e.at || ''}** ${e.en}`), '', r.diary.ending?.en || '', '',
    '## 事件记录 Event log', '', '| # | 时间 | 事件 | 说明 |', '|---|---|---|---|',
    ...log.events.map((e) => `| ${e.id} | ${e.at} | ${e.type} | ${describe(e, cast, 'zh').replace(/\|/g, '/')} |`), '',
  ].join('\n');
  fs.writeFileSync(path.join(out, `diary-${p.id}.md`), md);
  console.log(`sample ${p.id}`, p.scenario, JSON.stringify(s.check), 'attempts', JSON.stringify(r.attempts.map((a) => [a.src, a.ok, a.wrong, a.invented])), 'plant', s.plant.caught, '/', s.plant.total);
}
flushCache();
console.log('llm', stats);
