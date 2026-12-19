import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLine } from '../lib/style-check.mjs';
import { defaultStyle, lineFollowsStyle } from '../lib/style-spec.mjs';
import { checkStyle } from '../lib/style-guard.mjs';
import { replyInStyle } from '../lib/chat.mjs';
import { EVAL_PROMPTS } from '../lib/prompts.mjs';
import { SCENARIOS } from '../lib/world.mjs';
import { negotiate } from '../lib/negotiate.mjs';
import { voiceLog } from '../lib/voice.mjs';
import { makeDiary } from '../lib/diary.mjs';
import { flushCache, stats } from '../lib/llm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'eval', 'style-stress.json');
const LINES_PER_SETTING = Number(process.argv[2]) || 20;
const PARALLEL = 3;
const d = defaultStyle;
const SETTINGS = [
  { name: '元气话痨（默认）', persona: 'yuanqi', style: null },
  { name: '高冷毒舌（默认）', persona: 'gaoleng', style: null },
  { name: '温柔慢热（默认）', persona: 'wenrou', style: null },
  { name: '高冷：从不说“呵”', persona: 'gaoleng', style: { ...d('gaoleng'), catchphrases: ['行吧', '就这', '别磨叽', '凑合'], never: [...d('gaoleng').never, '呵'] } },
  { name: '元气：一个表情都不用', persona: 'yuanqi', style: { ...d('yuanqi'), emoji: { set: [], max: 0 } } },
  { name: '元气：每句最多 20 个字', persona: 'yuanqi', style: { ...d('yuanqi'), len: [8, 20] } },
  { name: '温柔：每句都带口头禅', persona: 'wenrou', style: { ...d('wenrou'), alwaysCatchphrase: true } },
  { name: '温柔：禁用“——”和“…”', persona: 'wenrou', style: { ...d('wenrou'), endings: ['呢', '吧', '～'], never: [...d('wenrou').never, '——', '…'] } },
];
const prompts = (k) => Array.from({ length: LINES_PER_SETTING }, (_, i) => EVAL_PROMPTS[(i * 7 + k * 3) % EVAL_PROMPTS.length].zh);

async function inBatches(items, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += PARALLEL) out.push(...await Promise.all(items.slice(i, i + PARALLEL).map(fn)));
  return out;
}

const report = { at: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' CST', linesPerSetting: LINES_PER_SETTING, settings: [] };
for (const [k, s] of SETTINGS.entries()) {
  const verdict = await checkStyle(s.persona, s.style || d(s.persona));
  if (!verdict.ok) { report.settings.push({ name: s.name, rejected: verdict.problems }); continue; }
  const spec = verdict.spec;
  const chat = await inBatches(prompts(k), async (text) => {
    const r = await replyInStyle({ spec, text, timeoutMs: 20000 });
    return { prompt: text, zh: r.zh, en: r.en, src: r.src, tries: r.tries, rawOk: r.src === 'llm', ok: checkLine(r.zh, spec).pass && lineFollowsStyle(r.en, spec, { lang: 'en' }) };
  });
  const row = { name: s.name, persona: s.persona, custom: !verdict.isDefault, chat: { n: chat.length, ok: chat.filter((x) => x.ok).length, rawOk: chat.filter((x) => x.rawOk).length, fixedByCode: chat.filter((x) => x.src === 'llm-fixed').length, fallback: chat.filter((x) => x.src === 'fallback').length, lines: chat } };
  if (s.style) {
    const sc = structuredClone(SCENARIOS.lunch); sc.me.persona = s.persona;
    const log = negotiate(sc, ['yes', 'yes', 'yes'], {});
    const lines = Object.values(await voiceLog(log, sc, { meSpec: spec, timeoutMs: 20000 })).filter((l) => l.speaker === 'me');
    const diary = await makeDiary(log, sc, { meSpec: spec, timeoutMs: 60000 });
    row.errand = { n: lines.length, ok: lines.filter((l) => l.check.ok).length, fromAi: lines.filter((l) => l.src.startsWith('llm')).length, lines: lines.map((l) => ({ zh: l.zh, src: l.src, ok: l.check.ok })) };
    row.diary = { ok: diary.check.ok, src: diary.diary.src, headline: diary.diary.headline.zh, ending: diary.diary.ending?.zh, entries: diary.diary.entries.map((e) => e.zh) };
  }
  report.settings.push(row);
  console.log(`${s.name}: chat ${row.chat.ok}/${row.chat.n} (AI first-try ${row.chat.rawOk}, fixed by code ${row.chat.fixedByCode}, fallback ${row.chat.fallback})${row.errand ? ` · errand lines ${row.errand.ok}/${row.errand.n} (AI ${row.errand.fromAi}) · diary ${row.diary.ok ? 'ok' : 'FAIL'} (${row.diary.src})` : ''}`);
  flushCache();
}
const all = report.settings.filter((s) => s.chat);
report.total = { chat: all.reduce((a, s) => a + s.chat.ok, 0), chatN: all.reduce((a, s) => a + s.chat.n, 0), errand: all.filter((s) => s.errand).reduce((a, s) => a + s.errand.ok, 0), errandN: all.filter((s) => s.errand).reduce((a, s) => a + s.errand.n, 0), diaries: all.filter((s) => s.diary?.ok).length, diariesN: all.filter((s) => s.diary).length };
report.llm = { ...stats };
fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
console.log('TOTAL', JSON.stringify(report.total), 'llm', JSON.stringify(stats));
