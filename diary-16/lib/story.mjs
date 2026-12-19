import { PLACES, FOODS } from './world.mjs';

export function describe(e, cast, lang = 'zh') {
  const zh = lang === 'zh';
  const d = e.data || {};
  const T = (id) => (cast[id]?.tuntun ? cast[id].tuntun[lang] : id);
  const O = (id) => (cast[id]?.owner ? cast[id].owner[lang] : id);
  const P = (k) => PLACES[k]?.[lang] || k;
  const F = (k) => FOODS[k]?.[lang] || k;
  const me = T('me');
  const who = e.actor.startsWith('owner:') ? e.actor.slice(6) : e.actor;
  switch (e.type) {
    case 'say': return zh ? `${O('me')}对${me}说：“${d.text.zh}”` : `${O('me')} told ${me}: "${d.text.en}"`;
    case 'task': return zh ? `${me}记下要办的事：${F(d.food)}（¥${d.foodPrice}），${d.deadline}前送到${P(d.place)}，跑腿费最多¥${d.maxFee}` : `${me} noted the errand: ${F(d.food)} (¥${d.foodPrice}), to ${P(d.place)} by ${d.deadline}, fee up to ¥${d.maxFee}`;
    case 'ask': return zh ? `${me}问${T(d.to)}：从${P(d.from)}带${F(d.food)}，${d.time}前送到${P(d.place)}，开价¥${d.fee}` : `${me} asked ${T(d.to)}: ${F(d.food)} from ${P(d.from)} to ${P(d.place)} by ${d.time}, offering ¥${d.fee}`;
    case 'filter': return d.ok
      ? (zh ? `${T(who)}先看了${O(who)}的空闲时间和能去的地点：都合适` : `${T(who)} first checked ${O(who)}'s free time and places: both fit`)
      : (zh ? `${T(who)}先看了${O(who)}的空闲时间和能去的地点：${d.reasons.map((r) => (r.code === 'busy' ? `${r.freeFrom}以后才有空` : r.code === 'place' ? '地点不在可去范围' : '暂停接单')).join('，')}，这单接不了（没有打扰${O(who)}）` : `${T(who)} first checked ${O(who)}'s free time and places: ${d.reasons.map((r) => (r.code === 'busy' ? `only free after ${r.freeFrom}` : r.code === 'place' ? 'place not allowed' : 'not taking jobs')).join(', ')}. Can't take it, so ${O(who)} wasn't bothered`);
    case 'ask_owner':
      if (d.who !== 'me') return d.kind === 'accept_job'
        ? (zh ? `${T(who)}问${O(who)}：接不接这单？` : `${T(who)} asked ${O(who)}: take this job?`)
        : (zh ? `${T(who)}问${O(who)}：${d.time}在${P(d.place)}见面可以吗？` : `${T(who)} asked ${O(who)}: meet at ${P(d.place)} at ${d.time}?`);
      if (d.kind === 'spend') return zh ? `${me}问${O('me')}：饭钱¥${d.foodPrice} + 跑腿费¥${d.fee} = ¥${d.total}，从钱包付，同意吗？` : `${me} asked ${O('me')}: food ¥${d.foodPrice} + fee ¥${d.fee} = ¥${d.total}, OK to pay?`;
      if (d.kind === 'meet') return zh ? `${me}问${O('me')}：${d.time}在${P(d.place)}当面交接，同意见面吗？` : `${me} asked ${O('me')}: hand-off in person at ${P(d.place)} at ${d.time}, OK to meet?`;
      return zh ? `${me}问${O('me')}：收到饭了吗？收到就把¥${d.total}给对方` : `${me} asked ${O('me')}: got the food? Then ¥${d.total} goes to the helper`;
    case 'owner_reply': {
      const yes = d.decision === 'yes';
      const sim = d.simulated ? (zh ? '（模拟）' : ' (simulated)') : '';
      const what = { accept_job: zh ? '接单' : 'taking the job', spend: zh ? '付钱' : 'paying', meet: zh ? '见面' : 'meeting', receive: zh ? '收到饭' : 'receipt' }[d.kind];
      return zh ? `${O(who)}${yes ? '同意' : '不同意'}${what}${sim}` : `${O(who)} said ${yes ? 'yes' : 'no'} to ${what}${sim}`;
    }
    case 'counter': return zh
      ? `${T(who)}${d.why === 'owner_no' ? '（主人嫌贵）' : d.why === 'no_meet' ? '（主人不想见面）' : ''}还价：${d.mode === 'drop' ? `不见面，${d.time}前放在${P(d.place)}，` : `${d.time}在${P(d.place)}，`}跑腿费¥${d.fee}`
      : `${T(who)}${d.why === 'owner_no' ? ' (owner said too pricey)' : d.why === 'no_meet' ? ' (owner prefers no meeting)' : ''} countered: ${d.mode === 'drop' ? `no meeting, leave at ${P(d.place)} by ${d.time}, ` : `${P(d.place)} at ${d.time}, `}fee ¥${d.fee}`;
    case 'accept': return zh ? `${T(who)}答应：跑腿费¥${d.fee}，${d.time}${d.mode === 'drop' ? '前放在' : '在'}${P(d.place)}` : `${T(who)} agreed: fee ¥${d.fee}, ${d.mode === 'drop' ? 'left at' : 'at'} ${P(d.place)} ${d.mode === 'drop' ? 'by' : 'at'} ${d.time}`;
    case 'decline': {
      const r = (d.reasons || [])[0] || {};
      const why = r.code === 'busy' ? (zh ? `${r.freeFrom}以后才有空` : `only free after ${r.freeFrom}`) : r.code === 'floor' ? (zh ? `最低¥${r.minFee}，不能再降` : `¥${r.minFee} is the floor`) : r.code === 'no_deal' ? (zh ? `超过主人上限¥${r.maxFee}` : `over the owner's ¥${r.maxFee} limit`) : '';
      return zh ? `${T(who)}婉拒：${why}` : `${T(who)} declined: ${why}`;
    }
    case 'end_try': return zh ? `${me}放弃这位，去找下一位` : `${me} moved on to the next classmate`;
    case 'deal': return zh ? `成交：${F(d.food)}¥${d.foodPrice} + 跑腿费¥${d.fee} = ¥${d.total}，${d.time}${d.mode === 'drop' ? '前放在' : '在'}${P(d.place)}，由${O(d.helper)}帮忙` : `Deal: ${F(d.food)} ¥${d.foodPrice} + fee ¥${d.fee} = ¥${d.total}, ${d.mode === 'drop' ? 'left at' : 'at'} ${P(d.place)} ${d.mode === 'drop' ? 'by' : 'at'} ${d.time}, helper ${O(d.helper)}`;
    case 'freeze': return zh ? `担保：从${O('me')}的豚豚钱包里冻结¥${d.amount}（还没给对方）` : `Escrow: ¥${d.amount} held in ${O('me')}'s Tuntun wallet (not paid yet)`;
    case 'deliver': return zh ? `${T(who)}：${d.time}${d.mode === 'drop' ? '已放在' : '已送到'}${P(d.place)}` : `${T(who)}: ${d.mode === 'drop' ? 'left at' : 'delivered to'} ${P(d.place)} at ${d.time}`;
    case 'release': return zh ? `付款：¥${d.amount}（饭钱¥${d.foodPrice} + 跑腿费¥${d.fee}）给${O(d.to)}` : `Paid: ¥${d.amount} (food ¥${d.foodPrice} + fee ¥${d.fee}) to ${O(d.to)}`;
    case 'dispute': return zh ? `${O('me')}说没收到：¥${d.amount}继续冻结，转人工处理` : `${O('me')} says not received: ¥${d.amount} stay frozen, sent to a human`;
    case 'end': return zh ? { done: '这一单完成', failed: '今天没谈成，一分钱没花', disputed: '有争议，等人工处理' }[d.outcome] : { done: 'Order complete', failed: 'No deal today, no money spent', disputed: 'Disputed, waiting for a human' }[d.outcome];
    default: return e.type;
  }
}

export const storyText = (log, cast, lang = 'zh') => log.events.map((e) => `${e.id} ${e.at} ${describe(e, cast, lang)}`).join('\n');
