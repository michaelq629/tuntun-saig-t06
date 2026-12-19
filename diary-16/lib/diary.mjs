import { PERSONAS, personaPrompt } from './personas.mjs';
import { enforceLine, lineFollowsStyle } from './style-spec.mjs';
import { checkLine as styleCheck } from './style-check.mjs';
import { checkDiary, keyFacts } from './facts.mjs';
import { cast as castOf } from './negotiate.mjs';
import { storyText } from './story.mjs';
import { PLACES, FOODS } from './world.mjs';
import { askJson, keyOf, FAST } from './llm.mjs';

const DIARY_VERSION = 'd4';

function segments(log) {
  const ev = log.events; const segs = []; let cur = null;
  const start = (kind, e) => { cur = { kind, ids: [e.id], first: e }; segs.push(cur); };
  for (const e of ev) {
    const d = e.data || {};
    if (e.type === 'say' || e.type === 'task') { if (!cur || cur.kind !== 'open') start('open', e); else cur.ids.push(e.id); continue; }
    if (e.type === 'ask') { start('ask', e); continue; }
    if (e.type === 'filter' || (e.type === 'ask_owner' && d.who !== 'me') || (e.type === 'owner_reply' && d.who !== 'me' && d.kind === 'accept_job')) { cur.ids.push(e.id); continue; }
    if (e.type === 'decline' && e.actor !== 'me' && (d.reasons || [])[0]?.code === 'busy') { cur.ids.push(e.id); cur.kind = 'filtered'; continue; }
    if (e.type === 'counter' && d.why === 'owner_no') { cur.ids.push(e.id); continue; }
    if (e.type === 'counter' && d.why === 'no_meet') { cur.ids.push(e.id); continue; }
    if (e.type === 'counter' || (e.type === 'accept' && cur.kind === 'ask')) { cur.ids.push(e.id); continue; }
    if (e.type === 'accept') { cur.ids.push(e.id); continue; }
    if (e.type === 'ask_owner' && d.who === 'me' && d.kind === 'spend') { if (cur.kind !== 'spend') start('spend', e); else cur.ids.push(e.id); continue; }
    if (e.type === 'ask_owner' && d.who === 'me' && d.kind === 'meet') { start('meet', e); continue; }
    if (e.type === 'owner_reply' || e.type === 'ask_owner') { cur.ids.push(e.id); continue; }
    if (e.type === 'decline' || e.type === 'end_try') { cur.ids.push(e.id); if (e.type === 'end_try') cur.failed = true; continue; }
    if (e.type === 'deal') { start('deal', e); continue; }
    if (e.type === 'freeze') { cur.ids.push(e.id); continue; }
    if (e.type === 'deliver') { start('deliver', e); continue; }
    if (e.type === 'release' || e.type === 'dispute') { cur.ids.push(e.id); continue; }
    if (e.type === 'end') { if (d.outcome === 'failed') start('failed', e); else cur.ids.push(e.id); continue; }
    cur.ids.push(e.id);
  }
  return segs;
}

const P = (k, l) => PLACES[k]?.[l] || k;
const Fd = (k, l) => FOODS[k]?.[l] || k;
function segFacts(seg, log) {
  const by = Object.fromEntries(log.events.map((e) => [e.id, e]));
  const es = seg.ids.map((i) => by[i]);
  return { es, at: seg.first.at, task: log.events.find((e) => e.type === 'task').data };
}

function bargain(es, cast, l) {
  const out = [];
  const T = (id) => cast[id]?.tuntun[l] ?? id;
  for (const e of es) {
    const d = e.data; const who = e.actor === 'me' ? (l === 'zh' ? '我' : 'I') : T(e.actor);
    if (e.type === 'ask') out.push(l === 'zh' ? `我去问${T(d.to)}，开价¥${d.fee}` : `I asked ${T(d.to)}, offering ¥${d.fee}`);
    if (e.type === 'counter' && !d.why) out.push(l === 'zh' ? `${who}${e.actor === 'me' ? '还到' : '说要'}¥${d.fee}、${d.time}在${P(d.place, l)}` : `${who} ${e.actor === 'me' ? 'countered with' : 'asked for'} ¥${d.fee}, ${P(d.place, l)} at ${d.time}`);
    if (e.type === 'accept' && !d.mode) out.push(l === 'zh' ? `${who}答应了¥${d.fee}` : `${who} agreed to ¥${d.fee}`);
  }
  return out.join(l === 'zh' ? '，' : '; ');
}

const FLAVOR = {
  yuanqi: {
    zh: { open: '今天也是元气满满的一天！', end: (t) => `${t}！`, emo: ['✨', '🍜', '💪', '🎉', '🏃', '🐷'], close: '嘿嘿，明天也包在我身上！🐷✨', fail: '呜呜，超级可惜！🐷' },
    en: { open: 'Another super energetic day! ', end: (t) => `${t}!`, emo: ['✨', '🍜', '💪', '🎉', '🏃', '🐷'], close: 'Hehe, leave tomorrow to me too! 🐷✨', fail: 'Aww, super close! 🐷' },
  },
  gaoleng: {
    zh: { open: '行吧，记一下。', end: (t) => `${t}。`, emo: [], close: '就这。凑合的一天。', fail: '呵，白跑一趟。' },
    en: { open: 'Fine, noting it down. ', end: (t) => `${t}.`, emo: [], close: 'That\'s it. A passable day.', fail: 'Heh. Wasted trip.' },
  },
  wenrou: {
    zh: { open: '嗯…今天想跟你说说带饭的事呢。', end: (t) => `${t}呢。`, emo: ['🌱', '🍵', '🌙', '🙂', '🌸'], close: '慢慢来，明天也会是好天气吧 🌙', fail: '没关系的，明天再试试吧 🌱' },
    en: { open: 'Mm… let me tell you about lunch today. ', end: (t) => `${t}.`, emo: ['🌱', '🍵', '🌙', '🙂', '🌸'], close: 'Take your time, tomorrow will be nice too 🌙', fail: 'It\'s okay, let\'s try again tomorrow 🌱' },
  },
};

export function templateDiary(log, sc) {
  const cast = castOf(sc);
  const persona = cast.me.persona;
  const segs = segments(log);
  const entries = [];
  segs.forEach((seg, i) => {
    const out = { refs: seg.ids, at: seg.first.at };
    for (const l of ['zh', 'en']) {
      const F = FLAVOR[persona][l];
      const { es, task } = segFacts(seg, log);
      const T = (id) => cast[id]?.tuntun[l] ?? id;
      const O = (id) => cast[id]?.owner[l] ?? id;
      const em = F.emo.length ? ` ${F.emo[i % F.emo.length]}` : '';
      let t = '';
      const zh = l === 'zh';
      switch (seg.kind) {
        case 'open': t = zh ? `${F.open}你让我帮忙带一份${Fd(task.food, l)}，${task.deadline}前送到${P(task.place, l)}，跑腿费最多¥${task.maxFee}` : `${F.open}You asked me for ${Fd(task.food, l)} at ${P(task.place, l)} by ${task.deadline}, fee up to ¥${task.maxFee}`; break;
        case 'filtered': { const ask = es.find((e) => e.type === 'ask'); const dec = es.find((e) => e.type === 'decline'); const h = ask.data.to;
          t = zh ? `我先问了${O(h)}的豚豚${T(h)}，开价¥${ask.data.fee}，可${O(h)}${dec.data.reasons[0].freeFrom}以后才有空，${T(h)}就没去打扰${O(h)}` : `I first asked ${O(h)}'s Tuntun ${T(h)} with ¥${ask.data.fee}, but ${O(h)} is only free after ${dec.data.reasons[0].freeFrom}, so ${T(h)} didn't bother ${O(h)}`; break; }
        case 'ask': { const ask = es.find((e) => e.type === 'ask'); const h = ask.data.to;
          const b = bargain(es, cast, l);
          const fl = es.find((e) => e.type === 'decline');
          t = zh ? `${b}${zh ? '，' : ''}${O(h)}也点头接了这单${fl ? `，不过${T(h)}说¥${fl.data.reasons[0].minFee ?? fl.data.reasons[0].maxFee}是底线` : ''}` : `${b}; ${O(h)} agreed to take the job${fl ? `, but ${T(h)} said ¥${fl.data.reasons[0].minFee ?? fl.data.reasons[0].maxFee} was the floor` : ''}`;
          if (!zh) t = t.charAt(0).toUpperCase() + t.slice(1);
          break; }
        case 'spend': {
          const parts = [];
          for (const e of es) {
            if (e.type === 'ask_owner') parts.push(zh ? `我问你：饭钱¥${e.data.foodPrice}加跑腿费¥${e.data.fee}，一共¥${e.data.total}，从钱包付行不行` : `I asked you: food ¥${e.data.foodPrice} + fee ¥${e.data.fee} = ¥${e.data.total}, OK`);
            if (e.type === 'owner_reply') parts.push(e.data.decision === 'yes' ? (zh ? '你点了同意' : 'you said yes') : (zh ? '你说太贵，没同意' : 'you said no, too pricey'));
            if (e.type === 'counter') parts.push(zh ? `我就回去找${T(e.data.to)}，讲到¥${e.data.fee}` : `so I went back to ${T(e.data.to)} and got it to ¥${e.data.fee}`);
            if (e.type === 'accept') parts.push(zh ? `${T(e.actor)}答应了` : `${T(e.actor)} agreed`);
            if (e.type === 'decline') parts.push(zh ? `${T(e.actor)}说¥${e.data.reasons[0].minFee}是最低了` : `${T(e.actor)} said ¥${e.data.reasons[0].minFee} was the lowest`);
            if (e.type === 'end_try') parts.push(zh ? '这位就没谈成' : 'so no deal with this one');
          }
          t = parts.join(zh ? '，' : ', '); if (!zh) t = t.charAt(0).toUpperCase() + t.slice(1); break; }
        case 'meet': {
          const q = es.find((e) => e.type === 'ask_owner' && e.data.who === 'me'); const r = es.find((e) => e.type === 'owner_reply' && e.data.who === 'me');
          const yes = r?.data.decision === 'yes';
          const drop = es.find((e) => e.type === 'accept' && e.data.mode === 'drop');
          t = zh ? `我问你要不要${q.data.time}在${P(q.data.place, l)}当面交接，${yes ? '你同意见面' : `你不想见面，我就请对方${q.data.time}前直接放在${P(q.data.place, l)}，跑腿费还是¥${drop?.data.fee}${drop ? `，${T(drop.actor)}答应了` : ''}`}`
            : `I asked if you'd meet at ${P(q.data.place, l)} at ${q.data.time}; ${yes ? 'you agreed to meet' : `you said no meeting, so I asked them to leave it at ${P(q.data.place, l)} by ${q.data.time}, still ¥${drop?.data.fee}${drop ? `, and ${T(drop.actor)} agreed` : ''}`}`;
          break; }
        case 'deal': { const d = es.find((e) => e.type === 'deal').data; const fz = es.find((e) => e.type === 'freeze');
          t = zh ? `成交：${O(d.helper)}帮忙，跑腿费¥${d.fee}，加饭钱一共¥${d.total}，${d.time}${d.mode === 'drop' ? '前放在' : '在'}${P(d.place, l)}${fz ? `，我先把¥${fz.data.amount}冻结着，还没给对方` : ''}`
            : `It was a deal: ${O(d.helper)} would help, ¥${d.fee} fee, ¥${d.total} with the food, ${d.mode === 'drop' ? 'left at' : 'at'} ${P(d.place, l)} ${d.mode === 'drop' ? 'by' : 'at'} ${d.time}${fz ? `; I froze the ¥${fz.data.amount} first, not paid yet` : ''}`;
          break; }
        case 'deliver': { const dl = es.find((e) => e.type === 'deliver'); const rl = es.find((e) => e.type === 'release'); const r = es.find((e) => e.type === 'owner_reply');
          t = zh ? `${dl.data.time}${T(dl.actor)}说饭${dl.data.mode === 'drop' ? '放在' : '送到'}${P(dl.data.place, l)}了${r?.data.decision === 'yes' ? '，你确认收到' : r ? '，你说没收到' : ''}${rl ? `，我就把¥${rl.data.amount}给了${O(rl.data.to)}` : '，钱先冻结着，等人工处理'}`
            : `At ${dl.data.time} ${T(dl.actor)} said the food was ${dl.data.mode === 'drop' ? 'left at' : 'delivered to'} ${P(dl.data.place, l)}${r?.data.decision === 'yes' ? ', you confirmed you got it' : r ? ', you said not received' : ''}${rl ? `, so I released ¥${rl.data.amount} to ${O(rl.data.to)}` : ', so the money stays frozen for a human to check'}`;
          break; }
        case 'failed': t = zh ? `今天没谈成，一分钱都没花，${F.fail}` : `No deal today and no money spent. ${F.fail}`; break;
        default: t = '';
      }
      out[l] = seg.kind === 'failed' ? t : F.end(t) + em;
      if (persona === 'wenrou' && l === 'zh' && seg.kind !== 'failed') out[l] = out[l].replace(/呢。( ?\S*)$/, '呢$1').replace(/呢$/, '呢');
    }
    entries.push(out);
  });
  const deal = log.events.find((e) => e.type === 'deal');
  const F = FLAVOR[persona];
  const title = deal
    ? { zh: { yuanqi: `冲鸭！${Fd(deal.data.food, 'zh')}到手啦`, gaoleng: `${Fd(deal.data.food, 'zh')}，搞定。`, wenrou: `嗯…今天的${Fd(deal.data.food, 'zh')}` }[persona], en: { yuanqi: `Let's go! ${Fd(deal.data.food, 'en')} secured!`, gaoleng: `${Fd(deal.data.food, 'en')}. Done.`, wenrou: `Mm… today's ${Fd(deal.data.food, 'en')}` }[persona] }
    : { zh: { yuanqi: '呜呜，今天没约到饭！', gaoleng: '呵，没谈成。', wenrou: '嗯…今天没找到人呢' }[persona], en: { yuanqi: 'Aww, no food today!', gaoleng: 'Heh. No deal.', wenrou: 'Mm… no one today' }[persona] };
  return { persona, title, entries, ending: { zh: F.zh.close, en: F.en.close, refs: [] }, src: 'tpl' };
}

function feedback(rz, re, styleBad) {
  const f = [];
  for (const m of rz.missing) f.push(`漏了事件 ${m.ev} 的${{ fee: '金额', amount: '金额', time: '时间', place: '地点', food: '饭菜', person: '人名', decision: '主人的决定（同意/不同意）' }[m.k]}“${m.v}”`);
  for (const w of rz.wrong.concat(re.wrong)) f.push(`段落${w.where}里“${w.what}”记错了（${w.why}）`);
  for (const w of rz.invented.concat(re.invented)) f.push(`段落${w.where}里“${w.what}”是记录里没有的（${w.why}），删掉`);
  for (const m of re.missing) f.push(`英文漏了 ${m.ev} 的“${m.v}”`);
  for (const s of styleBad) f.push(`段落${s.where}口吻不对：${s.why}`);
  return f.join('\n');
}
const DIARY_PIECES = (d) => [...d.entries.map((x, i) => ({ x, where: i, kind: 'diary' })), { x: d.ending, where: 'end', kind: 'diary' }, { x: d.title, where: 'title', kind: 'title' }];

function styleProblems(d, spec) {
  const bad = [];
  for (const { x, where, kind } of DIARY_PIECES(d)) {
    if (!x?.zh) continue;
    const r = styleCheck(x.zh, spec, { kind: 'diary' });
    const zhOk = lineFollowsStyle(x.zh, spec, { kind });
    const enOk = lineFollowsStyle(x.en || '', spec, { lang: 'en', kind });
    if (!zhOk || !enOk) bad.push({ where, why: [r.emojiOk ? '' : '表情不对', kind !== 'title' && !r.mustOk ? `缺${spec.mustHaveDesc.zh}` : '', kind !== 'title' && !r.catchOk ? '没带口头禅' : '', ...r.bannedHits.map((b) => `用了禁用的“${b.match}”`), enOk ? '' : '英文不合说话习惯'].filter(Boolean).join('、') || '口吻不对' });
  }
  return bad;
}

const JARGON = {
  zh: [[/通过了(?:筛查|筛选|检查)?/g, '时间地点都合适'], [/(?:按[^，。]{0,6}的?(?:预设)?规则)?先?筛(?:查|选)?了?一下/g, '先看了看'], [/筛查|筛选/g, '看了看'], [/任务卡/g, '要办的事'], [/预设的?规则|规则/g, '安排'], [/事件/g, '事情'], [/（模拟）/g, '']],
  en: [[/\bscreened\b/gi, 'checked'], [/\bpassed the (?:rules|check|screening)\b/gi, 'was free'], [/\btask card\b/gi, 'errand'], [/\bpreset rules\b/gi, 'plans'], [/\s*\(simulated\)/gi, '']],
};
export const plainWords = (text, lang = 'zh') => JARGON[lang].reduce((t, [re, to]) => t.replace(re, to), String(text || ''));

function polish(d, spec) {
  const piece = (x, kind) => (x ? { ...x, zh: enforceLine(plainWords(x.zh, 'zh'), spec, { kind }), en: enforceLine(plainWords(x.en, 'en'), spec, { lang: 'en', kind }) } : x);
  return { ...d, title: piece(d.title, 'title'), ending: piece(d.ending, 'diary'), entries: d.entries.map((e) => piece(e, 'diary')) };
}

export function diaryHeadline(log, sc) {
  const cast = castOf(sc);
  const ev = log.events;
  const task = ev.find((e) => e.type === 'task').data;
  const deal = ev.find((e) => e.type === 'deal')?.data;
  const dl = ev.find((e) => e.type === 'deliver')?.data;
  const food = { zh: Fd(task.food, 'zh'), en: Fd(task.food, 'en') };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  if (!deal || !dl) return { kind: 'none', zh: `今天没找到人帮你带${food.zh}，一分钱都没花`, en: `No one could bring your ${food.en} today, and no money was spent` };
  const who = cast[deal.helper].owner;
  const drop = deal.mode === 'drop';
  const place = { zh: P(deal.place, 'zh'), en: P(deal.place, 'en') };
  if (log.outcome === 'disputed') return { kind: 'disputed', zh: `${food.zh}${drop ? '放在' : '送到'}了${place.zh}，可你说没收到：¥${deal.total} 先冻结着，等人工处理`, en: `${cap(food.en)} was ${drop ? 'left at' : 'delivered to'} ${place.en}, but you said you didn't get it: the ¥${deal.total} stays frozen until a person checks` };
  const saved = task.maxFee - deal.fee;
  return {
    kind: 'done',
    zh: `${food.zh}到手：${who.zh} ${dl.time} ${drop ? '放在' : '送到'}${place.zh}，一共 ¥${deal.total}（跑腿费 ¥${deal.fee}${saved > 0 ? `，比你定的上限省了 ¥${saved}` : ''}）`,
    en: `${cap(food.en)}, sorted: ${who.en} ${drop ? 'left it at' : 'brought it to'} ${place.en} at ${dl.time}, ¥${deal.total} in all (¥${deal.fee} fee${saved > 0 ? `, ¥${saved} under your limit` : ''})`,
  };
}

export function verifyDiary(d, log, sc, spec) {
  const cast = castOf(sc);
  const withHeadline = { ...d, headline: d.headline || diaryHeadline(log, sc) };
  const zh = checkDiary(withHeadline, log, cast, 'zh');
  const en = checkDiary(withHeadline, log, cast, 'en');
  const style = styleProblems(d, spec || PERSONAS[cast.me.persona]);
  return { ok: zh.ok && en.ok && style.length === 0, zh, en, style };
}

const MAX_DIARY_REGENERATIONS = 2;
const DIARY_BUDGET_MS = 40000;

export async function makeDiary(log, sc, opts = {}) {
  const cast = castOf(sc);
  const persona = cast.me.persona;
  const spec = opts.meSpec || PERSONAS[persona];
  const headline = diaryHeadline(log, sc);
  const attempts = [];
  const summary = (src, v, extra = {}) => ({ src, ok: v.ok, covered: v.zh.covered, keyTotal: v.zh.keyTotal, wrong: v.zh.wrong.length + v.en.wrong.length, invented: v.zh.invented.length + v.en.invented.length, style: v.style.length, ...extra });
  if (opts.llm !== false && log.outcome !== 'pending') {
    const started = Date.now();
    const segs = segments(log);
    const sys = `${personaPrompt(spec)}\n\n你是“${cast.me.tuntun.zh}”（英文名 ${cast.me.tuntun.en}），主人是${cast.me.owner.zh}（${cast.me.owner.en}）。现在写今天的“豚豚日记”给主人看：用第一人称“我”，对主人说“你”，按时间顺序讲清楚你今天替主人和别的豚豚商量带饭的全过程。日记里的口吻同样遵守上面的说话规格（口头禅、表情、结尾的标点或语气词、禁用说法），每段可以比聊天长。\n\n硬规则（会被代码逐条核对，错一个就退回重写）：\n1. 只能用“事件记录”里出现过的数字、时间、地点、人名、饭菜，一个都不能编；数字用阿拉伯数字，时间写成 12:15 格式，钱一律写成 ¥5 这种格式（豚豚钱包里的演示余额），不说“积分”。\n2. 必须写到：主人的原始需求（饭菜、截止时间、地点、跑腿费上限）；问过的每个同学（对方没空的要写几点以后才有空）；每一次开价和还价的金额；主人每一次同意或不同意（不同意要写出“不同意/嫌贵/不想见面”）；最终成交的跑腿费、一共多少钱、时间、地点、帮忙的同学；钱包里先冻结的钱；送到的时间；最后付给对方的钱。\n3. 每段在 refs 里列出它讲到的全部事件编号（连续的一段）。\n4. 像真的日记：有你的小感受，按建议分段写 4–7 段，每段 1–3 句、不超过 80 个字。不要写每件事发生在几点几分（卡片左边会自动显示每段的时刻），正文里只写“约定的时间”：截止时间、见面/放下的时间、送到的时间。不要写“任务卡”“筛查”“筛选”“规则”“通过”“事件”“模拟”这类系统用语，用大白话。\n5. 英文版（en）是同一篇日记的自然英文，事实完全一致，地点和饭菜用给出的英文名，钱写成 ¥5，不要写 screened / rules / task card / event 这类词。\n6. ending 是一两句你此刻的心情，用你的口吻，不含任何数字。\n只输出 JSON：{"title":{"zh":"…","en":"…"},"entries":[{"refs":["e1","e2"],"zh":"…","en":"…"}],"ending":{"zh":"…","en":"…"}}`;
    const names = Object.values(cast).map((c) => `${c.owner.zh}=${c.owner.en}，豚豚${c.tuntun.zh}=${c.tuntun.en}`).join('；');
    const places = [...new Set(log.events.flatMap((e) => [e.data?.place, e.data?.from]).filter(Boolean))].map((k) => `${P(k, 'zh')}=${P(k, 'en')}`).join('；');
    const food = log.events.find((e) => e.type === 'task').data.food;
    const user = `事件记录（每行：编号 时间 事情）：\n${storyText(log, cast, 'zh')}\n\n英文对照：${names}；${places}；${Fd(food, 'zh')}=${Fd(food, 'en')}\n建议分段（每段的事件编号）：\n${segs.map((x) => x.ids.join(',')).join('\n')}`;
    let msgs = user;
    for (let i = 0; i <= MAX_DIARY_REGENERATIONS && Date.now() - started < DIARY_BUDGET_MS; i++) {
      const src = i ? `llm-retry${i > 1 ? i : ''}` : 'llm';
      try {
        const key = keyOf('diary', DIARY_VERSION, persona, spec.custom ? spec.key : '', log.events.map((e) => [e.actor, e.type, e.data]), i, msgs.length);
        const r = await askJson({ system: sys, user: msgs, model: opts.model || FAST, cacheKey: key, noCache: opts.noCache, timeoutMs: opts.timeoutMs || 60000, temperature: 0.7, maxTokens: 3000 });
        const raw = { persona, title: r.data.title, entries: (r.data.entries || []).map((x) => ({ refs: x.refs || [], zh: String(x.zh || ''), en: String(x.en || ''), at: log.events.find((e) => e.id === (x.refs || [])[0])?.at })), ending: { ...(r.data.ending || {}), refs: [] }, src };
        const d = { ...polish(raw, spec), headline };
        const v = verifyDiary(d, log, sc, spec);
        attempts.push(summary(src, v, { ms: r.ms, cached: r.cached, issues: [...v.zh.wrong, ...v.zh.invented, ...v.en.wrong, ...v.en.invented].slice(0, 6).map((w) => ({ where: w.where, what: w.what, why: w.why, text: String(w.text).slice(0, 160) })).concat(v.zh.missing.slice(0, 3).map((m) => ({ missing: `${m.ev}:${m.k}:${m.v}` }))) }));
        if (v.ok) return { diary: d, check: v, attempts };
        msgs = `${user}\n\n你上一版有这些问题，请改正后重新输出完整 JSON：\n${feedback(v.zh, v.en, v.style)}`;
      } catch (e) { attempts.push({ src, ok: false, error: String(e.message || e) }); break; }
    }
  }
  const d = { ...polish(templateDiary(log, sc), spec), headline };
  const v = verifyDiary(d, log, sc, spec);
  attempts.push(summary('tpl', v));
  return { diary: d, check: v, attempts };
}

export function receipt(log, sc) {
  const cast = castOf(sc);
  const deal = log.events.find((e) => e.type === 'deal')?.data;
  const ev = log.events;
  return {
    outcome: log.outcome,
    food: ev.find((e) => e.type === 'task').data.food,
    deal: deal ? { ...deal, helperOwner: cast[deal.helper].owner, helperTuntun: cast[deal.helper].tuntun, helperPersona: cast[deal.helper].persona } : null,
    asked: ev.filter((e) => e.type === 'ask').length,
    rounds: ev.filter((e) => e.type === 'counter' || e.type === 'accept').length,
    ownerAsks: ev.filter((e) => e.type === 'ask_owner' && e.data.who === 'me').length,
    ownerYes: ev.filter((e) => e.type === 'owner_reply' && e.data.who === 'me' && e.data.decision === 'yes').length,
    ownerNo: ev.filter((e) => e.type === 'owner_reply' && e.data.who === 'me' && e.data.decision === 'no').length,
    keyFacts: keyFacts(log, cast).length,
    start: ev[0].at, end: ev[ev.length - 1].at, date: log.date,
  };
}
