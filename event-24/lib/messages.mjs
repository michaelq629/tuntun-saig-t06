import { clockText, shortDateText, dateTimeText } from './china-time.mjs';

export const BRAND = { zh: '【墨以文化】', en: '[Moyi Culture] ' };

function context(event, registration) {
  const plan = event.plan;
  const lang = registration.lang === 'en' ? 'en' : 'zh';
  return {
    lang,
    name: registration.name,
    code: registration.code,
    theme: plan.input.theme,
    day: shortDateText(plan.startAt)[lang],
    time: clockText(plan.startAt),
    meeting: plan.meetingPoint[lang],
    link: `${event.publicUrl}/s/${event.slug}`,
    feedback: `${event.publicUrl}/s/${event.slug}?feedback=1`,
    purge: dateTimeText(plan.purgeAt)[lang],
    rain: rainLine(event, lang),
  };
}

function rainLine(event, lang) {
  if (!event.plan.rainPlan) return '';
  if (event.isRainPlanOn) return lang === 'en' ? `Rain forecast: ${event.plan.rainPlan.action.en} ` : `明天有雨，启用雨天方案：${event.plan.rainPlan.action.zh}`;
  return lang === 'en' ? 'Weather looks fine; we follow the normal route. ' : '天气预报正常，按原路线进行。';
}

const TEMPLATES = {
  confirm: {
    zh: (c) => `${c.name}，你已报名「${c.theme}」：${c.day} ${c.time}，在${c.meeting}集合。确认码 ${c.code}。活动前 24 小时和 2 小时会再提醒你；来不了请在报名页取消，名额会让给候补：${c.link}`,
    en: (c) => `${c.name}, you're booked for "${c.theme}": ${c.day} ${c.time}, meet at ${c.meeting}. Code ${c.code}. We'll remind you 24 h and 2 h before; if you can't come, cancel here so a waitlisted person gets the seat: ${c.link}`,
  },
  waitlist: {
    zh: (c) => `${c.name}，「${c.theme}」名额已满，你在候补第 ${c.position} 位，确认码 ${c.code}。有人取消会按顺序递补并马上通知你。`,
    en: (c) => `${c.name}, "${c.theme}" is full; you're number ${c.position} on the waitlist (code ${c.code}). If someone cancels we'll move you up in order and tell you straight away.`,
  },
  promoted: {
    zh: (c) => `${c.name}，有人取消，你已从候补转为正式报名「${c.theme}」：${c.day} ${c.time}，在${c.meeting}集合。确认码 ${c.code}。`,
    en: (c) => `${c.name}, a seat opened up: you're now booked for "${c.theme}", ${c.day} ${c.time}, meet at ${c.meeting}. Code ${c.code}.`,
  },
  t24: {
    zh: (c) => `明天 ${c.time}「${c.theme}」，在${c.meeting}集合。${c.rain}签到出示确认码 ${c.code}。来不了请取消：${c.link}`,
    en: (c) => `Tomorrow ${c.time}: "${c.theme}", meet at ${c.meeting}. ${c.rain}Show code ${c.code} at check-in. Can't come? Cancel: ${c.link}`,
  },
  t2: {
    zh: (c) => `还有 2 小时：${c.time} 在${c.meeting}签到，出示确认码 ${c.code}。`,
    en: (c) => `2 hours to go: check in at ${c.meeting} at ${c.time} with code ${c.code}.`,
  },
  thanks: {
    zh: (c) => `谢谢参加「${c.theme}」！花 1 分钟留个反馈：${c.feedback}。你的报名信息将在 ${c.purge} 自动删除。`,
    en: (c) => `Thanks for joining "${c.theme}"! One-minute feedback: ${c.feedback}. Your sign-up details will be deleted automatically on ${c.purge}.`,
  },
  cancelled: {
    zh: (c) => `已为你取消「${c.theme}」的报名，名额已让给候补。谢谢告知！`,
    en: (c) => `Your booking for "${c.theme}" is cancelled and the seat has gone to the waitlist. Thanks for letting us know!`,
  },
};

export const MESSAGE_KINDS = Object.keys(TEMPLATES);

export function renderMessage(kind, event, registration, extra = {}) {
  const values = { ...context(event, registration), ...extra };
  return `${BRAND[values.lang]}${TEMPLATES[kind][values.lang](values)}`;
}
