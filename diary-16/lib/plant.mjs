import { verifyDiary } from './diary.mjs';
import { PLACES, FOODS } from './world.mjs';
import { derivedNumbers } from './facts.mjs';

const FIRST_INVENTED_NUMBER = 7;
const clone = (x) => JSON.parse(JSON.stringify(x));
const idxWith = (d, re) => d.entries.findIndex((e) => re.test(e.zh));
const amountRe = (n) => new RegExp(`[¥￥]\\s?${n}(?!\\d)|(?<!\\d)${n}\\s?(?:元|块)`);
function swapAmount(d, i, from, to) {
  if (i < 0) return false;
  const e = d.entries[i]; const next = e.zh.replace(amountRe(from), `¥${to}`);
  if (next === e.zh) return false;
  e.zh = next; return true;
}

export function plantErrors(diary, log, sc) {
  const deal = log.events.find((e) => e.type === 'deal')?.data;
  const task = log.events.find((e) => e.type === 'task').data;
  const nums = new Set(log.events.flatMap((e) => Object.values(e.data || {}).filter((v) => typeof v === 'number')));
  const der = derivedNumbers(log);
  let freshN = FIRST_INVENTED_NUMBER; while (nums.has(freshN) || der.has(freshN)) freshN++;
  const otherPlace = Object.keys(PLACES).find((k) => !log.events.some((e) => e.data?.place === k || e.data?.from === k));
  const otherFood = Object.keys(FOODS).find((k) => k !== task.food);
  const cases = [];
  const add = (id, zh, en, mutate) => {
    const d = clone(diary);
    let applied = false;
    try { applied = mutate(d) !== false; } catch { applied = false; }
    if (!applied) return;
    const v = verifyDiary(d, log, sc);
    const z = v.zh;
    cases.push({ id, zh, en, caught: !v.ok, missing: z.missing.length, wrong: z.wrong.length, invented: z.invented.length, first: (z.wrong[0] || z.invented[0] || z.missing[0]) ? JSON.stringify(z.wrong[0] || z.invented[0] || { missing: z.missing[0] }) : '' });
  };
  const rep = (d, i, from, to) => { if (i < 0 || !d.entries[i].zh.includes(from)) return false; d.entries[i].zh = d.entries[i].zh.replace(from, to); return true; };

  if (deal) {
    add('fee', `把成交跑腿费 ¥${deal.fee} 改成 ¥${deal.fee + 2}`, `Change the deal fee ¥${deal.fee} → ¥${deal.fee + 2}`, (d) => swapAmount(d, idxWith(d, /成交|谈好|谈妥|搞定/), deal.fee, deal.fee + 2));
    add('total', `把总价 ¥${deal.total} 改成 ¥${deal.total + 1}`, `Change the total ¥${deal.total} → ¥${deal.total + 1}`, (d) => swapAmount(d, d.entries.findIndex((e) => amountRe(deal.total).test(e.zh)), deal.total, deal.total + 1));
    const t2 = `${deal.time.slice(0, 3)}${String((Number(deal.time.slice(3)) + 10) % 60).padStart(2, '0')}`;
    add('time', `把约定时间 ${deal.time} 改成 ${t2}`, `Change the meeting time ${deal.time} → ${t2}`, (d) => { const i = d.entries.findIndex((e) => e.zh.includes(deal.time)); return rep(d, i, deal.time, t2); });
    add('place', `把交接地点换成${PLACES[otherPlace].zh}`, `Swap the hand-off place for ${PLACES[otherPlace].en}`, (d) => { const i = d.entries.findIndex((e) => e.zh.includes(PLACES[deal.place].zh)); return rep(d, i, PLACES[deal.place].zh, PLACES[otherPlace].zh); });
    add('release', '把付给对方的钱改成 ¥0', 'Change the amount paid out to ¥0', (d) => { const i = d.entries.length - 1; const all = [...d.entries[i].zh.matchAll(new RegExp(amountRe(deal.total).source, 'g'))]; const m = all[all.length - 1]; if (!m) return false; const e = d.entries[i]; e.zh = e.zh.slice(0, m.index) + '¥0' + e.zh.slice(m.index + m[0].length); return true; });
  }
  add('food', `把${FOODS[task.food].zh}换成${FOODS[otherFood].zh}`, `Swap ${FOODS[task.food].en} for ${FOODS[otherFood].en}`, (d) => { const i = d.entries.findIndex((e) => e.zh.includes(FOODS[task.food].zh)); return rep(d, i, FOODS[task.food].zh, FOODS[otherFood].zh); });
  add('newplace', '编一个地点“北门奶茶店”', 'Invent a place: "North Gate tea shop"', (d) => { d.entries[0].zh += '路过北门奶茶店。'; });
  add('newperson', '编一个同学“王同学”', 'Invent a classmate "Wang"', (d) => { d.entries[Math.min(1, d.entries.length - 1)].zh += '王同学也想帮忙。'; });
  add('newnumber', `编一个数：“多给了 ¥${freshN}小费”`, `Invent a number: "tipped ¥${freshN}"`, (d) => { d.entries[d.entries.length - 1].zh += `还多给了¥${freshN}小费。`; });
  add('money', '把人民币 ¥ 换成美元 $', 'Swap ¥ for US dollars $', (d) => { const i = d.entries.findIndex((e) => /[¥￥]\s?\d/.test(e.zh)); if (i < 0) return false; d.entries[i].zh = d.entries[i].zh.replace(/[¥￥]\s?(\d+)/, '$$$1'); });
  add('flip', '把主人的“同意”改成“拒绝”', 'Flip the owner\'s "yes" into "refused"', (d) => {
    const yes = log.events.find((e) => e.type === 'owner_reply' && e.data.who === 'me' && e.data.decision === 'yes' && e.data.kind === 'spend');
    if (!yes) return false;
    const i = d.entries.findIndex((e) => e.refs.includes(yes.id) && /同意|点头|答应|批准|确认/.test(e.zh));
    if (i < 0) return false;
    d.entries[i].zh = d.entries[i].zh.replace(/同意|点头|答应|批准|确认/g, '拒绝').replace(/没拒绝|不拒绝/g, '拒绝');
  });
  add('drop', '删掉讨价还价那一段', 'Delete the bargaining paragraph', (d) => { const i = d.entries.findIndex((e) => (e.refs || []).some((r) => log.events.find((x) => x.id === r)?.type === 'counter')); if (i < 0) return false; d.entries.splice(i, 1); });
  return { total: cases.length, caught: cases.filter((c) => c.caught).length, cases };
}
