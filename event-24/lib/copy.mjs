import { createHash } from 'node:crypto';
import { clockText, shortDateText, dateTimeText } from './china-time.mjs';
import { RED_LINE } from './privacy.mjs';
import { RETENTION_HOURS } from './plan.mjs';
import { BRAND } from './messages.mjs';

export const LIMITS = { sms: { zh: 70, en: 160 }, social: { zh: 140, en: 280 }, intro: { zh: 160, en: 700 } };
export const BANNED_WORDS = {
  zh: ['最佳', '最好', '最美', '最大', '最强', '最高', '最低', '最新', '最先', '最受欢迎', '最具', '第一', '唯一', '首个', '首家', '首选', '顶级', '极致', '绝对', '万能', '史上', '国家级', '世界级', '全网', '独家', '百分百', '100%'],
  en: ['best', 'no.1', 'number one', 'ultimate', 'world-class', 'guaranteed', 'unbeatable', '100%'],
};

const chars = (value) => [...String(value)].length;

export function signupLink(event) {
  return `${event.publicUrl}/s/${event.slug}`;
}

function shortLink(event) {
  return signupLink(event).replace(/^https?:\/\//, '');
}

function guestTimeline(plan) {
  return plan.timeline.filter((block) => !block.isStaffOnly);
}

function routeNames(plan, lang) {
  return plan.route?.isLocal ? plan.route.stops.map((stop) => (lang === 'en' ? stop.nameEn : stop.nameZh)) : [];
}

export function templateIntro(plan, lang) {
  const day = shortDateText(plan.startAt)[lang];
  const time = clockText(plan.startAt);
  const stops = routeNames(plan, lang);
  if (lang === 'en') {
    const walk = stops.length ? ` Starting at ${stops[0]}, we walk past ${stops.slice(1).join(', ')}, hearing where each building came from.` : '';
    const make = plan.formats.includes('workshop') ? ' Then we sit down and make something of our own to take home.' : '';
    const talk = plan.formats.includes('talk') ? ' A guest shares the story behind the theme, with time for your questions.' : '';
    return `${day} ${time}: ${plan.input.organiser} invites you to "${plan.input.theme}".${talk}${walk}${make} ${plan.input.capacity} places; when full, a waitlist opens automatically.`;
  }
  const walk = stops.length ? `从${stops[0]}出发，走过${stops.slice(1).join('、')}，听讲解员讲每栋楼的来历。` : '';
  const make = plan.formats.includes('workshop') ? '然后坐下来，动手做一件自己的作品带回家。' : '';
  const talk = plan.formats.includes('talk') ? '嘉宾讲讲这个主题背后的故事，留足时间给你提问。' : '';
  return `${day} ${time}，${plan.input.organiser}邀你参加「${plan.input.theme}」。${talk}${walk}${make}名额 ${plan.input.capacity} 人，报满自动进入候补。`;
}

function socialVariants(plan, lang) {
  const day = shortDateText(plan.startAt)[lang];
  const time = clockText(plan.startAt);
  const [first, second] = plan.highlights;
  const meet = plan.meetingPoint[lang].replace(/[（(].*[）)]$/, '');
  if (lang === 'en') {
    return [
      `"${plan.input.theme}" · ${day} ${time} · meet at ${meet}. ${first.en}; ${second.en}. ${plan.input.capacity} places.`,
      `"${plan.input.theme}" · ${day} ${time} · meet at ${meet}. ${first.en}. ${plan.input.capacity} places.`,
      `"${plan.input.theme}" · ${day} ${time}. ${plan.input.capacity} places.`,
    ];
  }
  return [
    `「${plan.input.theme}」${day} ${time}，${meet}集合。${first.zh}；${second.zh}。限 ${plan.input.capacity} 人。`,
    `「${plan.input.theme}」${day} ${time}，${meet}集合。${first.zh}。限 ${plan.input.capacity} 人。`,
    `「${plan.input.theme}」${day} ${time}，限 ${plan.input.capacity} 人。`,
  ];
}

function templateSocial(event, lang) {
  const suffix = ` ${lang === 'en' ? 'Sign up:' : '报名：'}${shortLink(event)}`;
  const variants = socialVariants(event.plan, lang).map((variant) => variant + suffix);
  return variants.find((variant) => chars(variant) <= LIMITS.social[lang]) ?? variants[variants.length - 1];
}

export function buildSms(event, lang) {
  const plan = event.plan;
  const day = shortDateText(plan.startAt)[lang];
  const time = clockText(plan.startAt);
  const link = shortLink(event);
  const build = (theme) => (lang === 'en'
    ? `${BRAND.en}${theme}, ${day} ${time}, ${plan.input.capacity} places. Sign up: ${link}`
    : `${BRAND.zh}${theme}，${day}${time}，限${plan.input.capacity}人，报名：${link}`);
  const theme = plan.input.theme;
  if (chars(build(theme)) <= LIMITS.sms[lang]) return build(theme);
  const room = LIMITS.sms[lang] - chars(build('')) - 1;
  return build(`${[...theme].slice(0, Math.max(4, room)).join('')}…`);
}

function wechatArticle(event, lang, intro) {
  const plan = event.plan;
  const when = dateTimeText(plan.startAt)[lang];
  const deadline = dateTimeText(plan.signupDeadlineAt)[lang];
  const timeline = guestTimeline(plan).map((block) => `- ${clockText(block.startAt)}–${clockText(block.endAt)} ${block.title[lang]}`);
  const stories = plan.route?.isLocal ? plan.route.stops.map((stop) => `- ${lang === 'en' ? stop.nameEn : stop.nameZh}: ${stop.facts[0][lang]} (${stop.facts[0].source.publisher})`) : [];
  if (lang === 'en') {
    return [
      `# ${plan.input.theme}`, '', intro, '',
      '## Details', `- When: ${when}–${clockText(plan.endAt)}`, `- Meet: ${plan.meetingPoint.en}`, `- Venue: ${plan.input.venue}`, `- Places: ${plan.input.capacity}`, `- Sign-up closes: ${deadline}`, '',
      '## What happens', ...timeline, '',
      ...(stories.length ? ['## Stories on the route', ...stories, ''] : []),
      '## How to sign up', `Scan the QR code on the poster or open ${signupLink(event)}. Enter a name and phone number and you get a confirmation code straight away. We remind you 24 hours and 2 hours before.`, '',
      `> ${RED_LINE.en}`,
    ].join('\n');
  }
  return [
    `# ${plan.input.theme}`, '', intro, '',
    '## 活动信息', `- 时间：${when}–${clockText(plan.endAt)}`, `- 集合：${plan.meetingPoint.zh}`, `- 地点：${plan.input.venue}`, `- 名额：${plan.input.capacity} 人`, `- 报名截止：${deadline}`, '',
    '## 流程', ...timeline, '',
    ...(stories.length ? ['## 路线上的故事', ...stories, ''] : []),
    '## 怎么报名', `扫海报上的二维码，或打开 ${signupLink(event)}，填称呼和手机号即可，提交后马上拿到确认码；活动前 24 小时和 2 小时会自动提醒你。`, '',
    `> ${RED_LINE.zh}`,
  ].join('\n');
}

function factSheet(event) {
  const plan = event.plan;
  const lines = [
    `theme: ${plan.input.theme}`, `organiser: ${plan.input.organiser}`, `date: ${dateTimeText(plan.startAt).zh} / ${dateTimeText(plan.startAt).en}`,
    `ends: ${clockText(plan.endAt)}`, `meeting point: ${plan.meetingPoint.zh} / ${plan.meetingPoint.en}`, `venue: ${plan.input.venue}`,
    `capacity: ${plan.input.capacity}`, `sign-up closes: ${dateTimeText(plan.signupDeadlineAt).zh} / ${dateTimeText(plan.signupDeadlineAt).en}`,
    `reminders: 24 hours and 2 hours before`, `sign-up data deleted ${RETENTION_HOURS} hours after the event`, `formats: ${plan.formatNames.map((name) => `${name.zh}/${name.en}`).join(', ')}`,
    ...plan.highlights.map((item) => `highlight: ${item.zh} / ${item.en}`),
    ...guestTimeline(plan).map((block) => `timeline: ${clockText(block.startAt)}-${clockText(block.endAt)} ${block.title.zh}/${block.title.en}`),
  ];
  if (plan.route?.isLocal) for (const stop of plan.route.stops) for (const fact of stop.facts) lines.push(`fact: ${fact.zh} / ${fact.en}`);
  return lines.join('\n');
}

export function numbersIn(value) {
  return String(value).match(/\d+(?:[.:]\d+)?/g) ?? [];
}

export function checkText(value, lang, { limit, facts = null, mustInclude = [] }) {
  const lower = String(value).toLowerCase();
  const banned = BANNED_WORDS[lang].filter((word) => lower.includes(word.toLowerCase()));
  const length = chars(value);
  const unknownNumbers = facts === null ? [] : numbersIn(value).filter((number) => !facts.includes(number));
  const missing = mustInclude.filter((part) => !String(value).includes(part));
  return { length, limit, isWithinLimit: limit === null || length <= limit, banned, unknownNumbers, missing, isOk: banned.length === 0 && unknownNumbers.length === 0 && missing.length === 0 && (limit === null || length <= limit) };
}

export function buildTemplateCopy(event) {
  const copy = { source: 'template', polishedAt: null, notes: [] };
  for (const lang of ['zh', 'en']) {
    const intro = templateIntro(event.plan, lang);
    copy[lang] = { intro, wechat: wechatArticle(event, lang, intro), social: templateSocial(event, lang), sms: buildSms(event, lang) };
  }
  return copy;
}

export function copyChecks(event, copy) {
  const facts = factSheet(event) + signupLink(event);
  const result = {};
  for (const lang of ['zh', 'en']) {
    result[lang] = {
      wechat: checkText(copy[lang].wechat, lang, { limit: null, facts, mustInclude: [signupLink(event), RED_LINE[lang]] }),
      social: checkText(copy[lang].social, lang, { limit: LIMITS.social[lang], facts, mustInclude: [shortLink(event)] }),
      sms: checkText(copy[lang].sms, lang, { limit: LIMITS.sms[lang], facts, mustInclude: [shortLink(event)] }),
    };
  }
  return result;
}

function polishPrompt(event) {
  return [
    { role: 'system', content: 'You write warm, concrete promotional copy for small community culture events in Wuhan. Output JSON only.' },
    { role: 'user', content: [
      'Rewrite two pieces of copy for this event, in Simplified Chinese and in English.',
      'Rules: use ONLY the facts below; do not add any number, date, price, name or claim that is not in the facts; no absolute or superlative advertising words (最, 第一, 唯一, 顶级, best, No.1, ultimate); no emoji; no links.',
      `intro_zh: one paragraph ≤ ${LIMITS.intro.zh} Chinese characters. intro_en: ≤ 90 words.`,
      `social_zh: a WeChat Moments post ≤ 100 characters. social_en: ≤ 200 characters.`,
      'Return {"intro_zh": "", "intro_en": "", "social_zh": "", "social_en": ""}.',
      '', 'FACTS:', factSheet(event),
    ].join('\n') },
  ];
}

export function cacheKey(messages) {
  return createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0, 24);
}

export async function polishCopy(event, { cache, chat }) {
  const messages = polishPrompt(event);
  const key = cacheKey(messages);
  let answer = cache.get(key);
  const isCached = Boolean(answer);
  if (!answer) {
    answer = await chat(messages);
    cache.set(key, answer);
  }
  const facts = factSheet(event);
  const copy = buildTemplateCopy(event);
  const notes = [];
  for (const lang of ['zh', 'en']) {
    const intro = String(answer[`intro_${lang}`] ?? '').trim();
    const introCheck = checkText(intro, lang, { limit: LIMITS.intro[lang], facts });
    if (intro && introCheck.isOk) {
      copy[lang].intro = intro;
      copy[lang].wechat = wechatArticle(event, lang, intro);
    } else notes.push({ lang, part: 'intro', banned: introCheck.banned, unknownNumbers: introCheck.unknownNumbers, isTooLong: !introCheck.isWithinLimit });
    const social = `${String(answer[`social_${lang}`] ?? '').trim()} ${lang === 'en' ? 'Sign up:' : '报名：'}${shortLink(event)}`;
    const socialCheck = checkText(social, lang, { limit: LIMITS.social[lang], facts: facts + signupLink(event) });
    if (answer[`social_${lang}`] && socialCheck.isOk) copy[lang].social = social;
    else notes.push({ lang, part: 'social', banned: socialCheck.banned, unknownNumbers: socialCheck.unknownNumbers, isTooLong: !socialCheck.isWithinLimit });
  }
  return { ...copy, source: 'ai', isCached, cacheKey: key, polishedAt: Date.now(), notes };
}
