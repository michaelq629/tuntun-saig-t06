import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hits, overlap, DEFAULT_THRESHOLD } from '../public/rules.js';
import { squareBox, iou, resample } from '../lib/image.mjs';
import { POSITIVE, NEGATIVE } from '../lib/prompts.mjs';

process.env.BOARD_URL = '';
const { createAlert, listAlerts } = await import('../lib/alerts.mjs');

test('hits: only candidates at or above the threshold, best first, overlaps merged, at most 3', () => {
  const res = { cands: [
    { box: [0, 0, 100, 100], blade: 0.9, tight: [10, 10, 40, 40] },
    { box: [5, 5, 40, 40], blade: 0.8 },
    { box: [300, 300, 50, 50], blade: 0.6 },
    { box: [500, 0, 50, 50], blade: 0.3 },
    { box: [700, 0, 50, 50], blade: 0.55 }, { box: [900, 0, 50, 50], blade: 0.52 },
  ] };
  const h = hits(res, 0.5);
  assert.equal(h.length, 3);
  assert.deepEqual(h[0].box, [10, 10, 40, 40]);
  assert.deepEqual(h.map((x) => x.score), [0.9, 0.6, 0.55]);
  assert.equal(hits(res, 0.95).length, 0);
  assert.equal(hits(null).length, 0);
  assert.equal(DEFAULT_THRESHOLD, 0.5);
});

test('overlap is intersection over the smaller box', () => {
  assert.equal(overlap([0, 0, 10, 10], [0, 0, 100, 100]), 1);
  assert.equal(overlap([0, 0, 10, 10], [20, 20, 10, 10]), 0);
});

test('image helpers', () => {
  assert.deepEqual(squareBox([0, 0, 10, 20], 0), [-5, 0, 20, 20]);
  assert.equal(iou([0, 0, 10, 10], [0, 0, 10, 10]), 1);
  const src = { w: 4, h: 4, rgba: new Uint8ClampedArray(64).fill(200) };
  const r = resample(src, [0, 0, 4, 4], 2, 2);
  assert.equal(r.rgba.length, 16); assert.equal(r.rgba[0], 200); assert.equal(r.rgba[3], 255);
  assert.equal(resample(src, [10, 10, 4, 4], 1, 1).rgba[0], 124);
});

test('prompt vectors match the prompt list and are unit length', () => {
  const v = JSON.parse(fs.readFileSync(new URL('../lib/prompt-embeds.json', import.meta.url)));
  assert.equal(v.length, POSITIVE.length + Object.values(NEGATIVE).flat().length);
  for (const p of v) { assert.equal(p.v.length, 512); assert.ok(Math.abs(Math.hypot(...p.v) - 1) < 1e-3); }
  for (const k of ['umbrella', 'selfie', 'baguette', 'fan']) assert.ok(v.some((p) => p.k === k));
});

test('alerts: validated, never in the future, status stays awaiting review, board optional', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k06-'));
  const future = new Date(Date.now() + 864e5).toISOString();
  const rec = await createAlert(dir, { type: '疑似刀具', level: 'red', camera: 'C03', time: future, location: { x: 0.4, y: 0.6 }, title: '疑似刀具', confidence: 0.93, snapshot: 'data:image/jpeg;base64,/9j/AA==' });
  assert.equal(rec.source, '06'); assert.equal(rec.status, '待人工复核'); assert.equal(rec.count, null);
  assert.ok(Date.parse(rec.time) <= Date.now());
  assert.equal(rec.board, 'off'); assert.ok(rec.snap);
  await assert.rejects(createAlert(dir, { type: '其他', level: 'red' }));
  await assert.rejects(createAlert(dir, { type: '疑似刀具', level: 'purple' }));
  const bad = await createAlert(dir, { type: '疑似刀具', level: 'red', camera: 'X9', confidence: 7, location: { x: 3, y: 0 } });
  assert.equal(bad.camera, 'C01'); assert.equal(bad.confidence, 1); assert.deepEqual(bad.location, { x: 0.5, y: 0.5 });
  assert.equal(listAlerts(dir).length, 2);
});

test('sample labels: every picture has a label and the order’s look-alikes are all present', () => {
  const S = new URL('../samples/', import.meta.url).pathname;
  const conf = JSON.parse(fs.readFileSync(path.join(S, 'confuser', 'index.json')));
  const kinds = new Set(conf.items.map((i) => i.kind));
  for (const k of ['umbrella', 'selfie', 'baguette', 'fan']) assert.ok(kinds.has(k));
  assert.ok(conf.items.every((i) => i.blade === false));
  const blade = JSON.parse(fs.readFileSync(path.join(S, 'blade', 'index.json')));
  assert.ok(blade.items.every((i) => i.blade === true));
});

test('candidates: hands of the 2 largest people, waist of the largest, + up to 2 thin objects, nothing for umbrellas or bags', async () => {
  const { candidates, CFG } = await import('../lib/detect.mjs');
  const img = { w: 1000, h: 600 };
  const dets = [
    { kind: 'person', box: [100, 100, 100, 300], score: 0.9 }, { kind: 'person', box: [400, 100, 120, 400], score: 0.9 },
    { kind: 'person', box: [700, 100, 50, 150], score: 0.9 }, { kind: 'person', box: [0, 0, 10, 20], score: 0.9 },
    { kind: 'baseball bat', box: [420, 300, 20, 80], score: 0.5 }, { kind: 'umbrella', box: [600, 100, 50, 50], score: 0.6 },
    { kind: 'backpack', box: [300, 200, 50, 50], score: 0.7 }, { kind: 'cell phone', box: [150, 250, 10, 20], score: 0.3 }, { kind: 'toothbrush', box: [10, 10, 5, 30], score: 0.1 },
  ];
  const { persons, cands } = candidates(img, dets);
  assert.equal(persons.length, 3);
  assert.deepEqual(cands.filter((c) => c.person === 0).map((c) => c.src), ['hand', 'hand', 'waist']);
  assert.deepEqual(cands.filter((c) => c.person === 1).map((c) => `${c.src}${c.side}`), CFG.p1Both ? ['handB'] : ['handL', 'handR']);
  assert.equal(cands.filter((c) => c.src !== 'object').length, 2 + (CFG.handPersons - 1) * (CFG.p1Both ? 1 : 2) + CFG.waistPersons);
  assert.deepEqual(cands.filter((c) => c.src === 'object').map((c) => c.kind), ['baseball bat', 'cell phone']);
  assert.ok(cands.every((c) => c.box.length === 4 && c.box[2] === c.box[3]), 'all crops are square');
});

test('probe file: 512 weights, calibration chosen on the tuning set within half the false-alarm budget', () => {
  const p = JSON.parse(fs.readFileSync(new URL('../lib/probe.json', import.meta.url)));
  assert.equal(p.w.length, 512);
  assert.ok(p.calibration.fp <= 0.025 && p.calibration.t > 0.5 && p.calibration.t < 1);
  assert.ok(Math.abs(p.offset + Math.log(p.calibration.t / (1 - p.calibration.t))) < 1e-3, 'offset maps the cut-off to 50%');
});

test('score(): partial-view prompts count as blade and set the partial flag; reports what it looks more like', async () => {
  const { score } = await import('../lib/detect.mjs');
  const one = (k) => { const v = new Float32Array(512); v[k] = 1; return v; };
  const prompts = [{ k: 'blade', t: '刀', v: one(0) }, { k: 'partial', t: '露出的刀柄', v: one(1) }, { k: 'umbrella', t: '雨伞', v: one(2) }, { k: 'other', t: '行人', v: one(3) }];
  const r1 = score(one(1), prompts);
  assert.ok(r1.blade > 0.9 && r1.partial);
  const r2 = score(one(2), prompts);
  assert.ok(r2.blade < 0.1 && r2.alt === 'umbrella' && r2.altT === '雨伞');
});
