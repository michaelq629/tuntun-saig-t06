import crypto from 'node:crypto';

const pick = (arr, key) => arr[parseInt(crypto.createHash('md5').update(String(key)).digest('hex').slice(0, 6), 16) % arr.length];

const STYLE = {
  yuanqi: {
    zh: { open: ['冲鸭！', '嘿嘿，', '耶！', '包在我身上！', '超级好消息！'], close: ['！✨', '！🎉', '！💪', '！🐷'], ask: ['？点一下就好 ✨', '？我等你哦 🐷'] },
    en: { open: ['Let\'s go! ', 'Hehe, ', 'Yay! ', 'Leave it to me! ', 'Super news! '], close: ['! ✨', '! 🎉', '! 💪', '! 🐷'], ask: ['? Just one tap! ✨', '? Waiting for you! 🐷'] },
  },
  gaoleng: {
    zh: { open: ['行吧。', '呵。', '', '就这。'], close: ['。'], ask: ['？', '？别磨叽。'] },
    en: { open: ['Fine. ', 'Heh. ', '', 'Right. '], close: ['.'], ask: ['?', '? Don\'t dawdle.'] },
  },
  wenrou: {
    zh: { open: ['嗯…', '那个…', '好呀，', '慢慢来，'], close: ['呢 🌱', '…', '吧 🍵', '呢'], ask: ['，可以吗 🌱', '，你看可以吗…'] },
    en: { open: ['Mm… ', 'Um… ', 'Sure, ', 'No rush, '], close: [' 🌱', '…', ' 🍵', '.'], ask: [', is that okay? 🌱', ', what do you think…'] },
  },
};

const T = {
  card_ready: { zh: (f) => `帮你整理成任务卡了：${f.what}，从${f.pickup}送到${f.dropoff}${f.spot}，${f.deadline}前，跑腿费 ${f.fee} 积分。发出后先冻结 ${f.fee} 积分，送到你确认了才付。现在发出吗`, en: (f) => `Here is your task card: ${f.whatEn}, from ${f.pickupEn} to ${f.dropoffEn}, by ${f.deadline}, fee ${f.fee} pts. Sending it freezes ${f.fee} pts; they are paid only after you confirm delivery. Post it now`, q: true },
  over_cap: { zh: (f) => `你说的 ${f.asked} 积分超过了单笔上限 ${f.cap}，最多按 ${f.cap} 积分发`, en: (f) => `${f.asked} pts is over the ${f.cap}-pt cap per errand; I can post it at ${f.cap} pts at most` },
  no_money: { zh: (f) => `可用积分只有 ${f.avail}，不够 ${f.fee} 积分这一单`, en: (f) => `Only ${f.avail} pts available, not enough for ${f.fee} pts` },
  not_posted: { zh: () => '好的，这单先不发，一个积分都没动', en: () => 'Okay, not posted. No points were touched' },
  posted: { zh: (f) => `发出去了，问了附近 ${f.n} 位同学的豚豚`, en: (f) => `Sent to the Tuntuns of ${f.n} classmates nearby` },
  screened: { zh: (f) => `${f.filtered} 位按它们主人的规则婉拒了（${f.reasons}），${f.asking} 位在问主人`, en: (f) => `${f.filtered} declined by their owners' rules (${f.reasonsEn}); ${f.asking} are asking their owners` },
  offer_in: { zh: (f) => `${f.name}的豚豚说可以，${f.meet}送到${f.dropoff}${f.spot}，${f.fee} 积分`, en: (f) => `${f.nameEn}'s Tuntun says yes: ${f.meet} at ${f.dropoffEn}, ${f.fee} pts` },
  deal_prompt: { zh: (f) => `${f.count > 1 ? `有 ${f.count} 位愿意带，我推荐${f.name}（${f.why}）` : `${f.name}愿意带`}：${f.fee} 积分，${f.meet}在${f.dropoff}${f.spot}交接。就选${f.ta}吗`, en: (f) => `${f.count > 1 ? `${f.count} can do it; I recommend ${f.nameEn} (${f.whyEn})` : `${f.nameEn} can do it`}: ${f.fee} pts, ${f.meet} at ${f.dropoffEn}. Go with them`, q: true },
  waiting: { zh: () => '好，再等等其他同学的回复', en: () => 'Okay, waiting for more replies' },
  locked: { zh: (f) => `成交！${f.name}的豚豚也核对确认了：${f.fee} 积分，${f.meet}在${f.dropoff}${f.spot}。积分还冻结着，你确认收到才付`, en: (f) => `Deal! ${f.nameEn}'s Tuntun confirmed: ${f.fee} pts, ${f.meet} at ${f.dropoffEn}. Points stay frozen until you confirm` },
  progress: { zh: (f) => `${f.name}${f.stage}（${f.at}）`, en: (f) => `${f.nameEn} ${f.stageEn} (${f.at})` },
  release_prompt: { zh: (f) => `${f.name}说已经送到${f.dropoff}${f.spot}了，确认后 ${f.fee} 积分付给${f.ta}。你拿到了吗`, en: (f) => `${f.nameEn} says it's at ${f.dropoffEn}; confirming pays them ${f.fee} pts. Got it`, q: true },
  not_yet: { zh: () => '好，没拿到就先不付，拿到了再点“收到了”', en: () => 'Okay, nothing is paid until you tap "Got it"' },
  paid: { zh: (f) => `已付 ${f.fee} 积分给${f.name}，担保账户清零`, en: (f) => `Paid ${f.fee} pts to ${f.nameEn}; escrow is now empty` },
  rate_prompt: { zh: (f) => `这单完成了，给${f.name}打几星`, en: (f) => `All done. How many stars for ${f.nameEn}`, q: true },
  rated: { zh: (f) => `已给${f.name} ${f.stars} 星${f.both ? '，双方都评完了，这单圆满结束' : ''}`, en: (f) => `Gave ${f.nameEn} ${f.stars} stars${f.both ? '; both rated, errand complete' : ''}` },
  got_rated: { zh: (f) => `${f.name}给了你 ${f.stars} 星${f.both ? '，双方都评完了，这单圆满结束' : ''}`, en: (f) => `${f.nameEn} gave you ${f.stars} stars${f.both ? '; both rated, errand complete' : ''}` },
  no_taker: { zh: (f) => `附近同学这会儿都帮不了（${f.reasons}），冻结的 ${f.fee} 积分已经全部退回`, en: (f) => `Nobody nearby can help right now (${f.reasonsEn}); all ${f.fee} frozen pts are refunded` },
  cancelled: { zh: (f) => `已取消，冻结的 ${f.fee} 积分全部退回，也通知了 ${f.n} 位同学的豚豚`, en: (f) => `Cancelled; all ${f.fee} frozen pts refunded and ${f.n} Tuntuns told` },
  cannot_cancel: { zh: () => '已经成交了，不能单方面取消；有问题可以先联系对方', en: () => 'The deal is locked, so it cannot be cancelled one-sidedly' },
  status_report: { zh: (f) => `现在：${f.stage}。${f.detail}`, en: (f) => `Now: ${f.stageEn}. ${f.detailEn}` },
  busy_one: { zh: () => '你已经有一单在进行了，等它结束再发新的', en: () => 'You already have an errand running; post a new one after it finishes' },
  no_fee_change: { zh: () => '发出去的单不能改价；可以说“取消”再重新发', en: () => 'A posted errand cannot be repriced; say "cancel" and post again' },
  hello: { zh: () => '跟我说一句你要帮什么忙就行，比如“谁能帮我从东区食堂带份热干面到3号楼，12:30前，5积分”', en: () => 'Just tell me what you need, e.g. "Bring hot-dry noodles from the East Canteen to Dorm 3 by 12:30, 5 pts"' },
  take_prompt: { zh: (f) => `${f.req}找人带${f.what}：${f.pickup} → ${f.dropoff}${f.spot}，${f.deadline}前，${f.fee} 积分。顺路要走 ${f.detour} 分钟，你 ${f.meet} 能送到。${f.counter ? `对方出价比你的最低价少 ${f.gap}，要不要按 ${f.counterFee} 积分接` : '接吗'}`, en: (f) => `${f.reqEn} needs ${f.whatEn}: ${f.pickupEn} → ${f.dropoffEn}, by ${f.deadline}, ${f.fee} pts. ${f.detour} min walk; you'd arrive ${f.meet}. ${f.counter ? `That is ${f.gap} under your minimum; offer ${f.counterFee} pts instead` : 'Take it'}`, q: true },
  auto_filtered: { zh: (f) => `${f.req}找人带${f.what}，按你的规则我已经替你婉拒了：${f.why}`, en: (f) => `${f.reqEn} asked for ${f.whatEn}; I declined for you by your rules: ${f.whyEn}` },
  offered: { zh: (f) => `已经告诉对方你愿意${f.counter ? `按 ${f.fee} 积分` : ''}接，等对方选`, en: (f) => `Told them you'll do it${f.counter ? ` for ${f.fee} pts` : ''}; waiting for their choice` },
  declined_ok: { zh: () => '好，已经帮你婉拒了', en: () => 'Okay, I declined for you' },
  chosen: { zh: (f) => `对方选了你！${f.meet}前把${f.what}送到${f.dropoff}${f.spot}，${f.fee} 积分已经在担保账户里，送到对方确认就到账`, en: (f) => `You got it! Bring ${f.whatEn} to ${f.dropoffEn} by ${f.meet}; ${f.fee} pts are held in escrow and paid when they confirm` },
  not_chosen: { zh: (f) => `${f.req}${f.why}，这单不用去了`, en: (f) => `${f.reqEn}: ${f.whyEn}; no need to go` },
  told: { zh: (f) => `已告诉对方：${f.stage}`, en: (f) => `Told them: ${f.stageEn}` },
  earned: { zh: (f) => `${f.req}确认收到了，${f.fee} 积分到账`, en: (f) => `${f.reqEn} confirmed; ${f.fee} pts received` },
};


export function line(persona, event, f = {}, key = '') {
  const t = T[event]; const s = STYLE[persona] || STYLE.yuanqi;
  if (!t) return { zh: event, en: event };
  const out = {};
  for (const lang of ['zh', 'en']) {
    const st = s[lang];
    let body = t[lang](f).trim();
    const open = pick(st.open, `${key}|${event}|o`);
    const close = t.q ? pick(st.ask, `${key}|${event}|a`) : pick(st.close, `${key}|${event}|c`);
    body = body.replace(/[。.！!？?]+$/u, '');
    if (lang === 'en' && /,\s$/.test(open) && !/^(I|I'm|I'll)\b/.test(body)) body = body.charAt(0).toLowerCase() + body.slice(1);
    out[lang] = `${open}${body}${close}`.trim();
  }
  return out;
}
