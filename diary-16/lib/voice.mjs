import { PERSONAS, personaPrompt } from './personas.mjs';
import { enforceLine, lineFollowsStyle } from './style-spec.mjs';
import { checkLine as styleCheck } from './style-check.mjs';
import { checkLine as factCheck } from './facts.mjs';
import { FOODS, PLACES } from './world.mjs';
import { cast as castOf } from './negotiate.mjs';
import { storyText } from './story.mjs';
import { askJson, cacheGet, cacheSet, keyOf } from './llm.mjs';

const VOICE_VERSION = 'v6';
const SPEECH = new Set(['task', 'ask', 'counter', 'accept', 'decline', 'ask_owner', 'deal', 'deliver', 'end_try', 'end']);

function speechEvents(log) {
  return log.events.filter((e) => {
    if (!SPEECH.has(e.type)) return false;
    if (e.type === 'ask_owner' && e.data.who !== 'me') return false;
    if (e.type === 'end' && e.data.outcome !== 'failed') return false;
    return true;
  });
}
const speakerOf = (e) => (e.actor === 'sys' ? 'me' : e.actor);

function vars(e, log, cast, lang) {
  const L = (o) => (o ? o[lang] : '');
  const task = log.events.find((x) => x.type === 'task').data;
  const d = e.data || {};
  const sp = speakerOf(e);
  const otherId = sp === 'me' ? (d.to || log.events.filter((x) => x.seq < e.seq && x.data?.to?.startsWith?.('h')).pop()?.data.to || 'h0') : 'me';
  const helperId = sp === 'me' ? otherId : sp;
  const minFee = (d.reasons || []).find((r) => r.code === 'floor')?.minFee;
  return {
    food: L(FOODS[d.food || task.food]), from: L(PLACES[d.from || task.from]), place: L(PLACES[d.place || task.place]),
    time: d.time || task.deadline, deadline: task.deadline, fee: d.fee, maxFee: task.maxFee, total: d.total, foodPrice: d.foodPrice ?? FOODS[task.food].price,
    other: L(cast[otherId]?.tuntun), owner: L(cast.me.owner), helperOwner: L(cast[helperId]?.owner),
    freeFrom: (d.reasons || []).find((r) => r.code === 'busy')?.freeFrom, minFee, why: d.why, mode: d.mode,
    reason: (d.reasons || [])[0]?.code,
  };
}

const T = {
  yuanqi: {
    zh: {
      task: (v) => `收到！${v.food}，${v.deadline}前送到${v.place}，跑腿费最多¥${v.maxFee}，包在我身上！💪✨`,
      ask: (v) => `嘿嘿，${v.other}你好呀！能从${v.from}帮忙带一份${v.food}吗？${v.time}前送到${v.place}，跑腿费¥${v.fee}，超级感谢！🍜`,
      counter_h: (v) => `冲鸭！我可以带！不过跑腿费要¥${v.fee}，${v.time}送到${v.place}，行不行！🏃`,
      counter_me: (v) => `嘿嘿，¥${v.fee}好不好！${v.time}在${v.place}，超级顺路的！💪`,
      counter_owner_no: (v) => `我家主人说有点贵！¥${v.fee}可以吗？${v.time}还是${v.place}，超级拜托！🐷`,
      counter_no_meet: (v) => `主人今天不方便见面！${v.time}前放在${v.place}就好，¥${v.fee}不变，超级感谢！✨`,
      accept: (v) => `耶！就¥${v.fee}，${v.time}在${v.place}，说定了！🎉`,
      accept_drop: (v) => `耶！${v.time}前放在${v.place}，¥${v.fee}，没问题！🎉`,
      decline_busy: (v) => `呜呜，我家主人${v.freeFrom}以后才有空，这单接不了，超级抱歉！🐷`,
      decline_floor: (v) => `嘿嘿，¥${v.minFee}已经是最低了，再低就接不了！🐷`,
      decline_no_deal: (v) => `嘿嘿，超过主人的上限¥${v.maxFee}了，这次先不麻烦你！🐷`,
      ask_spend: (v) => `主人主人！${v.food}¥${v.foodPrice}加跑腿费¥${v.fee}，一共¥${v.total}，同意的话我就成交！冲鸭！✨`,
      ask_meet: (v) => `超级关键！${v.time}在${v.place}当面交接，你可以去吗！🏃`,
      ask_receive: (v) => `${v.other}说饭送到了！你拿到了吗？拿到了我就把¥${v.total}给它！嘿嘿！🍜`,
      deal: (v) => `耶！成交！跑腿费¥${v.fee}，一共¥${v.total}，${v.time}在${v.place}！🎉`,
      deal_drop: (v) => `耶！成交！跑腿费¥${v.fee}，一共¥${v.total}，${v.time}前放在${v.place}！🎉`,
      deliver: (v) => `冲鸭！${v.time}${v.food}已经送到${v.place}了！热乎乎的！🍜✨`,
      deliver_drop: (v) => `冲鸭！${v.time}${v.food}已经放在${v.place}了！快去拿！🍜✨`,
      end_try: () => `嘿嘿，这位没谈成，我马上找下一位！超级快！💪`,
      end: () => `呜呜，今天超级不巧，没找到人带饭，一分钱都没花！🐷`,
    },
    en: {
      task: (v) => `Got it! ${v.food} at ${v.place} by ${v.deadline}, fee up to ¥${v.maxFee}. Leave it to me! 💪✨`,
      ask: (v) => `Hehe, hi ${v.other}! Could you grab ${v.food} from ${v.from}? ${v.place} by ${v.time}, ¥${v.fee} fee. Super thanks! 🍜`,
      counter_h: (v) => `Let's go! I can do it! But the fee is ¥${v.fee}, ${v.place} at ${v.time}. Okay?! 🏃`,
      counter_me: (v) => `Hehe, how about ¥${v.fee}! ${v.time} at ${v.place}, super on your way! 💪`,
      counter_owner_no: (v) => `My owner says it's a bit pricey! Could it be ¥${v.fee}? Still ${v.time} at ${v.place}, pretty please! 🐷`,
      counter_no_meet: (v) => `My owner can't meet today! Just leave it at ${v.place} by ${v.time}, still ¥${v.fee}. Super thanks! ✨`,
      accept: (v) => `Yay! ¥${v.fee}, ${v.time} at ${v.place}. Deal! 🎉`,
      accept_drop: (v) => `Yay! Left at ${v.place} by ${v.time}, ¥${v.fee}, no problem! 🎉`,
      decline_busy: (v) => `Aww, my owner is only free after ${v.freeFrom}, can't take this one. Super sorry! 🐷`,
      decline_floor: (v) => `Hehe, ¥${v.minFee} is already my lowest! 🐷`,
      decline_no_deal: (v) => `Hehe, that's over my owner's ¥${v.maxFee} limit, maybe next time! 🐷`,
      ask_spend: (v) => `Boss! ${v.food} ¥${v.foodPrice} + ¥${v.fee} fee = ¥${v.total}. Say yes and I'll close the deal! ✨`,
      ask_meet: (v) => `Super important! Hand-off at ${v.place} at ${v.time}. Can you be there?! 🏃`,
      ask_receive: (v) => `${v.other} says the food is here! Got it? Then I'll send the ¥${v.total}! 🍜`,
      deal: (v) => `Yay! Deal! ¥${v.fee} fee, ¥${v.total} total, ${v.time} at ${v.place}! 🎉`,
      deal_drop: (v) => `Yay! Deal! ¥${v.fee} fee, ¥${v.total} total, left at ${v.place} by ${v.time}! 🎉`,
      deliver: (v) => `Let's go! ${v.food} delivered to ${v.place} at ${v.time}! Still hot! 🍜✨`,
      deliver_drop: (v) => `Let's go! ${v.food} left at ${v.place} at ${v.time}! Go grab it! 🍜✨`,
      end_try: () => `Hehe, no deal with this one, finding the next! 💪`,
      end: () => `Aww, no luck today, nobody could bring food, and no money spent! 🐷`,
    },
  },
  gaoleng: {
    zh: {
      task: (v) => `行吧。${v.food}，${v.deadline}前，${v.place}，最多¥${v.maxFee}。`,
      ask: (v) => `别磨叽。${v.from}带份${v.food}，¥${v.fee}，${v.time}前送${v.place}。`,
      counter_h: (v) => `¥${v.fee}，${v.time}到${v.place}。就这价。`,
      counter_me: (v) => `呵，¥${v.fee}，${v.time}，${v.place}。`,
      counter_owner_no: (v) => `主人嫌贵。¥${v.fee}，凑合一下？${v.time}，${v.place}。`,
      counter_no_meet: (v) => `别磨叽。不见面，${v.time}前放${v.place}，¥${v.fee}。`,
      accept: (v) => `行吧。¥${v.fee}，${v.time}，${v.place}。`,
      accept_drop: (v) => `行吧。${v.time}前放${v.place}，¥${v.fee}。`,
      decline_busy: (v) => `呵，主人${v.freeFrom}后才有空。接不了。`,
      decline_floor: (v) => `¥${v.minFee}是底线。就这。`,
      decline_no_deal: (v) => `呵，超出上限¥${v.maxFee}。算了。`,
      ask_spend: (v) => `行吧。饭¥${v.foodPrice}，跑腿¥${v.fee}，共¥${v.total}。批不批？`,
      ask_meet: (v) => `别磨叽。${v.time}，${v.place}，当面拿。去不去？`,
      ask_receive: (v) => `行吧，饭到了。收到就放¥${v.total}？`,
      deal: (v) => `行吧，成交。跑腿¥${v.fee}，共¥${v.total}，${v.time}，${v.place}。`,
      deal_drop: (v) => `行吧，成交。跑腿¥${v.fee}，共¥${v.total}，${v.time}前放${v.place}。`,
      deliver: (v) => `${v.time}到了。${v.food}在${v.place}。凑合趁热吃。`,
      deliver_drop: (v) => `${v.time}放好了。${v.food}在${v.place}。凑合趁热吃。`,
      end_try: () => `呵，这位谈不拢。换下一个。`,
      end: () => `呵，今天没人接。钱没花。`,
    },
    en: {
      task: (v) => `Fine. ${v.food}, ${v.place}, by ${v.deadline}, max ¥${v.maxFee}.`,
      ask: (v) => `Don't dawdle. ${v.food} from ${v.from}, ¥${v.fee}, ${v.place} by ${v.time}.`,
      counter_h: (v) => `¥${v.fee}, ${v.place} at ${v.time}. That's the price.`,
      counter_me: (v) => `Heh. ¥${v.fee}, ${v.time}, ${v.place}.`,
      counter_owner_no: (v) => `Owner says too pricey. ¥${v.fee}? ${v.time}, ${v.place}.`,
      counter_no_meet: (v) => `No meeting. Leave it at ${v.place} by ${v.time}, ¥${v.fee}.`,
      accept: (v) => `Fine. ¥${v.fee}, ${v.time}, ${v.place}.`,
      accept_drop: (v) => `Fine. Left at ${v.place} by ${v.time}, ¥${v.fee}.`,
      decline_busy: (v) => `Heh. Owner's free after ${v.freeFrom}. Can't.`,
      decline_floor: (v) => `¥${v.minFee} is the floor. That's it.`,
      decline_no_deal: (v) => `Heh. Over the ¥${v.maxFee} limit. Pass.`,
      ask_spend: (v) => `Fine. Food ¥${v.foodPrice}, fee ¥${v.fee}, ¥${v.total} total. Approve?`,
      ask_meet: (v) => `${v.time}, ${v.place}, hand-off in person. Going?`,
      ask_receive: (v) => `Food's here. Release ¥${v.total} once you have it?`,
      deal: (v) => `Fine. Deal. ¥${v.fee} fee, ¥${v.total} total, ${v.time}, ${v.place}.`,
      deal_drop: (v) => `Fine. Deal. ¥${v.fee} fee, ¥${v.total} total, left at ${v.place} by ${v.time}.`,
      deliver: (v) => `${v.time}. ${v.food}, ${v.place}. Eat it hot.`,
      deliver_drop: (v) => `${v.time}. ${v.food} left at ${v.place}. Eat it hot.`,
      end_try: () => `Heh. No deal. Next.`,
      end: () => `Heh. Nobody today. No money spent.`,
    },
  },
  wenrou: {
    zh: {
      task: (v) => `嗯…想要一份${v.food}呢，${v.deadline}前送到${v.place}，跑腿费最多¥${v.maxFee}，我慢慢去问问 🌱`,
      ask: (v) => `那个…${v.other}，可以帮忙从${v.from}带一份${v.food}吗？${v.time}前送到${v.place}，跑腿费¥${v.fee}，你看呢 🙂`,
      counter_h: (v) => `嗯…我可以帮忙的，不过${v.time}才能到${v.place}呢，跑腿费¥${v.fee}可以吗 🍵`,
      counter_me: (v) => `那个…¥${v.fee}可以吗？${v.time}在${v.place}也没关系的 🌱`,
      counter_owner_no: (v) => `嗯…我家主人觉得有点贵呢，¥${v.fee}可以吗？${v.time}还是在${v.place} 🙂`,
      counter_no_meet: (v) => `那个…主人今天不太方便见面呢，${v.time}前放在${v.place}就好，¥${v.fee}不变 🌙`,
      accept: (v) => `好呀，那就¥${v.fee}，${v.time}在${v.place}，谢谢你呢 🌸`,
      accept_drop: (v) => `好呀，${v.time}前放在${v.place}，¥${v.fee}，没关系的呢 🌸`,
      decline_busy: (v) => `嗯…不好意思呢，我家主人${v.freeFrom}以后才有空，这次帮不上忙了 🌙`,
      decline_floor: (v) => `嗯…¥${v.minFee}已经是最低了呢，再低就接不了了 🍵`,
      decline_no_deal: (v) => `那个…超过主人定的¥${v.maxFee}了呢，这次就先不麻烦你了 🌱`,
      ask_spend: (v) => `那个…${v.food}¥${v.foodPrice}，加跑腿费¥${v.fee}，一共¥${v.total}，你同意的话我再答应吧 🍵`,
      ask_meet: (v) => `嗯…约在${v.time}，${v.place}当面交接，你方便吗？不方便也没关系的 🌙`,
      ask_receive: (v) => `那个…${v.other}说饭已经送到了呢，拿到了我再把¥${v.total}给它吧 🙂`,
      deal: (v) => `好呀，谈好了呢…跑腿费¥${v.fee}，一共¥${v.total}，${v.time}在${v.place} 🌸`,
      deal_drop: (v) => `好呀，谈好了呢…跑腿费¥${v.fee}，一共¥${v.total}，${v.time}前放在${v.place} 🌸`,
      deliver: (v) => `嗯…${v.time}，${v.food}已经送到${v.place}了呢，趁热吃吧 🍵`,
      deliver_drop: (v) => `嗯…${v.time}，${v.food}已经放在${v.place}了呢，趁热吃吧 🍵`,
      end_try: () => `那个…这位没谈拢呢，没关系的，我再问问别人吧 🌱`,
      end: () => `嗯…今天没找到人呢，一分钱都没花，明天再试试吧 🌙`,
    },
    en: {
      task: (v) => `Mm… ${v.food} at ${v.place} by ${v.deadline}, fee up to ¥${v.maxFee}. I'll ask around, slowly 🌱`,
      ask: (v) => `Um… ${v.other}, could you bring ${v.food} from ${v.from}? ${v.place} by ${v.time}, ¥${v.fee} fee, if that's okay 🙂`,
      counter_h: (v) => `Mm… I can help, but I can only reach ${v.place} by ${v.time}. Would ¥${v.fee} be okay 🍵`,
      counter_me: (v) => `Um… would ¥${v.fee} be okay? ${v.time} at ${v.place} is fine 🌱`,
      counter_owner_no: (v) => `Mm… my owner finds it a bit pricey. Could it be ¥${v.fee}? Still ${v.time} at ${v.place} 🙂`,
      counter_no_meet: (v) => `Um… my owner can't meet today. Could you leave it at ${v.place} by ${v.time}? Still ¥${v.fee} 🌙`,
      accept: (v) => `Sure, ¥${v.fee}, ${v.time} at ${v.place}. Thank you 🌸`,
      accept_drop: (v) => `Sure, left at ${v.place} by ${v.time}, ¥${v.fee}. It's okay 🌸`,
      decline_busy: (v) => `Mm… sorry, my owner is only free after ${v.freeFrom}, I can't help this time 🌙`,
      decline_floor: (v) => `Mm… ¥${v.minFee} is already the lowest I can go 🍵`,
      decline_no_deal: (v) => `Um… that's over my owner's ¥${v.maxFee} limit, so I won't trouble you this time 🌱`,
      ask_spend: (v) => `Um… ${v.food} ¥${v.foodPrice} plus ¥${v.fee} fee, ¥${v.total} in all. Shall I say yes 🍵`,
      ask_meet: (v) => `Mm… hand-off at ${v.place} at ${v.time}, is that okay? It's fine if not 🌙`,
      ask_receive: (v) => `Um… ${v.other} says the food is here. Once you have it I'll send the ¥${v.total} 🙂`,
      deal: (v) => `Sure, it's settled… ¥${v.fee} fee, ¥${v.total} total, ${v.time} at ${v.place} 🌸`,
      deal_drop: (v) => `Sure, it's settled… ¥${v.fee} fee, ¥${v.total} total, left at ${v.place} by ${v.time} 🌸`,
      deliver: (v) => `Mm… ${v.food} delivered to ${v.place} at ${v.time}, eat it while it's warm 🍵`,
      deliver_drop: (v) => `Mm… ${v.food} left at ${v.place} at ${v.time}, eat it while it's warm 🍵`,
      end_try: () => `Um… no deal with this one. It's okay, I'll ask someone else 🌱`,
      end: () => `Mm… no one today, and no money spent. Let's try tomorrow 🌙`,
    },
  },
};

function templateKey(e) {
  const d = e.data || {};
  switch (e.type) {
    case 'counter': return e.actor === 'me' ? (d.why === 'owner_no' ? 'counter_owner_no' : d.why === 'no_meet' ? 'counter_no_meet' : 'counter_me') : 'counter_h';
    case 'accept': return d.mode === 'drop' ? 'accept_drop' : 'accept';
    case 'decline': return `decline_${(d.reasons || [])[0]?.code === 'busy' ? 'busy' : (d.reasons || [])[0]?.code === 'floor' ? 'floor' : 'no_deal'}`;
    case 'ask_owner': return `ask_${d.kind}`;
    case 'deal': return d.mode === 'drop' ? 'deal_drop' : 'deal';
    case 'deliver': return d.mode === 'drop' ? 'deliver_drop' : 'deliver';
    default: return e.type;
  }
}
export function templateLine(e, log, cast, persona) {
  const out = {};
  for (const lang of ['zh', 'en']) out[lang] = T[persona][lang][templateKey(e)](vars(e, log, cast, lang)).replace(/ +/g, ' ');
  return out;
}

const SHORT_PLACE = { zh: { dorm3: '3号楼', dorm3_rack: '外卖架', teachA: 'A座', dorm7: '7号楼' }, en: {} };
const SHORT_FOOD = { zh: { doupi: '豆皮' }, en: {} };
const COMPACT = {
  zh: {
    task: (v) => `${v.foodShort}，${v.deadline}前，${v.placeShort}，最多¥${v.maxFee}`,
    ask: (v) => `跑腿费¥${v.fee}，能帮忙带吗`,
    counter_h: (v) => `¥${v.fee}，${v.time}，${v.placeShort}`,
    counter_me: (v) => `¥${v.fee}行吗`,
    counter_owner_no: (v) => `主人嫌贵，¥${v.fee}行吗`,
    counter_no_meet: (v) => `不见面，¥${v.fee}不变`,
    accept: (v) => `好，就¥${v.fee}`,
    accept_drop: (v) => `好，放下就行，¥${v.fee}`,
    decline_busy: (v) => `主人${v.freeFrom}后才有空`,
    decline_floor: (v) => `¥${v.minFee}是最低了`,
    decline_no_deal: () => '超出上限了，先不麻烦你',
    ask_spend: (v) => `一共¥${v.total}，付吗`,
    ask_meet: (v) => `${v.time}在${v.placeShort}见面吗`,
    ask_receive: () => '饭到了，你拿到了吗',
    deal: (v) => `成交，费¥${v.fee}，共¥${v.total}，${v.time}，${v.placeShort}`,
    deal_drop: (v) => `成交，费¥${v.fee}，共¥${v.total}，${v.time}放${v.placeShort}`,
    deliver: (v) => `${v.food}送到${v.placeShort}了`,
    deliver_drop: (v) => `${v.food}放在${v.placeShort}了`,
    end_try: () => '这位没谈成，我找下一位',
    end: () => '今天没找到人，一分钱没花',
  },
  en: {
    task: (v) => `${v.food}, ${v.place} by ${v.deadline}, fee up to ¥${v.maxFee}`,
    ask: (v) => `¥${v.fee} fee, can you bring it`,
    counter_h: (v) => `¥${v.fee}, ${v.time}, ${v.place}`,
    counter_me: (v) => `How about ¥${v.fee}`,
    counter_owner_no: (v) => `My owner says too pricey, ¥${v.fee}`,
    counter_no_meet: (v) => `No meeting, still ¥${v.fee}`,
    accept: (v) => `OK, ¥${v.fee}`,
    accept_drop: (v) => `OK, leave it there, ¥${v.fee}`,
    decline_busy: (v) => `Free only after ${v.freeFrom}`,
    decline_floor: (v) => `¥${v.minFee} is the lowest`,
    decline_no_deal: () => 'Over the limit, maybe next time',
    ask_spend: (v) => `¥${v.total} in all, pay it`,
    ask_meet: (v) => `Meet at ${v.place} at ${v.time}`,
    ask_receive: () => 'Food is here, got it',
    deal: (v) => `Deal: ¥${v.fee} fee, ¥${v.total} total, ${v.place} at ${v.time}`,
    deal_drop: (v) => `Deal: ¥${v.fee} fee, ¥${v.total} total, left at ${v.place} by ${v.time}`,
    deliver: (v) => `${v.food} delivered to ${v.place}`,
    deliver_drop: (v) => `${v.food} left at ${v.place}`,
    end_try: () => 'No deal with this one, next',
    end: () => 'No one today, no money spent',
  },
};
export function compactLine(e, log, cast) {
  const out = {};
  for (const lang of ['zh', 'en']) {
    const v = vars(e, log, cast, lang); const d = e.data || {}; const task = log.events.find((x) => x.type === 'task').data;
    const placeKey = d.place || task.place; const foodKey = d.food || task.food;
    out[lang] = COMPACT[lang][templateKey(e)]({ ...v, placeShort: SHORT_PLACE[lang][placeKey] || v.place, foodShort: SHORT_FOOD[lang][foodKey] || v.food });
  }
  return out;
}

function situation(e, log, cast) {
  const v = vars(e, log, cast, 'zh');
  const ve = vars(e, log, cast, 'en');
  const k = templateKey(e);
  const enHint = `（英文用：${[ve.food, ve.place, ve.from].filter(Boolean).join(' / ')}）`;
  const S = {
    task: `对主人说：收到了，要${v.food}，${v.deadline}前送到${v.place}，跑腿费最多¥${v.maxFee}，马上去找人。`,
    ask: `对${v.other}说：请它从${v.from}帮忙带一份${v.food}，${v.time}前送到${v.place}，跑腿费给¥${v.fee}。`,
    counter_h: `对${v.other}说：愿意帮忙，但跑腿费要¥${v.fee}，${v.time}送到${v.place}。`,
    counter_me: `对${v.other}说：跑腿费¥${v.fee}行不行，${v.time}在${v.place}也没问题。`,
    counter_owner_no: `对${v.other}说：主人嫌贵，跑腿费能不能降到¥${v.fee}，还是${v.time}在${v.place}。`,
    counter_no_meet: `对${v.other}说：主人不方便见面，请${v.time}前把饭放在${v.place}，跑腿费还是¥${v.fee}。`,
    accept: `对${v.other}说：好，就跑腿费¥${v.fee}，${v.time}在${v.place}。`,
    accept_drop: `对${v.other}说：好，${v.time}前放在${v.place}，不用见面，跑腿费¥${v.fee}。`,
    decline_busy: `对${v.other}说：自己的主人${v.freeFrom}以后才有空，这单接不了。`,
    decline_floor: `对${v.other}说：跑腿费¥${v.minFee}已经是最低，不能再降了。`,
    decline_no_deal: `对${v.other}说：超过了主人定的上限¥${v.maxFee}，这次就不麻烦它了。`,
    ask_spend: `问主人：${v.food}¥${v.foodPrice}加跑腿费¥${v.fee}，一共¥${v.total}，从钱包付行不行（等主人点同意）。`,
    ask_meet: `问主人：${v.time}在${v.place}当面交接，方便吗（等主人点同意）。`,
    ask_receive: `问主人：${v.other}说饭送到了，拿到了吗？拿到了就把冻结的¥${v.total}付给对方。`,
    deal: `告诉主人：谈好了，跑腿费¥${v.fee}，一共¥${v.total}，${v.time}在${v.place}。`,
    deal_drop: `告诉主人：谈好了，跑腿费¥${v.fee}，一共¥${v.total}，${v.time}前放在${v.place}，不用见面。`,
    deliver: `对${v.other}说：${v.food}已经送到${v.place}了。`,
    deliver_drop: `对${v.other}说：${v.food}已经放在${v.place}了。`,
    end_try: '告诉主人：这位同学没谈成，再去找下一位（不提任何数字）。',
    end: '告诉主人：今天没找到人带饭，一分钱没花（不提任何数字）。',
  };
  return `${S[k]}${enHint}`;
}

function lineKey(log, e, spec) {
  const prefix = log.events.filter((x) => x.seq <= e.seq).map((x) => [x.actor, x.type, x.data]);
  return keyOf('line', VOICE_VERSION, spec.id, spec.custom ? spec.key : '', log.scenario, log.personas || '', prefix);
}

const INSTRUCTION_LEAK = /对主人说|对方豚豚|你这就去找|你可以接受|要表达的意思|（对|（等主人/;

function judgeLine(lines, { event: e, log, cast, spec }) {
  const st = styleCheck(lines.zh, spec);
  const leaked = INSTRUCTION_LEAK.test(lines.zh);
  const enOk = lineFollowsStyle(lines.en || '', spec, { lang: 'en' });
  const fz = factCheck(lines.zh, { event: e, log, cast, lang: 'zh' });
  const fe = factCheck(lines.en || '', { event: e, log, cast, lang: 'en' });
  return { ok: st.pass && enOk && fz.ok && fe.ok && !leaked, style: st, enStyleOk: enOk, leaked, facts: fz, factsEn: fe };
}

const enforced = (l, spec) => ({ zh: enforceLine(l.zh, spec), en: enforceLine(l.en || '', spec, { lang: 'en' }) });

function settleLine(candidates, ctx) {
  let last = null;
  for (const c of candidates) {
    const line = { ...enforced(c, ctx.spec), src: c.src };
    if (judgeLine(line, ctx).ok) return line;
    last = line;
  }
  return last;
}

export async function voiceLog(log, sc, opts = {}) {
  const cast = castOf(sc);
  log = { ...log, personas: Object.values(cast).map((c) => c.persona).join(',') };
  const specFor = (sp) => (sp === 'me' && opts.meSpec ? opts.meSpec : PERSONAS[cast[sp].persona]);
  const evs = speechEvents(log);
  const out = {};
  const todo = {};
  for (const e of evs) {
    const sp = speakerOf(e); const spec = specFor(sp);
    const k = lineKey(log, e, spec);
    const hit = opts.llm === false ? null : cacheGet(k);
    if (hit?.zh) { out[e.id] = { zh: hit.zh, en: hit.en, src: hit.src || 'llm' }; continue; }
    if (opts.llm === false) continue;
    (todo[sp] ||= []).push(e);
  }
  await Promise.all(Object.entries(todo).map(async ([sp, list]) => {
    let got = {};
    try { got = await llmLines({ events: list, log, cast, speaker: sp, spec: specFor(sp), opts }); } catch { got = {}; }
    Object.assign(out, got);
  }));
  for (const e of evs) {
    const sp = speakerOf(e); const spec = specFor(sp); const ctx = { event: e, log, cast, spec };
    const tpl = { ...templateLine(e, log, cast, cast[sp].persona), src: 'tpl' };
    const compact = { ...compactLine(e, log, cast), src: 'tpl-short' };
    const line = settleLine([out[e.id], tpl, compact].filter(Boolean), ctx);
    out[e.id] = { ...line, speaker: sp, persona: cast[sp].persona, check: judgeLine(line, ctx) };
  }
  return out;
}

const MAX_REGENERATIONS = 2;

async function llmLines({ events: list, log, cast, speaker: sp, spec, opts }) {
  const me = cast[sp];
  const story = storyText(log, cast, 'zh');
  const names = Object.values(cast).map((c) => `${c.tuntun.zh}=${c.tuntun.en}（主人 ${c.owner.zh}=${c.owner.en}）`).join('；');
  const sys = `${personaPrompt(spec)}\n\n你叫“${me.tuntun.zh}”（英文名 ${me.tuntun.en}），主人是${me.owner.zh}（英文 ${me.owner.en}）。英文里人名一律用这些英文名，不要用拼音：${names}。现在你在帮主人和另一只豚豚商量带饭。\n这是聊天气泡里的一句话：用第一人称“我”直接对说话对象说（像微信聊天），不要旁白。下面每条只告诉你“要表达的意思”，请用你自己的话说出来，不要照抄（不要出现“对主人说”“对方豚豚”“开价”“还价”“你可以接受”“你这就去”这类说明用语）。称呼对方豚豚用它的名字或“你”，称呼自己的主人用“主人”或“你”（英文里叫 boss 或直接用 you，不要用 Master）。\n每句话同时给中文（zh，严格遵守上面的说话规格）和英文（en，自然的英文口语，意思一致、保持同样的性格味道、数字和时间完全一样、钱写成 ¥5 这种格式、地点用英文名）。\n只输出 JSON：{"lines":[{"id":"事件编号","zh":"…","en":"…"}]}`;
  const want = (items, extra = '') => `${extra}整段经过（仅供理解上下文，不要逐条复述）：\n${story}\n\n请按顺序写下面每一句（每句一个事件，必须说出括号前给的全部数字、时间、地点，不能多说别的数字和地点）：\n${items.map((e) => `- ${e.id}：${situation(e, log, cast)}`).join('\n')}`;
  const accept = {};
  const tryOnce = async (items, extra, src) => {
    const key = keyOf('batch', VOICE_VERSION, spec.id, spec.custom ? spec.key : '', sp, items.map((e) => lineKey(log, e, spec)), src);
    const r = await askJson({ system: sys, user: want(items, extra), cacheKey: key, timeoutMs: opts.timeoutMs || 15000, noCache: opts.noCache, temperature: 0.8 });
    const bad = [];
    for (const e of items) {
      const raw = (r.data.lines || []).find((x) => x.id === e.id);
      if (!raw?.zh) { bad.push({ e, why: '没写' }); continue; }
      const line = { ...enforced({ zh: String(raw.zh).trim(), en: String(raw.en || '').trim() }, spec), src };
      const j = judgeLine(line, { event: e, log, cast, spec });
      if (j.ok) accept[e.id] = line;
      else bad.push({ e, why: problemsOf(j) });
    }
    return bad;
  };
  let bad = await tryOnce(list, '', 'llm');
  for (let round = 1; round <= MAX_REGENERATIONS && bad.length; round++) {
    const fb = `上次这几句不合格：${bad.map((b) => `${b.e.id}（${b.why}）`).join('，')}。请只重写这几句。\n`;
    bad = await tryOnce(bad.map((b) => b.e), fb, round === 1 ? 'llm-retry' : `llm-retry${round}`).catch(() => []);
  }
  for (const e of list) if (accept[e.id]) cacheSet(lineKey(log, e, spec), accept[e.id]);
  return accept;
}

function problemsOf(j) {
  const st = j.style;
  const style = st.pass ? [] : [`风格不合格：${!st.lenOk ? `长度${st.len}不在${st.lenRange.join('–')}` : ''}${!st.clauseOk ? '小句太长' : ''}${!st.emojiOk ? '表情不对' : ''}${!st.mustOk ? '缺结尾的标点或语气词' : ''}${!st.catchOk ? '没带口头禅' : ''}${st.bannedHits.map((b) => `用了禁用的${b.match}`).join('')}`];
  return [...style, ...(j.leaked ? ['照抄了说明用语，请用自己的话说'] : []), ...j.facts.missing.map((f) => `漏了${f.v}`), ...j.facts.wrong.concat(j.facts.invented, j.factsEn.wrong, j.factsEn.invented).map((f) => `多说了${f.what}`), ...j.factsEn.missing.map((f) => `英文漏了${f.v}`)].join('；');
}
