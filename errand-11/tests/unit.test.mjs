import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest, cnNum, intentOf } from '../lib/parse.mjs';
import { screen, nearby, rankOffers, isFree, CAP_PTS } from '../lib/rules.mjs';
import { walkMin, suggestFee, parseHHMM } from '../lib/campus.mjs';
import { CLASSMATES, byId } from '../lib/classmates.mjs';
import { validate, sign, verify, envelope, newKeys, termsHash, canonical, directionOk, TYPE_NAMES, schemaFor } from '../lib/protocol.mjs';
import { line } from '../lib/voice.mjs';
import { World } from '../lib/world.mjs';

const ctx = { nowMin: 700, building: 'd3' };
const until = async (w, th, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const o = w.order(th); if (o && ['rated', 'cancelled'].includes(o.stage)) return o; await new Promise((r) => setTimeout(r, 5)); } return w.order(th); };

test('一句话 → 任务卡：演示句五个字段全对', () => {
  const p = parseRequest('谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分', ctx);
  assert.deepEqual(p.task, { what: '热干面', category: 'food', pickup: 'canE', dropoff: 'd3', spot: '楼下大厅', deadlineMin: 750, fee: 5 });
  assert.equal(Object.values(p.src).every((s) => s === 'said'), true);
});
test('口语、中文数字、“块”按虚拟积分、相对时间', () => {
  let p = parseRequest('饿死了 谁顺路给我捎个煎饼果子 三栋 给6块', ctx);
  assert.equal(p.task.fee, 6); assert.equal(p.task.dropoff, 'd3'); assert.equal(p.task.what, '煎饼果子');
  assert.ok(p.notes.some((n) => /虚拟积分/.test(n.zh)), '块 → 说明是虚拟积分');
  p = parseRequest('帮我从北门小吃街带个鸡蛋灌饼回来 十二点半之前 跑腿费五个积分', ctx);
  assert.equal(p.task.pickup, 'snack'); assert.equal(p.task.deadlineMin, 750); assert.equal(p.task.fee, 5); assert.equal(p.task.what, '鸡蛋灌饼');
  p = parseRequest('帮我去快递驿站拿个快递，送到5号楼门口，半小时内，给3积分', ctx);
  assert.equal(p.task.category, 'parcel'); assert.equal(p.task.deadlineMin, 730); assert.equal(p.task.spot, '楼门口');
  p = parseRequest('帮我带一份麻辣烫 6点前 给 4.5 积分', ctx);
  assert.equal(p.task.deadlineMin, 18 * 60); assert.equal(p.task.fee, 5);
  assert.equal(cnNum('一百万'), 1000000); assert.equal(cnNum('二十五'), 25);
});
test('没说的字段：默认值 + 来源标注 + 建议价按公式', () => {
  const p = parseRequest('有人能帮我带份饭吗', ctx);
  assert.equal(p.src.fee, 'suggested'); assert.equal(p.src.pickup, 'default'); assert.equal(p.src.deadline, 'default');
  assert.equal(p.task.fee, suggestFee(p.task.pickup, p.task.dropoff).fee);
  assert.equal(p.task.deadlineMin, 745);
});
test('超上限、太赶、负数、零、超长输入、空输入', () => {
  let p = parseRequest('谁能帮我带两份饭到3号楼，给80积分', ctx);
  assert.equal(p.overCap, true); assert.equal(p.task.fee, 80);
  p = parseRequest('帮我带份饭 给你一百万积分', ctx); assert.equal(p.overCap, true);
  p = parseRequest('帮我从东区食堂带份饭到3号楼 11:45前', ctx); assert.equal(p.src.deadline, 'adjusted'); assert.ok(p.task.deadlineMin >= 700 + 12);
  p = parseRequest('帮我带份饭 给0积分', ctx); assert.ok(p.task.fee >= 1);
  p = parseRequest('帮我带份饭' + '啊'.repeat(20000), ctx); assert.equal(p.ok, true); assert.ok(p.raw.length <= 300);
  assert.equal(parseRequest('   ', ctx).ok, false);
  p = parseRequest('帮我带份饭，用微信转你5块', ctx); assert.ok(p.notes.some((n) => /不接真实支付/.test(n.zh)));
});
test('对话意图：取消 / 问进度 / 改价 / 新需求 / 闲聊', () => {
  assert.equal(intentOf('算了不要了').kind, 'cancel');
  assert.equal(intentOf('到哪了？').kind, 'status');
  assert.equal(intentOf('改成6积分').kind, 'fee');
  assert.equal(intentOf('谁能帮我带杯奶茶').kind, 'request');
  assert.equal(intentOf('今天天气怎么样').kind, 'other');
});

test('规则筛选：演示单的 8 位附近同学，5 种不同原因被婉拒，3 位要问主人', () => {
  const task = { pickup: 'canE', dropoff: 'd3', category: 'food', fee: 5, deadlineMin: 750 };
  const ids = nearby(CLASSMATES, task, 'c01');
  assert.equal(ids.length, 8);
  const res = Object.fromEntries(ids.map((id) => [id, screen(byId[id], task, 700)]));
  const codes = Object.values(res).map((r) => r.code);
  assert.deepEqual([...new Set(codes.filter((c) => c !== 'PASS'))].sort(), ['BUSY', 'CATEGORY', 'FEE_LOW', 'QUOTA', 'TOO_FAR']);
  assert.equal(codes.filter((c) => c === 'PASS').length, 3);
  assert.equal(res.c06.code, 'FEE_LOW'); assert.ok(/最低 10/.test(res.c06.why.zh));
  assert.ok(!ids.includes('c09'), '不在线的同学不发');
});
test('规则：可以加价接（差 ≤3）、来不及、有空判断、排序', () => {
  const r = screen(byId.c11, { pickup: 'canE', dropoff: 'd3', category: 'food', fee: 4, deadlineMin: 760 }, 700);
  assert.equal(r.code, 'COUNTER'); assert.equal(r.counterFee, 6);
  assert.equal(screen(byId.c02, { pickup: 'canE', dropoff: 'd3', category: 'food', fee: 5, deadlineMin: 705 }, 700).code, 'LATE');
  assert.equal(isFree([['11:00', '13:30']], 700, 750), true); assert.equal(isFree([['11:00', '12:00']], 700, 750), false);
  const ranked = rankOffers([{ from: 'tt:b', terms: { fee: 5 }, meetMin: 720, rating: 4.9 }, { from: 'tt:a', terms: { fee: 5 }, meetMin: 715, rating: 4.5 }, { from: 'tt:c', terms: { fee: 4 }, meetMin: 740, rating: 4.1 }]);
  assert.deepEqual(ranked.map((x) => x.from), ['tt:c', 'tt:a', 'tt:b']);
  assert.equal(walkMin('canE', 'd3'), 3); assert.equal(parseHHMM('12:30'), 750);
});
test('24 位虚构同学：每人有性格、楼栋、空闲时间、规则；没有任何真实身份字段', () => {
  assert.ok(CLASSMATES.length >= 20);
  for (const c of CLASSMATES) {
    assert.ok(c.persona && c.building && c.rules.free.length && c.trait.zh, c.id);
    for (const k of Object.keys(c)) assert.ok(!/phone|mobile|idcard|student_?id|wechat|email|学号/i.test(k), `${c.id}.${k}`);
  }
});

test('协议：17 种消息都有 Schema；签名、验签、篡改、规范化', () => {
  assert.equal(TYPE_NAMES.length, 17);
  for (const t of TYPE_NAMES) assert.equal(schemaFor(t).$schema, 'https://json-schema.org/draft/2020-12/schema');
  const k = newKeys();
  const m = sign(envelope({ type: 'owner_message', from: 'owner:c01', to: 'tt:c01', thread: 'o_unit1', body: { text: '帮我带份饭' } }), k.privateKey);
  assert.deepEqual(validate(m), []); assert.equal(verify(m, k.publicKey), true);
  assert.equal(verify({ ...m, body: { text: '帮我带两份饭' } }, k.publicKey), false);
  assert.equal(verify(m, newKeys().publicKey), false);
  assert.ok(validate({ ...m, body: { text: '' } }).length > 0);
  assert.ok(validate({ ...m, extra: 1 }).some((e) => /unknown field/.test(e)));
  assert.ok(validate({ ...m, type: 'pay_me' }).length > 0);
  assert.equal(canonical({ b: 1, a: { d: 2, c: [3, { f: 1, e: 2 }] } }), '{"a":{"c":[3,{"e":2,"f":1}],"d":2},"b":1}');
  assert.equal(termsHash({ a: 1, b: 2 }), termsHash({ b: 2, a: 1 }));
  assert.equal(directionOk({ ...m, from: 'tt:c01', to: 'tt:c01', type: 'owner_confirm' }), false);
});

test('性格：三种豚豚说同一件事，各有各的样子，数字不变', () => {
  const f = { name: '王可可', nameEn: 'Wang Keke', stage: '出发了', stageEn: 'heading out', at: '11:43' };
  const y = line('yuanqi', 'progress', f, 'k'), g = line('gaoleng', 'progress', f, 'k'), w = line('wenrou', 'progress', f, 'k');
  assert.match(y.zh, /！/); assert.match(g.zh, /[。？]$/); assert.doesNotMatch(g.zh, /[！✨🎉💪🐷]/u); assert.match(w.zh, /…|呢|吧/);
  for (const x of [y, g, w]) { assert.match(x.zh, /11:43/); assert.match(x.en, /11:43/); }
});

test('整单（进程内总线）：一句话 → 互评完成；每一步动钱都有主人签名；账本对平', async () => {
  const w = new World({ pace: 0, humans: [] });
  await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分', 'o_unit0001');
  const o = await until(w, 'o_unit0001');
  assert.equal(o.stage, 'rated');
  assert.equal(w.reconcile().ok, true);
  assert.ok(w.spends.filter((s) => s.op !== 'refund').every((s) => s.ok));
  const types = new Set(w.log.map((m) => m.type));
  for (const t of ['task_card', 'ack', 'reject', 'offer', 'accept', 'confirm', 'status', 'deliver', 'receipt', 'rate', 'owner_confirm', 'confirm_request']) assert.ok(types.has(t), t);
  assert.equal(w.refused.length, 0);
  assert.equal(w.escrow.balance('wallet:c01'), 9500);
});
test('超上限的一句话：任务卡按 50 发出；担保账本拒绝 80', async () => {
  const w = new World({ pace: 0, humans: [] });
  await w.ownerSay('c01', '谁能帮我从东区食堂带两份饭到3号楼，12:30前，给80积分', 'o_unitcap1');
  await until(w, 'o_unitcap1');
  const card = w.log.find((m) => m.type === 'task_card');
  assert.equal(card.body.task.fee, CAP_PTS);
  assert.throws(() => w.escrow.act({ type: 'create', actor: 'c02', title: 'x', amount: '80' }), /limit/);
});
test('没有主人签名：总线拒收、担保网关拒绝；豚豚冒充主人：方向不对', async () => {
  const w = new World({ pace: 0, humans: ['c01'] });
  const k = w.keys.get('tt:c05');
  const task = { requester: 'tt:c05', what: '饭', category: 'food', pickup: 'canE', dropoff: 'd4', spot: '楼下', fee: 5, deliver_by: new Date(Date.now() + 8 * 3600e3).toISOString().replace('Z', '+08:00') };
  const card = sign(envelope({ type: 'task_card', from: 'tt:c05', to: 'tt:c02', thread: 'o_unitnc1', body: { task, terms_hash: termsHash(task), escrow: { ref: 'HZ-0001', frozen_pts: 5 }, consent_ref: 'm_madeup0000', reply_by: task.deliver_by } }), k.privateKey);
  assert.equal(w.accept(card).code, 'CONSENT_MISSING');
  const fake = sign(envelope({ type: 'owner_confirm', from: 'tt:c05', to: 'tt:c05', thread: 'o_unitnc1', body: { prompt_id: 'p_x1', kind: 'post', decision: 'yes', terms_hash: termsHash(task) } }), k.privateKey);
  assert.equal(w.accept(fake).code, 'NOT_ALLOWED');
  assert.throws(() => w.spend('freeze', { uid: 'c05', thread: 'o_unitnc1', consent: 'm_madeup0000', kind: 'post', cmd: { type: 'create', actor: 'c05', title: 'x', amount: '5' } }), /consent/);
  assert.equal(w.escrow.st.entries.length, w.baseEntries);
});

test('两部手机：第二个人拿到王可可的座位，第三个人被婉拒，重连拿回原座位', async () => {
  const { makeDuoWorld, claimHost, joinDuo, mayActAs, newJoinCode, GUEST_SEAT, HOST_SEAT } = await import('../lib/duo.mjs');
  const w = makeDuoWorld(new World({ pace: 0, humans: [], seed: 'duo' }), newJoinCode(() => false));
  const host = claimHost(w.duo);
  const guest = joinDuo(w.duo, '');
  assert.equal(guest.seat, GUEST_SEAT);
  assert.deepEqual(joinDuo(w.duo, 'someone-else'), { full: true });
  assert.equal(joinDuo(w.duo, guest.token).seat, GUEST_SEAT);
  assert.equal(joinDuo(w.duo, host.token).seat, HOST_SEAT);
  assert.equal(mayActAs(w.duo, GUEST_SEAT, host.token), false);
  assert.equal(mayActAs(w.duo, GUEST_SEAT, ''), false);
  assert.equal(mayActAs(w.duo, GUEST_SEAT, guest.token), true);
  assert.deepEqual([...w.humans].sort(), [HOST_SEAT, GUEST_SEAT]);
});

test('两部手机：任务卡只发给另一位同学，演示句会还价到 6 再成交', async () => {
  const { makeDuoWorld, newJoinCode, GUEST_SEAT } = await import('../lib/duo.mjs');
  const w = makeDuoWorld(new World({ pace: 0, humans: [], seed: 'duo2' }), newJoinCode(() => false));
  await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块', 'o_duotest1');
  const openPrompt = async (uid, kind) => { for (let i = 0; i < 200; i++) { const p = [...w.phones.get(uid).prompts.values()].find((x) => !x.answered && x.msg.body.kind === kind); if (p) return p.msg.body; await new Promise((r) => setTimeout(r, 5)); } return null; };
  await w.ownerAnswer('c01', (await openPrompt('c01', 'post')).prompt_id, 'post');
  const take = await openPrompt(GUEST_SEAT, 'take');
  assert.deepEqual(w.order('o_duotest1').contacted.map((x) => x.uid), [GUEST_SEAT]);
  assert.equal(take.options[0].id, 'counter');
  await w.ownerAnswer(GUEST_SEAT, take.prompt_id, 'counter');
  const deal = await openPrompt('c01', 'deal');
  assert.equal(deal.terms.fee, 6);
});

test('两部手机：加入二维码是合法 SVG', async () => {
  const { qrSvg } = await import('../lib/duo.mjs');
  const svg = qrSvg('https://errand-t02.besafr.app/j/abc234');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 33 33"/);
  assert.ok(svg.includes('<path d="M'));
});
