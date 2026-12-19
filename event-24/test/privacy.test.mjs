import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register, organiserView } from '../lib/signup.mjs';
import { moveClock, deleteNow, organiserSnapshot } from '../lib/events.mjs';
import { personalRecordCount, RED_LINE } from '../lib/privacy.mjs';
import { seedSignups } from '../lib/sample-event.mjs';
import { makeEvent, person, NOW } from './helpers.mjs';

test('red line: personal data is deleted automatically 72 h after the event; counts survive', () => {
  const event = makeEvent();
  seedSignups(event, NOW);
  moveClock(event, 'end', NOW);
  const before = organiserSnapshot(event, NOW).stats;
  assert.ok(personalRecordCount(event) > 0);
  const result = moveClock(event, 'purge', NOW);
  assert.ok(result.purged > 0);
  assert.equal(personalRecordCount(event), 0);
  assert.equal(event.registrations.length, 0);
  assert.ok(event.outbox.every((item) => !('to' in item) && !('text' in item) && !('registrationId' in item)));
  const after = organiserSnapshot(event, NOW);
  assert.equal(after.stats.confirmedSeats, before.confirmedSeats);
  assert.equal(after.stats.sent, before.sent);
  assert.doesNotMatch(JSON.stringify(event), /1390000\d{4}/);
});

test('after deletion nobody can sign up again', () => {
  const event = makeEvent();
  register(event, person(1), NOW);
  deleteNow(event, NOW);
  assert.throws(() => register(event, person(2), NOW), /deleted/);
});

test('the organiser only ever sees masked names and numbers', () => {
  const event = makeEvent();
  register(event, person(1, { name: '欧阳娜娜' }), NOW);
  const view = organiserView(event.registrations[0], event);
  assert.equal(view.phone, '137****1001');
  assert.equal(view.name, '欧**');
  const snapshot = JSON.stringify(organiserSnapshot(event, NOW).registrations);
  assert.doesNotMatch(snapshot, /13700001001/);
});

test('a new event never inherits another event\'s guests', () => {
  const first = makeEvent({}, { slug: 'aaaaaa' });
  seedSignups(first, NOW);
  const second = makeEvent({}, { slug: 'bbbbbb' });
  assert.equal(second.registrations.length, 0);
  assert.equal(second.outbox.length, 0);
});

test('the red-line sentence states the purpose, no export and the deletion time', () => {
  assert.match(RED_LINE.zh, /只用于本次活动/);
  assert.match(RED_LINE.zh, /不导出/);
  assert.match(RED_LINE.zh, /72 小时后系统自动删除/);
  assert.match(RED_LINE.en, /never exported/);
});

test('the server has no export, CSV or download route for sign-up data', () => {
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /export['"`]|\.csv|registrations\.json|text\/csv/);
  const routes = [...server.matchAll(/action === '([\w.-]+)'/g)].map((match) => match[1]);
  assert.ok(routes.every((name) => !/export|csv|download|list|dump/i.test(name)), routes.join(','));
});
