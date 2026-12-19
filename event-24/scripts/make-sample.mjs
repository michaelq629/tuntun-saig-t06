import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEvent, moveClock, eventNow, organiserSnapshot } from '../lib/events.mjs';
import { register, cancel } from '../lib/signup.mjs';
import { SAMPLE_ID, SAMPLE_SLUG, SAMPLE_INPUT, EXTRA_PEOPLE, seedSignups, seedEventDay } from '../lib/sample-event.mjs';
import { polishCopy, copyChecks } from '../lib/copy.mjs';
import { chatJson, isLlmAvailable } from '../lib/llm.mjs';
import { buildPlanPdf } from '../lib/plan-pdf.mjs';
import { buildPoster } from '../lib/poster.mjs';
import { verifyPoster } from '../lib/poster-check.mjs';
import { computeSummary, buildSummaryPdf } from '../lib/summary.mjs';
import { planChecks } from '../lib/plan-checks.mjs';
import { chinaTimeToEpoch, dateTimeText } from '../lib/china-time.mjs';
import { maskName } from '../lib/masking.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'samples');
const CACHE_FILE = join(ROOT, 'content', 'llm-cache.json');
const PUBLIC_URL = process.env.PUBLIC_URL ?? 'https://event-t04.besafr.app';
const SAMPLE_NOW = chinaTimeToEpoch('2026-12-19', '10:00');
const shouldPolish = process.argv.includes('--polish');

function seededRandom(seed) {
  let state = seed;
  return (max) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % max;
  };
}

function fileCache() {
  const entries = JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
  return {
    get: (key) => entries[key],
    set: (key, value) => {
      entries[key] = value;
      writeFileSync(CACHE_FILE, `${JSON.stringify(entries, null, 1)}\n`);
    },
  };
}

function copyMarkdown(event, checks) {
  const parts = [['wechat', '公众号长文 · WeChat article'], ['social', '朋友圈短文 · Social post'], ['sms', '短信 · SMS']];
  const lines = [`# 宣传文案 · Promo copy — ${event.plan.input.theme}`, '', `来源 Source: ${event.copy.source === 'ai' ? 'AI 润色导语和朋友圈（Grok，已过检查），其余为模板 · AI-polished intro and social post (Grok, checked); the rest is template' : '模板 · template'}`, ''];
  for (const lang of ['zh', 'en']) {
    lines.push(`## ${lang === 'zh' ? '中文' : 'English'}`, '');
    for (const [part, title] of parts) {
      const check = checks[lang][part];
      lines.push(`### ${title}`, '', `检查 Checks: ${check.length}${check.limit ? `/${check.limit}` : ''} 字符 chars · 禁用词 banned words ${check.banned.length} · 来路不明的数字 unsourced numbers ${check.unknownNumbers.length}`, '', '```text', event.copy[lang][part], '```', '');
    }
  }
  return lines.join('\n');
}

function reminderLog(event) {
  const names = new Map(event.registrations.map((item) => [item.id, item.name]));
  const rows = event.outbox.map((item) => {
    const name = names.get(item.registrationId);
    const text = name ? item.text.split(name).join(maskName(name)) : item.text;
    return `| ${dateTimeText(item.sentAt).zh} | ${item.kind} | ${item.to} | ${text.replace(/\|/g, '/')} |`;
  });
  const counts = event.outbox.reduce((total, item) => ({ ...total, [item.kind]: (total[item.kind] ?? 0) + 1 }), {});
  return [
    `# 提醒发送记录 · Reminder delivery log — ${event.plan.input.theme}`, '',
    '由调度器按时发出（模拟短信通道）。姓名和手机号已打码；报名个人信息在活动结束 72 小时后自动删除，本记录生成于删除之前。',
    'Sent on schedule by the scheduler (simulated SMS channel). Names and numbers are masked; personal data is deleted 72 h after the event, and this log was produced before that.', '',
    `合计 Total: ${event.outbox.length} · ${Object.entries(counts).map(([kind, count]) => `${kind} ${count}`).join(' · ')}`, '',
    '| 发送时间 Sent | 类型 Kind | 收件人 To | 内容 Text |', '|---|---|---|---|', ...rows, '',
  ].join('\n');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const event = createEvent(SAMPLE_INPUT, { id: SAMPLE_ID, slug: SAMPLE_SLUG, now: SAMPLE_NOW, publicUrl: PUBLIC_URL, kind: 'sample' });
  const random = seededRandom(24);
  if (shouldPolish || isLlmAvailable()) {
    event.copy = await polishCopy(event, { cache: fileCache(), chat: chatJson });
  }
  const checks = copyChecks(event, event.copy);
  seedSignups(event, SAMPLE_NOW, { random });
  EXTRA_PEOPLE.forEach(([name, partySize], index) => register(event, { name, phone: `1390000${2000 + index}`, partySize, hasConsent: true, lang: /[a-z]/i.test(name) ? 'en' : 'zh' }, SAMPLE_NOW + index * 3_600_000, { random }));
  cancel(event, event.registrations[1].code, SAMPLE_NOW + 6 * 3_600_000);
  for (const action of ['t24', 't2', 'start']) moveClock(event, action, SAMPLE_NOW);
  seedEventDay(event, SAMPLE_NOW);
  moveClock(event, 'end', SAMPLE_NOW);
  const before = organiserSnapshot(event, SAMPLE_NOW);
  writeFileSync(join(OUT, 'reminder-log.md'), reminderLog(event));
  moveClock(event, 'purge', SAMPLE_NOW);
  const summary = computeSummary(event, eventNow(event, SAMPLE_NOW));

  const planZh = await buildPlanPdf(event, 'zh', SAMPLE_NOW);
  const planEn = await buildPlanPdf(event, 'en', SAMPLE_NOW);
  const poster = await buildPoster(event);
  const posterCheck = await verifyPoster(event, poster);
  const summaryZh = await buildSummaryPdf(event, summary, 'zh');
  const summaryEn = await buildSummaryPdf(event, summary, 'en');
  writeFileSync(join(OUT, 'plan.pdf'), planZh.bytes);
  writeFileSync(join(OUT, 'plan-en.pdf'), planEn.bytes);
  writeFileSync(join(OUT, 'poster-A3-bleed.pdf'), poster.bytes);
  writeFileSync(join(OUT, 'poster.png'), posterCheck.sharePng);
  writeFileSync(join(OUT, 'summary.pdf'), summaryZh.bytes);
  writeFileSync(join(OUT, 'summary-en.pdf'), summaryEn.bytes);
  writeFileSync(join(OUT, 'copy.md'), copyMarkdown(event, checks));
  const result = {
    planChecks: (({ passed, total }) => `${passed}/${total}`)(planChecks(event.plan, SAMPLE_NOW)),
    planPages: planZh.pages,
    posterChecks: `${posterCheck.passed}/${posterCheck.total}`,
    qr: posterCheck.decodedUrl,
    summaryPages: [summaryZh.pages, summaryEn.pages],
    seats: before.stats.confirmedSeats,
    peakWaitlist: before.stats.peakWaitlist,
    promoted: before.stats.promotedParties,
    sent: before.stats.sentByKind,
    attendance: `${summary.attendancePercent}%`,
    rating: summary.feedback.average,
    personalAfterPurge: organiserSnapshot(event, SAMPLE_NOW).personalRecords,
    copySource: event.copy.source,
  };
  writeFileSync(join(OUT, 'result.json'), `${JSON.stringify(result, null, 1)}\n`);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

await main();
