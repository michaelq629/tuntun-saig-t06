import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeAlert, createAlertLog, snapshotOf } from '../../lib/alerts.mjs';

const TINY_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const validAlert = (extra = {}) => ({ source: '05', type: '人数突增', level: 'orange', title: 'C04·街道中段 疑似人数突增（32人），请复核', count: 32, zone: '街道中段', detail: '5 分钟内从 10 人升到 32 人', ...extra });
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gather-alerts-'));

test('only #05 prompts are accepted', () => {
  assert.throws(() => normalizeAlert(validAlert({ source: '01' })), (e) => e.status === 400);
});

test('only rise (orange) and gathering (yellow) levels are accepted', () => {
  assert.throws(() => normalizeAlert(validAlert({ level: 'red' })), (e) => e.status === 400);
  assert.equal(normalizeAlert(validAlert({ level: 'yellow' })).level, 'yellow');
});

test('every prompt is stored as waiting for human review, with long fields clipped', () => {
  const alert = normalizeAlert(validAlert({ title: 'x'.repeat(500), confidence: 7, location: { x: 3, y: 0 } }));
  assert.equal(alert.status, '待人工复核');
  assert.equal(alert.title.length, 120);
  assert.equal(alert.confidence, 1);
  assert.deepEqual(alert.location, { x: 0.5, y: 0.52 });
});

test('snapshots must be small JPEG data URLs', () => {
  assert.equal(snapshotOf({ snapshot: TINY_JPEG }), TINY_JPEG);
  assert.equal(snapshotOf({ snapshot: 'data:image/png;base64,AAAA' }), null);
  assert.equal(snapshotOf({ snapshot: `data:image/jpeg;base64,${'A'.repeat(300000)}` }), null);
});

test('a prompt is appended to the log, its snapshot saved, and it is forwarded to the #10 board', async () => {
  const dataDir = tempDir();
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 201, json: async () => ({ id: 'B1' }) };
  };
  const log = createAlertLog({ dataDir, boardUrl: 'http://board.test/api/alerts', fetchImpl });
  const alert = await log.record(Buffer.from(JSON.stringify(validAlert({ snapshot: TINY_JPEG }))));
  assert.equal(alert.board, 'ok B1');
  assert.equal(sent[0].body.source, '05');
  assert.ok(fs.existsSync(log.snapPath(path.basename(alert.snap))));
  assert.deepEqual(log.list().map((a) => a.id), [alert.id]);
});

test('an unreachable board never loses the prompt', async () => {
  const log = createAlertLog({ dataDir: tempDir(), boardUrl: 'http://board.test', fetchImpl: async () => { throw Object.assign(new Error('down'), { name: 'TypeError' }); } });
  const alert = await log.record(Buffer.from(JSON.stringify(validAlert())));
  assert.match(alert.board, /未连接/);
  assert.equal(log.list().length, 1);
});

test('forwarding can be switched off per prompt or for the whole server', async () => {
  const neverCalled = async () => assert.fail('board must not be called');
  const perPrompt = createAlertLog({ dataDir: tempDir(), boardUrl: 'http://board.test', fetchImpl: neverCalled });
  assert.equal((await perPrompt.record(Buffer.from(JSON.stringify(validAlert({ forward: false }))))).board, 'off');
  const serverOff = createAlertLog({ dataDir: tempDir(), boardUrl: '', fetchImpl: neverCalled });
  assert.equal((await serverOff.record(Buffer.from(JSON.stringify(validAlert())))).board, 'off');
});

test('broken JSON is a 400, and snapshot names cannot escape the snaps folder', async () => {
  const log = createAlertLog({ dataDir: tempDir(), boardUrl: '' });
  await assert.rejects(log.record(Buffer.from('{oops')), (e) => e.status === 400);
  assert.equal(log.snapPath('../alerts.jsonl'), null);
});
