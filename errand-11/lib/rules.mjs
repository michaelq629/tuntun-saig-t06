import { walkMin, queueMin, detourMin, hhmm, parseHHMM } from './campus.mjs';

export const NEARBY = { maxDetour: 15, maxContacts: 8 };
export const COUNTER_GAP = 3;
export const CAP_PTS = 50;

export const REASONS = {
  OFFLINE: { zh: '不在线', en: 'offline' },
  SELF: { zh: '是发单人自己', en: 'is the requester' },
  CATEGORY: { zh: '主人设了不接这类单', en: 'owner does not take this kind of errand' },
  QUOTA: { zh: '今天帮的单数已到上限', en: 'daily errand limit reached' },
  BUSY: { zh: '这段时间主人没空', en: 'owner is busy at that time' },
  TOO_FAR: { zh: '路程超过主人愿意走的分钟数', en: 'walk is longer than the owner allows' },
  LATE: { zh: '赶不上截止时间', en: 'cannot make the deadline' },
  FEE_LOW: { zh: '跑腿费低于主人设的最低价', en: 'fee is below the owner\'s minimum' },
  OWNER_DECLINED: { zh: '主人说不接', en: 'owner said no' },
  OWNER_TIMEOUT: { zh: '主人没回复', en: 'owner did not reply' },
  FILLED: { zh: '已经找到别人了', en: 'someone else was chosen' },
  TERMS_CHANGED: { zh: '条件和主人同意的不一样', en: 'terms differ from what the owner agreed' },
  CANCELLED: { zh: '发单人取消了', en: 'requester cancelled' },
};

export function isFree(free, fromMin, toMin) {
  return free.some(([a, b]) => parseHHMM(a) <= fromMin && toMin <= parseHHMM(b));
}

export function nearby(classmates, task, requesterId) {
  return classmates
    .filter((c) => c.id !== requesterId && c.online)
    .map((c) => ({ c, d: detourMin(c.building, task.pickup, task.dropoff) }))
    .filter((x) => x.d <= NEARBY.maxDetour)
    .sort((a, b) => a.d - b.d || a.c.id.localeCompare(b.c.id))
    .slice(0, NEARBY.maxContacts)
    .map((x) => x.c.id);
}

export function eta(c, task, nowMin) {
  const toPick = walkMin(c.building, task.pickup);
  const q = queueMin(task.pickup, nowMin + toPick);
  const toDrop = walkMin(task.pickup, task.dropoff);
  const total = toPick + q + toDrop + 1;
  return { min: nowMin + total, total, toPick, queue: q, toDrop };
}

export function screen(c, task, nowMin) {
  const r = c.rules;
  const d = detourMin(c.building, task.pickup, task.dropoff);
  const e = eta(c, task, nowMin);
  const base = { detour: d, eta: e.min, etaParts: e };
  const no = (code, zh, en) => ({ ...base, pass: false, code, why: { zh, en } });
  if (!c.online) return no('OFFLINE', '不在线', 'offline');
  if (!r.cats.includes(task.category)) return no('CATEGORY', `主人只接：${r.cats.map((x) => CAT[x].zh).join('、')}`, `Owner only takes: ${r.cats.map((x) => CAT[x].en).join(', ')}`);
  if (r.doneToday >= r.perDay) return no('QUOTA', `今天已帮 ${r.doneToday} 单，主人设了每天最多 ${r.perDay} 单`, `Already did ${r.doneToday} today; owner's limit is ${r.perDay} a day`);
  if (!isFree(r.free, nowMin, Math.min(e.min, task.deadlineMin))) return no('BUSY', `主人 ${hhmm(nowMin)}–${hhmm(task.deadlineMin)} 没空（有空：${r.free.map((s) => s.join('–')).join('、')}）`, `Owner is busy ${hhmm(nowMin)}–${hhmm(task.deadlineMin)} (free: ${r.free.map((s) => s.join('–')).join(', ')})`);
  if (d > r.maxWalk) return no('TOO_FAR', `要走 ${d} 分钟，主人最多走 ${r.maxWalk} 分钟`, `${d} min walk; owner allows ${r.maxWalk} min`);
  if (e.min > task.deadlineMin) return no('LATE', `最快 ${hhmm(e.min)} 到，晚于 ${hhmm(task.deadlineMin)}`, `Earliest ${hhmm(e.min)}, after ${hhmm(task.deadlineMin)}`);
  if (task.fee < r.minFee) {
    const gap = r.minFee - task.fee;
    if (r.counter && gap <= COUNTER_GAP && r.minFee <= CAP_PTS) return { ...base, pass: true, code: 'COUNTER', counterFee: r.minFee, why: { zh: `跑腿费 ${task.fee} 比主人最低价 ${r.minFee} 少 ${gap}，可以问主人要不要“加价接”`, en: `Fee ${task.fee} is ${gap} under the owner's minimum ${r.minFee}; may ask the owner to counter` } };
    return no('FEE_LOW', `跑腿费 ${task.fee}，主人最低 ${r.minFee}`, `Fee ${task.fee}; owner's minimum is ${r.minFee}`);
  }
  return { ...base, pass: true, code: 'PASS', why: { zh: `顺路 ${d} 分钟、有空、价格合适，预计 ${hhmm(e.min)} 到`, en: `${d} min on the way, free, fee OK; ETA ${hhmm(e.min)}` } };
}

export const CAT = {
  food: { zh: '带饭', en: 'food' }, drink: { zh: '奶茶饮料', en: 'drinks' }, parcel: { zh: '快递', en: 'parcels' }, shop: { zh: '便利店代买', en: 'mart runs' },
};

export function rankOffers(offers) {
  return [...offers].sort((a, b) => a.terms.fee - b.terms.fee || a.meetMin - b.meetMin || (b.rating ?? 0) - (a.rating ?? 0) || a.from.localeCompare(b.from));
}

export const minOfDay = (ms) => Math.floor(((ms + 8 * 3600e3) % 86400e3) / 60e3);
