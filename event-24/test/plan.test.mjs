import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, detectFormats, PlanInputError, MAX_THEME_CHARS } from '../lib/plan.mjs';
import { planChecks } from '../lib/plan-checks.mjs';
import { SAMPLE_INPUT } from '../lib/sample-event.mjs';
import { WALK_GROUP_RATIO, MAKERS_PER_FACILITATOR } from '../lib/plan-library.mjs';
import { NOW, daysFromNow } from './helpers.mjs';

const roleCount = (plan, id) => plan.roles.find((role) => role.id === id)?.count ?? 0;

test('rubric 35: the sample plan passes all 9 executability checks', () => {
  const plan = buildPlan(SAMPLE_INPUT, { now: NOW });
  const result = planChecks(plan, NOW);
  assert.deepEqual(plan.formats, ['walk', 'workshop']);
  assert.equal(result.total, 9);
  assert.equal(result.passed, 9, JSON.stringify(result.checks.filter((item) => item.status !== 'ok')));
});

test('the run of show is contiguous, ordered and every block has an existing owner', () => {
  const plan = buildPlan(SAMPLE_INPUT, { now: NOW });
  const roleIds = new Set(plan.roles.map((role) => role.id));
  plan.timeline.forEach((block, index) => {
    assert.ok(block.endAt > block.startAt);
    if (index > 0) assert.equal(block.startAt, plan.timeline[index - 1].endAt);
    assert.ok(roleIds.has(block.owner), block.key);
  });
  assert.equal(plan.timeline.find((block) => block.key === 'checkin').startAt, plan.startAt);
});

test('budget lines always add up to the total, for every capacity from 5 to 200', () => {
  for (let capacity = 5; capacity <= 200; capacity += 13) {
    for (const theme of ['城市漫步', '扎染工作坊', '老照片分享会', '漫步 + 工作坊 + 讲座']) {
      const plan = buildPlan({ ...SAMPLE_INPUT, theme, capacity }, { now: NOW });
      const sum = plan.budget.lines.reduce((total, line) => total + line.amount, 0);
      assert.equal(sum, plan.budget.total, `${theme} ${capacity}`);
      assert.ok(plan.budget.lines.every((line) => Number.isInteger(line.amount) && line.amount >= 0));
      const contiguous = plan.timeline.every((block, index) => index === 0 || block.startAt === plan.timeline[index - 1].endAt);
      assert.ok(contiguous, `${theme} ${capacity}`);
    }
  }
});

test('staff and materials scale with capacity', () => {
  const plan = buildPlan({ ...SAMPLE_INPUT, capacity: 47 }, { now: NOW });
  assert.ok(roleCount(plan, 'guide') + roleCount(plan, 'safety') >= Math.ceil(47 / WALK_GROUP_RATIO));
  assert.ok(roleCount(plan, 'facilitator') >= Math.ceil(47 / MAKERS_PER_FACILITATOR));
  for (const item of plan.materials.filter((entry) => entry.isPerGuest)) assert.ok(item.quantity >= 47, item.id);
  assert.equal(plan.materials.find((item) => item.id === 'water').quantity, 47 + plan.staff);
});

test('format detection reads Chinese and English themes and falls back sensibly', () => {
  assert.deepEqual(detectFormats('汉口老照片分享会'), ['talk']);
  assert.deepEqual(detectFormats('Lihuangpi Road heritage walk + postcard sketching workshop'), ['walk', 'workshop']);
  assert.deepEqual(detectFormats('春节团圆活动'), ['workshop']);
  assert.deepEqual(detectFormats('江岸记忆'), ['talk']);
});

test('a Jiang\'an theme gets the sourced 5-stop route; other walks get placeholders to fix on the route check', () => {
  const local = buildPlan(SAMPLE_INPUT, { now: NOW });
  assert.equal(local.route.stops.length, 5);
  assert.ok(local.route.stops.every((stop) => stop.facts.every((fact) => fact.isQuoteVerified && fact.source.url.startsWith('http'))));
  assert.equal(local.route.stopMinutes + local.route.walkingMinutes, local.route.totalMinutes);
  const generic = buildPlan({ ...SAMPLE_INPUT, theme: '东湖绿道徒步' }, { now: NOW });
  assert.equal(generic.route.isLocal, false);
});

test('a planted low budget is flagged with the exact overrun', () => {
  const plan = buildPlan({ ...SAMPLE_INPUT, theme: '汉口老照片分享会', capacity: 80, budget: 1000 }, { now: NOW });
  const budget = planChecks(plan, NOW).checks.find((item) => item.id === 'budget');
  assert.equal(budget.status, 'fail');
  assert.match(budget.detail.zh, new RegExp(`超出预算 ¥${plan.budget.total - 1000}`));
});

test('an event only 3 days away warns that prep tasks are overdue and the sign-up window is short', () => {
  const plan = buildPlan({ ...SAMPLE_INPUT, date: daysFromNow(3) }, { now: NOW });
  const result = planChecks(plan, NOW);
  assert.equal(result.checks.find((item) => item.id === 'prep').status, 'warn');
  assert.notEqual(result.checks.find((item) => item.id === 'signup').status, 'ok');
});

test('indoor-only events need no rain plan; outdoor ones decide 26 hours ahead', () => {
  assert.equal(buildPlan({ ...SAMPLE_INPUT, theme: '老照片分享会' }, { now: NOW }).rainPlan, null);
  const walk = buildPlan(SAMPLE_INPUT, { now: NOW });
  assert.equal(walk.prep.find((task) => task.key === 'rain').dueAt, walk.startAt - 26 * 3_600_000);
});

test('bad input is rejected with a readable message', () => {
  const cases = [{ theme: '' }, { theme: ' ' }, { date: '2027-02-30' }, { date: 'tomorrow' }, { time: '25:00' }, { capacity: 3 }, { capacity: 500 }, { capacity: 'many' }, { budget: -1 }];
  for (const change of cases) {
    assert.throws(() => buildPlan({ ...SAMPLE_INPUT, ...change }, { now: NOW }), PlanInputError, JSON.stringify(change));
  }
});

test('huge or hostile themes are cleaned and cut to the limit', () => {
  const plan = buildPlan({ ...SAMPLE_INPUT, theme: `<script>alert(1)</script>${'漫步'.repeat(400)}` }, { now: NOW });
  assert.ok([...plan.input.theme].length <= MAX_THEME_CHARS);
  assert.ok(!plan.input.theme.includes('<'));
});

test('a free festival theme like 冬至 gets matching activities, materials and a sensible end time', () => {
  const plan = buildPlan({ ...SAMPLE_INPUT, theme: '冬至', time: '19:30', venue: '江岸社区活动室' }, { now: NOW });
  assert.deepEqual(plan.formats, ['workshop']);
  assert.match(plan.formatNames[0].zh, /汤圆/);
  assert.match(plan.timeline.find((block) => block.key === 'workshop').detail.zh, /冬至习俗/);
  assert.match(plan.materials.find((item) => item.id === 'kits').name.zh, /糯米粉/);
  assert.match(plan.highlights[0].zh, /汤圆/);
  assert.equal(planChecks(plan, NOW).checks.find((item) => item.id === 'hours').status, 'ok');
});

test('a late start is flagged with the latest sensible start time', () => {
  const plan = buildPlan({ ...SAMPLE_INPUT, time: '20:00' }, { now: NOW });
  const hours = planChecks(plan, NOW).checks.find((item) => item.id === 'hours');
  assert.equal(hours.status, 'warn');
  assert.match(hours.detail.zh, /建议开始时间不晚于 17:50/);
});

test('no venue hire is charged when the organiser names a venue; a placeholder venue reserves the fee', () => {
  const named = buildPlan({ ...SAMPLE_INPUT, theme: '冬至', venue: '江岸社区活动室' }, { now: NOW });
  const unnamed = buildPlan({ ...SAMPLE_INPUT, theme: '冬至', venue: '' }, { now: NOW });
  assert.equal(named.budget.lines.some((line) => line.id === 'venue'), false);
  assert.equal(unnamed.budget.lines.some((line) => line.id === 'venue'), true);
  assert.match(unnamed.input.venue, /待定/);
});
