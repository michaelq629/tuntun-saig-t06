import { register } from './signup.mjs';
import { addFeedback } from './events.mjs';
import { HOUR_MS, MINUTE_MS } from './china-time.mjs';

export const SAMPLE_ID = 'sample';
export const SAMPLE_SLUG = 'lhp-walk';
export const SAMPLE_INPUT = {
  theme: '黎黄陂路老建筑城市漫步 + 手绘明信片工作坊',
  date: '2027-01-16',
  time: '14:00',
  capacity: 30,
  budget: 6000,
  venue: '墨以文化·黎黄陂路小院（示例场地）',
  organiser: '江岸区墨以文化',
};

const PEOPLE = [
  ['林晓', 1], ['陈一舟', 2], ['王可', 1], ['周雨桐', 1], ['刘子墨', 2], ['黄思远', 1], ['吴悠', 1], ['赵乐', 2],
  ['孙亦然', 1], ['郑小满', 1], ['何晴', 2], ['许诺', 1], ['韩冬', 1], ['冯一苇', 1], ['曹青', 2], ['彭语', 1],
  ['蒋乐乐', 1], ['谢安', 1], ['潘多', 2], ['杜若', 1], ['袁野', 1], ['邓佳', 1],
];
export const EXTRA_PEOPLE = [['Lena', 2], ['马骁', 2], ['宋词', 1], ['叶舟', 2]];
const SEED_SPACING_MS = 6.5 * HOUR_MS;
const NO_SHOW_EVERY = 7;

export const SAMPLE_FEEDBACK = [
  { rating: 5, comment: '巴公房子那段讲得很细，原来是茶商盖的公寓，以前路过从没注意过。' },
  { rating: 5, comment: '明信片画完直接寄给了外地的朋友，很有意义。' },
  { rating: 4, comment: '提醒短信很及时，集合点写得清楚，一下就找到了。' },
  { rating: 5, comment: '小团人少，讲解员能回答每个人的问题。' },
  { rating: 4, comment: '' },
  { rating: 5, comment: '带孩子来的，孩子对东正教堂特别感兴趣。' },
  { rating: 3, comment: '步行段有点赶，希望每个点能多停几分钟。' },
  { rating: 5, comment: '' },
  { rating: 4, comment: '画材很好用，就是桌子有点挤。' },
];

const ACTUAL_FACTORS = { refreshments: 0.95, materials: 0.94, contingency: 0.25 };

export function fakePhone(index) {
  return `1390000${String(1000 + index).slice(-4)}`;
}

export function seedSignups(event, now, { random } = {}) {
  PEOPLE.forEach(([name, partySize], index) => {
    const at = now - (PEOPLE.length - index) * SEED_SPACING_MS;
    register(event, { name, phone: fakePhone(index), partySize, hasConsent: true, lang: 'zh' }, at, random ? { random } : {});
  });
}

export function seedEventDay(event, realNow) {
  const confirmed = event.registrations.filter((item) => item.status === 'confirmed');
  confirmed.forEach((item, index) => {
    if (index % NO_SHOW_EVERY !== NO_SHOW_EVERY - 1 && !item.checkedInAt) item.checkedInAt = event.plan.startAt + (index % 20) * MINUTE_MS;
  });
  if (event.feedback.length === 0) for (const item of SAMPLE_FEEDBACK) addFeedback(event, item, realNow);
  if (Object.keys(event.actuals).length === 0) {
    event.actuals = Object.fromEntries(event.plan.budget.lines.map((line) => [line.id, Math.round(line.amount * (ACTUAL_FACTORS[line.id] ?? 1))]));
  }
  return { checkedIn: confirmed.filter((item) => item.checkedInAt).length, feedback: event.feedback.length };
}
