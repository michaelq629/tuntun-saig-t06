import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, evaluate, inPeriod, stillness } from '../../public/gather-rules.js';
import { inZone, FULL } from '../../public/geometry.js';

const MINUTE = 60;
const STEP = 90;
const ZONE = { name: '街道', pts: FULL, wl: 'none' };
const localSec = (hh, mm) => new Date(2026, 11, 19, hh, mm, 0).getTime() / 1000;

function framesFrom(counts, stillValues = [], startSec = localSec(9, 0)) {
  return counts.map((count, k) => ({ t: startSec + k * STEP, zc: [count], still: [k ? (stillValues[k] ?? 0.2) : null] }));
}
const firedTypes = (events) => events.filter((e) => e.fired).map((e) => e.type);

test('a rise of +15 people and +60% on two frames in a row raises one sudden-rise prompt', () => {
  const events = evaluate(framesFrom([10, 10, 30, 32, 33]), [ZONE], []);
  assert.deepEqual(firedTypes(events), ['surge']);
  assert.equal(events[0].k, 3);
  assert.match(events[0].why, /从 10 人升到 32 人/);
});

test('a single high frame is not enough: the rise must be confirmed on two frames', () => {
  assert.deepEqual(firedTypes(evaluate(framesFrom([10, 10, 30, 10, 10]), [ZONE], [])), []);
});

test('small streets do not alarm on 3→6 and busy streets do not alarm on 200→215', () => {
  assert.deepEqual(firedTypes(evaluate(framesFrom([3, 3, 6, 6, 6]), [ZONE], [])), []);
  assert.deepEqual(firedTypes(evaluate(framesFrom([200, 200, 215, 216, 217]), [ZONE], [])), []);
});

test('a still crowd of 12+ for at least 4 minutes raises a long-gathering prompt', () => {
  const counts = [20, 20, 20, 20, 20];
  const still = [null, 0.8, 0.8, 0.8, 0.8];
  const events = evaluate(framesFrom(counts, still), [ZONE], []);
  assert.deepEqual(firedTypes(events), ['dwell']);
  assert.ok((events[0].k - 0) * STEP >= DEFAULT_RULES.dwellMinutes * MINUTE);
});

test('people walking past (stillness 0.2–0.3) never count as a gathering', () => {
  assert.deepEqual(firedTypes(evaluate(framesFrom([40, 40, 40, 40, 40, 40], [null, 0.25, 0.3, 0.2, 0.28, 0.22]), [ZONE], [])), []);
});

test('queue and stage zones record the gathering but never prompt', () => {
  for (const wl of ['queue', 'stage']) {
    const events = evaluate(framesFrom([20, 20, 20, 20, 20], [null, 0.9, 0.9, 0.9, 0.9]), [{ ...ZONE, wl }], []);
    assert.equal(events.length, 1);
    assert.equal(events[0].fired, false);
    assert.match(events[0].suppressed, wl === 'queue' ? /排队区/ : /表演区/);
  }
});

test('an event period holds prompts inside it and lets them through outside it', () => {
  const periods = [{ label: '周末文化活动', start: '14:00', end: '16:00' }];
  const inside = evaluate(framesFrom([10, 10, 30, 32], [], localSec(14, 10)), [ZONE], periods);
  assert.equal(inside[0].fired, false);
  assert.match(inside[0].suppressed, /周末文化活动 14:00–16:00/);
  const outside = evaluate(framesFrom([10, 10, 30, 32], [], localSec(17, 0)), [ZONE], periods);
  assert.equal(outside[0].fired, true);
});

test('event periods may cross midnight', () => {
  const night = [{ label: '夜市', start: '22:00', end: '02:00' }];
  assert.ok(inPeriod(localSec(23, 30), night));
  assert.ok(inPeriod(localSec(1, 15), night));
  assert.equal(inPeriod(localSec(12, 0), night), null);
});

test('the same zone and type is quiet for 15 minutes after a prompt', () => {
  const counts = Array(16).fill(20);
  const still = counts.map((_, k) => (k ? 0.9 : null));
  const dwell = evaluate(framesFrom(counts, still), [ZONE], []).filter((e) => e.type === 'dwell');
  assert.equal(dwell.length, 2);
  assert.equal((dwell[1].k - dwell[0].k) * STEP, Math.ceil((DEFAULT_RULES.cooldownMin * MINUTE) / STEP) * STEP);
});

test('editable rules take effect: a 500-person minimum removes the rise prompt', () => {
  const rules = { ...DEFAULT_RULES, surgeAbs: 500 };
  assert.deepEqual(firedTypes(evaluate(framesFrom([10, 10, 30, 32, 33]), [ZONE], [], rules)), []);
});

test('stillness is 1 for an unchanged crowd and drops when the crowd moves', () => {
  const grid = (cells) => ({ density: { gw: 4, gh: 1, data: Float32Array.from(cells) } });
  assert.equal(stillness(grid([1, 1, 0, 0]), grid([1, 1, 0, 0]), FULL, inZone), 1);
  const moved = stillness(grid([2, 0, 0, 0]), grid([0, 0, 0, 2]), FULL, inZone);
  assert.ok(moved < 0.3, `moved crowd stillness ${moved}`);
  assert.equal(stillness(grid([0, 0, 0, 0]), grid([0, 0, 0, 0]), FULL, inZone), null);
});
