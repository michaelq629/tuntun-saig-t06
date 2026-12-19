import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PERSONAS, PERSONA_IDS } from '../lib/personas.mjs';
import { checkLine, identify, summarize, lenOf } from '../lib/style-check.mjs';
import { SCENARIOS, customScenario } from '../lib/world.mjs';
import { negotiate, validateLog } from '../lib/negotiate.mjs';
import { voiceLog } from '../lib/voice.mjs';
import { templateDiary, verifyDiary, diaryHeadline } from '../lib/diary.mjs';
import { extract, checkDiary, keyFacts } from '../lib/facts.mjs';
import { cast } from '../lib/negotiate.mjs';
import { plantErrors } from '../lib/plant.mjs';

const PATHS = [[], ['yes', 'yes', 'yes'], ['no', 'yes', 'no', 'yes'], ['no', 'no', 'no'], ['yes', 'no', 'no'], ['yes', 'yes', 'no']];
const withP = (base, a, b) => { const sc = structuredClone(base); sc.me.persona = a; if (b) sc.helpers = sc.helpers.map((h) => ({ ...h, persona: b })); return sc; };
const ALL_SC = [...Object.values(SCENARIOS), customScenario({ food: 'niuroufen', place: 'library', deadline: '18:30', maxFee: 9 })];

test('每种性格的样例句都符合自己的规格，且被认成自己', () => {
  for (const id of PERSONA_IDS) for (const ex of PERSONAS[id].examples) {
    assert.ok(checkLine(ex, id).pass, `${id}: ${ex}`);
    assert.equal(identify(ex).guess, id, ex);
  }
});

test('风格检查器能抓出串性格的说法', () => {
  assert.equal(checkLine('行吧。5 积分！', 'gaoleng').pass, false);
  assert.equal(checkLine('呵，冲鸭！今天也超级开心！✨', 'yuanqi').pass, false);
  assert.equal(checkLine('嗯…你赶紧下楼拿饭吧', 'wenrou').pass, false);
  assert.equal(checkLine('你这个笨蛋。', 'gaoleng').pass, false);
  assert.equal(checkLine('冲鸭！今天也超级开心！', 'yuanqi').pass, false);
  assert.equal(checkLine('', 'yuanqi').pass, false);
  assert.equal(lenOf('冲鸭！12:10 🍜'), 6);
});

test('summarize 统计口头禅率、长度、表情、禁用次数', () => {
  const s = summarize('gaoleng', ['行吧。5 积分。', '呵，就这点积分？', '好呀！✨']);
  assert.equal(s.n, 3); assert.ok(s.catchRate > 60); assert.ok(s.bannedCount >= 1); assert.equal(s.passRate, 66.7);
});

test('谈判引擎是确定性的，记录自洽，花钱前一定有主人同意', () => {
  for (const base of ALL_SC) for (const ans of PATHS) {
    const a = negotiate(base, ans, { auto: !ans.length }); const b = negotiate(base, ans, { auto: !ans.length });
    assert.deepEqual(a, b);
    assert.deepEqual(validateLog(a), [], `${base.id} ${ans}`);
    const deal = a.events.find((e) => e.type === 'deal');
    if (deal) {
      assert.equal(deal.data.total, deal.data.fee + deal.data.foodPrice);
      assert.ok(deal.data.fee <= base.request.maxFee, 'fee never above owner max');
      assert.ok(a.events.some((e) => e.type === 'owner_reply' && e.data.kind === 'spend' && e.data.decision === 'yes' && e.seq < deal.seq));
      assert.ok(a.events.some((e) => e.type === 'ask_owner' && e.data.who === 'me' && e.data.kind === 'meet' && e.seq < deal.seq));
    }
  }
});

test('没回答时停在“问主人”，回答后继续', () => {
  const p = negotiate(SCENARIOS.lunch, []);
  assert.equal(p.outcome, 'pending'); assert.equal(p.pending.kind, 'spend');
  assert.equal(negotiate(SCENARIOS.lunch, ['yes']).pending.kind, 'meet');
  assert.equal(negotiate(SCENARIOS.lunch, ['yes', 'yes']).pending.kind, 'receive');
  assert.equal(negotiate(SCENARIOS.lunch, ['yes', 'yes', 'yes']).outcome, 'done');
});

test('主人嫌贵 → 回去砍 1 积分；不想见面 → 改成放下；没收到 → 争议不放款', () => {
  const l = negotiate(SCENARIOS.latenight, ['no', 'yes', 'yes', 'yes']);
  assert.equal(l.deal.fee, 3); assert.ok(l.events.some((e) => e.type === 'counter' && e.data.why === 'owner_no'));
  const d = negotiate(SCENARIOS.lunch, ['yes', 'no', 'yes']);
  assert.equal(d.deal.mode, 'drop'); assert.equal(d.outcome, 'done');
  const x = negotiate(SCENARIOS.lunch, ['yes', 'yes', 'no']);
  assert.equal(x.outcome, 'disputed'); assert.ok(!x.events.some((e) => e.type === 'release'));
  const f = negotiate(SCENARIOS.lunch, ['no', 'no', 'no']);
  assert.equal(f.outcome, 'failed'); assert.ok(!f.events.some((e) => e.type === 'freeze'));
});

test('早八场景：第一位同学被规则先筛掉，没打扰他的主人', () => {
  const l = negotiate(SCENARIOS.breakfast, [], { auto: true });
  const f = l.events.find((e) => e.type === 'filter' && e.actor === 'h0');
  assert.equal(f.data.ok, false);
  assert.ok(!l.events.some((e) => e.type === 'ask_owner' && e.data.who === 'h0'));
  assert.equal(l.deal.helper, 'h1');
});

test('自定义题：乱填会被纠正到安全范围', () => {
  const sc = customScenario({ food: '<script>', place: 'nowhere', deadline: '99:99', maxFee: 9999 });
  assert.equal(sc.request.food, 'reganmian'); assert.equal(sc.request.place, 'dorm3'); assert.equal(sc.request.deadline, '12:10'); assert.equal(sc.request.maxFee, 20);
  assert.deepEqual(validateLog(negotiate(sc, [], { auto: true })), []);
});

test('模板台词：所有场景 × 9 种性格组合 × 6 条回答路径，风格和事实 100% 通过', async () => {
  let n = 0;
  for (const base of ALL_SC) for (const a of PERSONA_IDS) for (const b of PERSONA_IDS) for (const ans of PATHS) {
    const sc = withP(base, a, b); const log = negotiate(sc, ans, { auto: !ans.length });
    const lines = await voiceLog(log, sc, { llm: false });
    for (const [id, l] of Object.entries(lines)) { n++; assert.ok(l.check.ok, `${sc.id} ${a}/${b} ${ans} ${id}: ${l.zh} | ${l.en}`); }
  }
  assert.ok(n > 1500);
});

test('模板日记：所有场景 × 性格 × 回答路径，事实 100% 覆盖、0 记错、0 编造', () => {
  for (const base of ALL_SC) for (const a of PERSONA_IDS) for (const ans of PATHS) {
    const sc = withP(base, a); const log = negotiate(sc, ans, { auto: !ans.length }); if (log.outcome === 'pending') continue;
    const v = verifyDiary(templateDiary(log, sc), log, sc);
    assert.ok(v.ok, `${sc.id} ${a} ${ans} ${JSON.stringify({ m: v.zh.missing, w: v.zh.wrong, i: v.zh.invented, s: v.style })}`);
  }
});

test('事实抽取：时间、地点、货币单位、中文数字', () => {
  const x = extract('嗯…12点15在3 号宿舍楼下，一点都没花，给了5块钱，跑腿费 ¥4，还有七点五十，多给了3积分');
  assert.deepEqual(x.times.sort(), ['07:50', '12:15']);
  assert.ok(x.places.includes('dorm3')); assert.equal(x.badUnits.length, 1);
  assert.deepEqual(x.nums.filter((n) => n.unit === '¥').map((n) => n.v).sort(), [4, 5]);
  const e = extract('Left at Dorm 3 front door by 12:15, ¥5 fee, 10 yuan in all, 3 pts', 'en');
  assert.ok(e.places.includes('dorm3')); assert.deepEqual(e.times, ['12:15']); assert.equal(e.badUnits.length, 1);
  assert.deepEqual(e.nums.filter((n) => n.unit === '¥').map((n) => n.v).sort(), [10, 5]);
  assert.ok(extract('路过北门奶茶店').unknownPlaces.length === 1);
  assert.ok(extract('王同学也来了').unknownNames.includes('王'));
});

test('核对器：漏写、记错、编造分别被抓出', () => {
  const sc = SCENARIOS.lunch; const log = negotiate(sc, [], { auto: true }); const c = cast(sc);
  const good = templateDiary(log, sc);
  assert.ok(checkDiary(good, log, c).ok);
  const k = keyFacts(log, c); assert.ok(k.length >= 20);
  const bad = structuredClone(good); bad.entries.splice(1, 1);
  assert.ok(checkDiary(bad, log, c).missing.length > 0);
  const inv = structuredClone(good); inv.entries[0].zh += '另外给了 ¥99 小费。';
  assert.ok(checkDiary(inv, log, c).invented.length > 0);
});

test('埋雷：3 份样例日记上每一处故意改错都被抓出', () => {
  for (const i of [1, 2, 3]) {
    const s = JSON.parse(fs.readFileSync(new URL(`../samples/diary-${i}.json`, import.meta.url)));
    const sc = withP(SCENARIOS[s.scenario], s.mePersona, s.helperPersona);
    const log = negotiate(sc, s.answers, {});
    assert.ok(verifyDiary(s.diary, log, sc).ok, `sample ${i} itself passes`);
    const p = plantErrors(s.diary, log, sc);
    assert.ok(p.total >= 10); assert.equal(p.caught, p.total, JSON.stringify(p.cases.filter((x) => !x.caught)));
  }
});

test('红线：豚豚形象声明、虚构数据、演示钱包不扣真钱', () => {
  const footer = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(footer, /仅用于本题，不得另作商用/);
  assert.match(fs.readFileSync(new URL('../public/share.js', import.meta.url), 'utf8'), /仅用于本题，不得另作商用/);
  assert.match(fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /仅用于本题/);
  const world = fs.readFileSync(new URL('../lib/world.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(world, /\d{11}/);
});

test('日记第一行“结果”由代码生成，也逐条核对：改一个数就被抓', () => {
  for (const ans of [['yes', 'yes', 'yes'], ['yes', 'no', 'yes'], ['yes', 'yes', 'no'], ['no', 'no', 'no']]) {
    const sc = SCENARIOS.lunch; const log = negotiate(sc, ans, {});
    const d = { ...templateDiary(log, sc), headline: diaryHeadline(log, sc) };
    assert.ok(verifyDiary(d, log, sc).ok, `${ans} ${d.headline.zh}`);
    assert.doesNotMatch(d.headline.zh + d.headline.en, /积分|pts/);
    const bad = structuredClone(d); bad.headline.zh = bad.headline.zh.replace(/¥(\d+)/, (m, n) => `¥${Number(n) + 7}`);
    if (bad.headline.zh !== d.headline.zh) assert.equal(verifyDiary(bad, log, sc).ok, false, bad.headline.zh);
  }
  const done = diaryHeadline(negotiate(SCENARIOS.lunch, ['yes', 'yes', 'yes'], {}), SCENARIOS.lunch);
  assert.match(done.zh, /^热干面到手：.+ \d{2}:\d{2} 送到3号宿舍楼下，一共 ¥\d+（跑腿费 ¥\d+/);
});
