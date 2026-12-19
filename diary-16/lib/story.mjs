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
    case 'task': return zh ? `${me}整理成任务卡：${F(d.food)}（${d.foodPrice}积分），${d.deadline}前送到${P(d.place)}，跑腿费最多${d.maxFee}积分` : `${me} made a task card: ${F(d.food)} (${d.foodPrice} pts), to ${P(d.place)} by ${d.deadline}, fee up to ${d.maxFee} pts`;
    case 'ask': return zh ? `${me}问${T(d.to)}：从${P(d.from)}带${F(d.food)}，${d.time}前送到${P(d.place)}，开价${d.fee}积分` : `${me} asked ${T(d.to)}: ${F(d.food)} from ${P(d.from)} to ${P(d.place)} by ${d.time}, offering ${d.fee} pts`;
    case 'filter': return d.ok
      ? (zh ? `${T(who)}按${O(who)}预设的规则先筛：时间、地点都符合，通过` : `${T(who)} checked ${O(who)}'s preset rules first: time and place fit, passed`)
      : (zh ? `${T(who)}按${O(who)}预设的规则先筛：${d.reasons.map((r) => (r.code === 'busy' ? `${r.freeFrom}以后才有空` : r.code === 'place' ? '地点不在可去范围' : '暂停接单')).join('，')}，不通过（没有打扰${O(who)}）` : `${T(who)} checked ${O(who)}'s preset rules first: ${d.reasons.map((r) => (r.code === 'busy' ? `only free after ${r.freeFrom}` : r.code === 'place' ? 'place not allowed' : 'not taking jobs')).join(', ')}. Filtered out without bothering ${O(who)}`);
    case 'ask_owner':
      if (d.who !== 'me') return d.kind === 'accept_job'
        ? (zh ? `${T(who)}问${O(who)}：接不接这单？` : `${T(who)} asked ${O(who)}: take this job?`)
        : (zh ? `${T(who)}问${O(who)}：${d.time}在${P(d.place)}见面可以吗？` : `${T(who)} asked ${O(who)}: meet at ${P(d.place)} at ${d.time}?`);
      if (d.kind === 'spend') return zh ? `${me}问${O('me')}：饭钱${d.foodPrice}积分 + 跑腿费${d.fee}积分 = ${d.total}积分，同意花吗？` : `${me} asked ${O('me')}: food ${d.foodPrice} + fee ${d.fee} = ${d.total} pts, OK to spend?`;
      if (d.kind === 'meet') return zh ? `${me}问${O('me')}：${d.time}在${P(d.place)}当面交接，同意见面吗？` : `${me} asked ${O('me')}: hand-off in person at ${P(d.place)} at ${d.time}, OK to meet?`;
      return zh ? `${me}问${O('me')}：收到饭了吗？收到就把${d.total}积分给对方` : `${me} asked ${O('me')}: got the food? Then ${d.total} pts go to the helper`;
    case 'owner_reply': {
      const yes = d.decision === 'yes';
      const sim = d.simulated ? (zh ? '（模拟）' : ' (simulated)') : '';
      const what = { accept_job: zh ? '接单' : 'taking the job', spend: zh ? '花积分' : 'spending', meet: zh ? '见面' : 'meeting', receive: zh ? '收到饭' : 'receipt' }[d.kind];
      return zh ? `${O(who)}${yes ? '同意' : '不同意'}${what}${sim}` : `${O(who)} said ${yes ? 'yes' : 'no'} to ${what}${sim}`;
    }
    case 'counter': return zh
      ? `${T(who)}${d.why === 'owner_no' ? '（主人嫌贵）' : d.why === 'no_meet' ? '（主人不想见面）' : ''}还价：${d.mode === 'drop' ? `不见面，${d.time}前放在${P(d.place)}，` : `${d.time}在${P(d.place)}，`}跑腿费${d.fee}积分`
      : `${T(who)}${d.why === 'owner_no' ? ' (owner said too pricey)' : d.why === 'no_meet' ? ' (owner prefers no meeting)' : ''} countered: ${d.mode === 'drop' ? `no meeting, leave at ${P(d.place)} by ${d.time}, ` : `${P(d.place)} at ${d.time}, `}fee ${d.fee} pts`;
    case 'accept': return zh ? `${T(who)}答应：跑腿费${d.fee}积分，${d.time}${d.mode === 'drop' ? '前放在' : '在'}${P(d.place)}` : `${T(who)} agreed: fee ${d.fee} pts, ${d.mode === 'drop' ? 'left at' : 'at'} ${P(d.place)} ${d.mode === 'drop' ? 'by' : 'at'} ${d.time}`;
    case 'decline': {
      const r = (d.reasons || [])[0] || {};
      const why = r.code === 'busy' ? (zh ? `${r.freeFrom}以后才有空` : `only free after ${r.freeFrom}`) : r.code === 'floor' ? (zh ? `最低${r.minFee}积分，不能再降` : `${r.minFee} pts is the floor`) : r.code === 'no_deal' ? (zh ? `超过主人上限${r.maxFee}积分` : `over the owner's ${r.maxFee}-pt limit`) : '';
      return zh ? `${T(who)}婉拒：${why}` : `${T(who)} declined: ${why}`;
    }
    case 'end_try': return zh ? `${me}放弃这位，去找下一位` : `${me} moved on to the next classmate`;
    case 'deal': return zh ? `成交：${F(d.food)}${d.foodPrice}积分 + 跑腿费${d.fee}积分 = ${d.total}积分，${d.time}${d.mode === 'drop' ? '前放在' : '在'}${P(d.place)}，由${O(d.helper)}帮忙` : `Deal: ${F(d.food)} ${d.foodPrice} + fee ${d.fee} = ${d.total} pts, ${d.mode === 'drop' ? 'left at' : 'at'} ${P(d.place)} ${d.mode === 'drop' ? 'by' : 'at'} ${d.time}, helper ${O(d.helper)}`;
    case 'freeze': return zh ? `担保：从${O('me')}的虚拟积分里冻结${d.amount}积分（还没给对方）` : `Escrow: ${d.amount} virtual pts frozen from ${O('me')}'s wallet (not paid yet)`;
    case 'deliver': return zh ? `${T(who)}：${d.time}${d.mode === 'drop' ? '已放在' : '已送到'}${P(d.place)}` : `${T(who)}: ${d.mode === 'drop' ? 'left at' : 'delivered to'} ${P(d.place)} at ${d.time}`;
    case 'release': return zh ? `放款：${d.amount}积分（饭钱${d.foodPrice} + 跑腿费${d.fee}）给${O(d.to)}` : `Released: ${d.amount} pts (food ${d.foodPrice} + fee ${d.fee}) to ${O(d.to)}`;
    case 'dispute': return zh ? `${O('me')}说没收到：${d.amount}积分继续冻结，转人工处理` : `${O('me')} says not received: ${d.amount} pts stay frozen, sent to a human`;
    case 'end': return zh ? { done: '这一单完成', failed: '今天没谈成，积分没花', disputed: '有争议，等人工处理' }[d.outcome] : { done: 'Order complete', failed: 'No deal today, no points spent', disputed: 'Disputed, waiting for a human' }[d.outcome];
    default: return e.type;
  }
}

export const storyText = (log, cast, lang = 'zh') => log.events.map((e) => `${e.id} ${e.at} ${describe(e, cast, lang)}`).join('\n');
