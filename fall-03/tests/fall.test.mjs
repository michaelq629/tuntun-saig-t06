// 姿态判定与时序规则的单元测试（npm test）。用手写的关节点坐标模拟各种姿势。
import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, runSequence, DEFAULTS } from '../public/fall.js';

// 由几个关键点生成一个人：sh 肩、hip 髋、knee 膝、ank 踝、head 鼻（左右同点）
function person({ head, sh, hip, knee, ank }, score = 0.9) {
  const kp = Array.from({ length: 17 }, () => [0, 0, 0]);
  const put = (i, p) => { if (p) kp[i] = [p[0], p[1], 0.9]; };
  put(0, head); put(5, sh); put(6, sh); put(11, hip); put(12, hip); put(13, knee); put(14, knee); put(15, ank); put(16, ank);
  const pts = [head, sh, hip, knee, ank].filter(Boolean);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - 10, y0 = Math.min(...ys) - 10;
  return { box: [x0, y0, Math.max(...xs) + 10 - x0, Math.max(...ys) + 10 - y0], score, kp };
}
const STAND = person({ head: [100, 60], sh: [100, 100], hip: [100, 200], knee: [100, 285], ank: [100, 370] }); // 腿长约 1.7 倍躯干
const LIE = person({ head: [60, 300], sh: [100, 300], hip: [200, 305], knee: [260, 308], ank: [320, 310] });
const BEND = person({ head: [60, 215], sh: [100, 200], hip: [200, 200], knee: [200, 260], ank: [200, 320] }); // 弯腰系鞋带
const SQUAT = person({ head: [100, 70], sh: [100, 100], hip: [105, 185], knee: [135, 190], ank: [110, 225] });
const SIT_GROUND = person({ head: [100, 70], sh: [100, 100], hip: [100, 200], knee: [160, 205], ank: [220, 210] }); // 坐地伸腿
const KNEEL_PHOTO = person({ head: [100, 120], sh: [105, 150], hip: [130, 230], knee: [170, 250], ank: [120, 260] }); // 蹲拍

test('standing, sitting and squatting are not lying', () => {
  assert.equal(classify(STAND).pose, 'stand');
  assert.equal(classify(SQUAT).pose, 'squat');
  assert.notEqual(classify(SIT_GROUND).pose, 'lie');
  assert.notEqual(classify(KNEEL_PHOTO).pose, 'lie');
});
test('bending to tie a shoelace is not lying (legs stay upright)', () => {
  const c = classify(BEND);
  assert.notEqual(c.pose, 'lie');
  assert.equal(c.pose, 'bend');
});
test('a person flat on the ground is lying', () => {
  const c = classify(LIE);
  assert.equal(c.pose, 'lie');
  assert.ok(c.lie >= 0.9);
});
test('hidden legs: the box shape decides', () => {
  const p = person({ head: [60, 300], sh: [100, 300], hip: [200, 305] });
  assert.equal(classify(p).pose, 'lie');
});

const seq = (poses, dt = 1) => poses.map((p, i) => ({ t: i * dt, people: p ? [p] : [] }));
test('prompts once after lying for the hold time, latency ≤ hold + 1 frame', () => {
  const frames = seq([STAND, STAND, ...Array(14).fill(LIE)]);
  const { events } = runSequence(frames, DEFAULTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].since, 2);
  assert.equal(events[0].t, 12);
  assert.ok(events[0].latency >= 10 && events[0].latency <= 11);
});
test('lying shorter than the hold time never prompts', () => {
  assert.equal(runSequence(seq([STAND, ...Array(8).fill(LIE), STAND, STAND]), DEFAULTS).events.length, 0);
});
test('squatting, bending and sitting for a long time never prompt', () => {
  for (const p of [SQUAT, BEND, SIT_GROUND, KNEEL_PHOTO]) assert.equal(runSequence(seq(Array(30).fill(p)), DEFAULTS).events.length, 0);
});
test('one missed frame does not reset the timer; the hold time is adjustable', () => {
  const frames = seq([...Array(5).fill(LIE), null, ...Array(8).fill(LIE)]);
  assert.equal(runSequence(frames, DEFAULTS).events.length, 1);
  assert.equal(runSequence(seq(Array(6).fill(LIE)), { ...DEFAULTS, holdSec: 5 }).events.length, 1);
  assert.equal(runSequence(seq(Array(6).fill(LIE)), { ...DEFAULTS, holdSec: 10 }).events.length, 0);
});
test('a single stray lying frame is not confirmed (2-frame confirmation)', () => {
  const { perFrame } = runSequence(seq([STAND, LIE, STAND]), DEFAULTS);
  assert.equal(perFrame[1].people[0].down, 0);
});
