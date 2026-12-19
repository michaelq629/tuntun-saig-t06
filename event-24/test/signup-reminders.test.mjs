import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register, cancel, checkIn, validateRegistration, seatsTaken, SignupError } from '../lib/signup.mjs';
import { tick, moveClock, eventNow } from '../lib/events.mjs';
import { scheduledTimes } from '../lib/reminders.mjs';
import { seedSignups } from '../lib/sample-event.mjs';
import { HOUR_MS, MINUTE_MS } from '../lib/china-time.mjs';
import { makeEvent, person, seededRandom, NOW } from './helpers.mjs';

const sentOf = (event, kind) => event.outbox.filter((item) => item.kind === kind).length;

test('the form refuses missing consent, bad phones, bad party sizes and empty names', () => {
  const bad = [{ hasConsent: false }, { hasConsent: 'yes' }, { phone: '12345' }, { phone: '23800001111' }, { partySize: 0 }, { partySize: 4 }, { partySize: 1.5 }, { name: '   ' }, { name: '名'.repeat(21) }];
  for (const change of bad) assert.throws(() => validateRegistration(person(1, change)), SignupError, JSON.stringify(change));
  assert.equal(validateRegistration(person(1, { name: '<b>王</b>', phone: '138 0000-1111' })).phone, '13800001111');
  assert.equal(validateRegistration(person(1, { name: '<b>王</b>' })).name, 'b王/b');
});

test('consent errors point at the checkbox so the form can highlight it', () => {
  try {
    validateRegistration(person(1, { hasConsent: false }));
    assert.fail('should throw');
  } catch (error) {
    assert.equal(error.field, 'hasConsent');
    assert.match(error.zh, /仅用于本次活动/);
  }
});

test('rubric 30: confirmations go out at once and 3 reminders are scheduled at T-24h, T-2h and end+1h', () => {
  const event = makeEvent();
  const { registration } = register(event, person(1), NOW, { random: seededRandom() });
  const times = scheduledTimes(event.plan);
  assert.equal(registration.status, 'confirmed');
  assert.equal(sentOf(event, 'confirm'), 1);
  assert.match(event.outbox[0].text, new RegExp(registration.code));
  const due = Object.fromEntries(event.reminders.filter((item) => item.kind !== 'confirm').map((item) => [item.kind, item.dueAt]));
  assert.deepEqual(due, { t24: event.plan.startAt - 24 * HOUR_MS, t2: event.plan.startAt - 2 * HOUR_MS, thanks: event.plan.endAt + HOUR_MS });
  assert.deepEqual(due, times);
});

test('capacity counts seats; the overflow goes to the waitlist in order', () => {
  const event = makeEvent({ capacity: 5 });
  const random = seededRandom();
  register(event, person(1, { partySize: 3 }), NOW, { random });
  register(event, person(2, { partySize: 2 }), NOW + 1, { random });
  const third = register(event, person(3), NOW + 2, { random }).registration;
  const fourth = register(event, person(4, { partySize: 2 }), NOW + 3, { random }).registration;
  assert.equal(seatsTaken(event), 5);
  assert.equal(third.status, 'waitlist');
  assert.equal(fourth.status, 'waitlist');
  assert.equal(sentOf(event, 'waitlist'), 2);
  assert.match(event.outbox.at(-1).text, /候补第 2 位/);
});

test('the same phone cannot take two places', () => {
  const event = makeEvent();
  const first = register(event, person(1), NOW).registration;
  const again = register(event, person(1, { name: '别名', partySize: 3 }), NOW);
  assert.equal(again.isDuplicate, true);
  assert.equal(again.registration.id, first.id);
  assert.equal(event.registrations.length, 1);
});

test('a cancellation promotes the first waitlisted booking that fits and texts them', () => {
  const event = makeEvent({ capacity: 5 });
  const random = seededRandom();
  const big = register(event, person(1, { partySize: 3 }), NOW, { random }).registration;
  register(event, person(2, { partySize: 2 }), NOW, { random });
  const waitingPair = register(event, person(3, { partySize: 3 }), NOW + 1, { random }).registration;
  const waitingSolo = register(event, person(4), NOW + 2, { random }).registration;
  const result = cancel(event, big.code, NOW + 3);
  assert.deepEqual(result.promoted.map((item) => item.id), [waitingPair.id]);
  assert.equal(waitingSolo.status, 'waitlist');
  assert.equal(sentOf(event, 'promoted'), 1);
  assert.equal(event.reminders.filter((item) => item.registrationId === big.id && item.status === 'scheduled').length, 0);
});

test('a late sign-up skips the 24-hour reminder instead of sending it late', () => {
  const event = makeEvent();
  const lateAt = event.plan.startAt - 20 * HOUR_MS;
  event.plan.signupDeadlineAt = event.plan.startAt;
  register(event, person(1), lateAt);
  const kinds = Object.fromEntries(event.reminders.map((item) => [item.kind, item.status]));
  assert.equal(kinds.t24, 'skipped');
  assert.equal(kinds.t2, 'scheduled');
});

test('the scheduler sends each reminder exactly once, at its time', () => {
  const event = makeEvent();
  seedSignups(event, NOW, { random: seededRandom() });
  const confirmed = event.registrations.filter((item) => item.status === 'confirmed').length;
  const realNow = NOW;
  const at = (epoch) => epoch - eventNow(event, realNow) + realNow;
  assert.equal(tick(event, at(event.plan.startAt - 24 * HOUR_MS - MINUTE_MS)).sent.length, 0);
  assert.equal(tick(event, at(event.plan.startAt - 24 * HOUR_MS)).sent.length, confirmed);
  assert.equal(tick(event, at(event.plan.startAt - 24 * HOUR_MS + 15_000)).sent.length, 0);
  assert.equal(tick(event, at(event.plan.startAt - 2 * HOUR_MS)).sent.length, confirmed);
  assert.equal(tick(event, at(event.plan.endAt + HOUR_MS)).sent.length, confirmed);
  assert.equal(tick(event, at(event.plan.endAt + 2 * HOUR_MS)).sent.length, 0);
  assert.ok(event.outbox.every((item) => item.lateMs === 0));
});

test('simulated time: jumping forward delivers what fell due, in order, and never twice', () => {
  const event = makeEvent();
  seedSignups(event, NOW, { random: seededRandom() });
  const confirmed = event.registrations.filter((item) => item.status === 'confirmed').length;
  assert.equal(moveClock(event, 't24', NOW).sent.length, confirmed);
  assert.equal(moveClock(event, 't2', NOW).sent.length, confirmed);
  assert.equal(moveClock(event, 'end', NOW).sent.length, confirmed);
  assert.equal(tick(event, NOW).sent.length, 0);
  assert.throws(() => moveClock(event, 't24', NOW), SignupError);
  const sentTimes = event.outbox.filter((item) => item.kind === 't2').map((item) => item.sentAt);
  assert.ok(sentTimes.every((sentAt) => sentAt === event.plan.startAt - 2 * HOUR_MS));
  moveClock(event, 'reset', NOW);
  assert.equal(event.clockOffsetMs, 0);
});

test('jumping straight past the event sends t24, t2 and thanks in one go', () => {
  const event = makeEvent();
  seedSignups(event, NOW, { random: seededRandom() });
  const result = moveClock(event, 'end', NOW);
  const kinds = result.sent.map((item) => item.kind);
  assert.equal(kinds.filter((kind) => kind === 't24').length, kinds.filter((kind) => kind === 'thanks').length);
  assert.ok(kinds.indexOf('t24') < kinds.indexOf('t2') && kinds.indexOf('t2') < kinds.indexOf('thanks'));
});

test('the rain decision changes the 24-hour reminder text', () => {
  const event = makeEvent();
  register(event, person(1), NOW);
  event.isRainPlanOn = true;
  moveClock(event, 't24', NOW);
  assert.match(event.outbox.find((item) => item.kind === 't24').text, /雨天方案/);
});

test('sign-up closes at the deadline and check-in only opens on the day', () => {
  const event = makeEvent();
  const { registration } = register(event, person(1), NOW);
  assert.throws(() => register(event, person(2), event.plan.signupDeadlineAt + 1), /closed/);
  assert.throws(() => checkIn(event, registration.code, NOW), SignupError);
  assert.equal(checkIn(event, registration.code.toLowerCase(), event.plan.startAt).checkedInAt, event.plan.startAt);
  assert.throws(() => checkIn(event, 'ZZZZZZ', event.plan.startAt), /No booking/);
});
