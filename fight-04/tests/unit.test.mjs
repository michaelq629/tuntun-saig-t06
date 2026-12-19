import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS, frameScore, groupScore, runEvents, contextFrames } from '../public/rules.js';
import { iou, resample } from '../lib/image.mjs';
import { POOL } from '../lib/prompts.mjs';

process.env.BOARD_URL = '';
const { groupPersons, groupCrop, score, PROMPTS } = await import('../lib/detect.mjs');
const { createAlert, listAlerts } = await import('../lib/alerts.mjs');

test('runEvents: needs k of the last m pictures, fires once per event, cooldown before the next', () => {
  const t = DEFAULTS.threshold;
  assert.deepEqual(runEvents([0, 0, t, 0, 0]), []);
  const ev = runEvents([0, 0, t, t, t, t, 0, 0, 0, 0, 0, 0, 0, t, t, t]);
  assert.equal(ev.length, 2);
  assert.equal(ev[0].at, 4); assert.equal(ev[0].start, 2); assert.equal(ev[0].end, 5);
  assert.equal(ev[1].at, 15);
  assert.equal(runEvents([t, t, 0, t, 0, t, 0, 0, t]).length, 1);
  assert.equal(runEvents([t, 0, t], { k: 2, m: 3 })[0].at, 2);
  assert.equal(runEvents([t, 0, t]).length, 0);
  assert.equal(runEvents([t, t, 0, t])[0].at, 3);
});

test('runEvents: a single uploaded picture can prompt (k capped by the known total)', () => {
  assert.equal(runEvents([0.9], { total: 1 }).length, 1);
  assert.equal(runEvents([0.9, 0.9], { total: 2 }).length, 1);
  assert.equal(runEvents([0.2], { total: 1 }).length, 0);
  assert.equal(runEvents([0.9]).length, 0);
});

test('contextFrames: 5 before and 5 after, clipped at the edges', () => {
  assert.deepEqual(contextFrames(8, 16), { before: [3, 4, 5, 6, 7], after: [9, 10, 11, 12, 13] });
  assert.deepEqual(contextFrames(2, 16).before, [0, 1]);
  assert.deepEqual(contextFrames(14, 16).after, [15]);
  assert.equal(DEFAULTS.around, 5);
});

test('frameScore: best group; no group of two or more → 0 (no model run)', () => {
  assert.equal(frameScore({ groups: [{ fight: 0.9 }, { fight: 0.2 }] }), 0.9);
  assert.equal(groupScore({}, { fight: 0.4 }), 0.4);
  assert.equal(frameScore({ groups: [] }), 0);
  assert.equal(frameScore(null), 0);
});

test('groupPersons: close people of similar size form a group; nearer groups rank first', () => {
  const P = (x, y, w, h) => ({ box: [x, y, w, h], score: 0.9 });
  const g = groupPersons([P(100, 100, 80, 200), P(190, 100, 80, 200), P(600, 20, 20, 50), P(625, 20, 20, 50), P(650, 20, 20, 50), P(900, 100, 80, 200)]);
  assert.equal(g.length, 1);
  assert.equal(g[0].n, 2); assert.deepEqual(g[0].box, [100, 100, 170, 200]);
  assert.equal(groupPersons([P(100, 100, 80, 200), P(190, 100, 30, 60)]).length, 0);
  const w = groupPersons([P(100, 100, 220, 200)]);
  assert.equal(w.length, 1); assert.equal(w[0].wide, true);
  const c = groupCrop([100, 100, 100, 200], { w: 1000, h: 800 });
  assert.equal(c[2], c[3]); assert.equal(c[2], 360);
  assert.equal(groupCrop([0, 0, 900, 700], { w: 1000, h: 800 })[2], 1000);
});

test('prompt vectors: every kind named in the order is an option, vectors are unit length', () => {
  for (const k of ['fight', 'play', 'hug', 'dance', 'perform']) assert.ok(POOL[k]?.length >= 4, k);
  assert.equal(PROMPTS.length, Object.values(POOL).flat().length);
  for (const p of PROMPTS) { assert.equal(p.v.length, 512); assert.ok(Math.abs(Math.hypot(...p.v) - 1) < 1e-3); }
  const s = score(Float32Array.from(PROMPTS.find((p) => p.k === 'fight').v));
  assert.ok(s.fight > 0.5); assert.notEqual(s.alt, 'fight');
});

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`;
test('alerts: 1–11 snapshots, exactly one trigger, status always awaiting review, no future time', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f04-'));
  const frames = [...[3, 4, 5, 6, 7].map((i) => ({ i, role: 'before', score: 0.2, img: JPEG })), { i: 8, role: 'trigger', score: 0.9, img: JPEG }, ...[9, 10, 11, 12, 13].map((i) => ({ i, role: 'after', score: 0.8, img: JPEG }))];
  const rec = await createAlert(dir, { level: 'red', camera: 'C03', time: '2999-01-01T00:00:00Z', title: '疑似<script>', confidence: 1.5, seq: 'a_f01', frames });
  assert.equal(rec.status, '待人工复核');
  assert.equal(rec.frames.length, 11);
  assert.ok(Date.parse(rec.time) <= Date.now());
  assert.equal(rec.confidence, 1);
  assert.ok(!rec.title.includes('<'));
  assert.ok(fs.existsSync(path.join(dir, 'snaps', rec.id, 't0008.jpg')));
  assert.equal(listAlerts(dir)[0].id, rec.id);
  await assert.rejects(createAlert(dir, { level: 'red', frames: frames.map((f) => ({ ...f, role: 'before' })) }), /触发帧/);
  await assert.rejects(createAlert(dir, { level: 'red', frames: [...frames, frames[0]] }), /1–11/);
  await assert.rejects(createAlert(dir, { level: 'purple', frames }), /level/);
  await assert.rejects(createAlert(dir, { level: 'red', frames: [{ i: 1, role: 'trigger', img: 'data:image/png;base64,AAAA' }] }), /JPEG/);
  assert.deepEqual(Object.keys(rec).filter((k) => /face|name|id_?card|identity/i.test(k)), []);
});

test('image helpers', () => {
  assert.equal(iou([0, 0, 10, 10], [0, 0, 10, 10]), 1);
  const src = { w: 4, h: 4, rgba: new Uint8ClampedArray(64).fill(200) };
  assert.equal(resample(src, [0, 0, 4, 4], 2, 2).rgba[0], 200);
  assert.equal(resample(src, [10, 10, 4, 4], 1, 1).rgba[0], 124);
});

test('served pages stamp ?v= on assets and ES-module imports (Cloudflare caches JS/CSS)', async () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const stamp = (t, v) => t.replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:js|css))"/g, `$1$2?v=${v}"`).replace(/(\bfrom\s*|\bimport\(\s*)'((?:\/|\.\/)[\w./-]+\.js)'/g, `$1'$2?v=${v}'`);
  assert.match(stamp(html, 'abc'), /src="\/app\.js\?v=abc"/);
  assert.match(stamp(html, 'abc'), /href="\/style\.css\?v=abc"/);
  const out = stamp(js, 'abc');
  assert.ok(!/from '\/[\w./-]+\.js'/.test(out), 'every import carries ?v=');
  for (const f of fs.readdirSync(new URL('../public/', import.meta.url))) {
    if (!/\.(html|css|js)$/.test(f)) continue;
    const t = fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
    assert.ok(!/(src|href)="https?:\/\//.test(t) && !/@import|fonts\.googleapis|cdn\./.test(t), f);
  }
});

test('fp32 blend: half zero-shot, half classifier; score file loads with the blended column', async () => {
  const { blendFight, HEAD } = await import('../lib/head.mjs');
  const { loadFp32Scores, isFp32 } = await import('../lib/scorefile.mjs');
  assert.ok(HEAD && HEAD.w.length === 512 && HEAD.blend === 0.5);
  const zero = new Float32Array(512), H = { ...HEAD, b: 0 };
  const p = 0.8, expect = 1 / (1 + Math.exp(-0.5 * Math.log(p / (1 - p))));
  assert.ok(Math.abs(blendFight(p, zero, H) - expect) < 1e-9);
  assert.ok(isFp32('clip-vision.onnx') && !isFp32('clip-vision.int8.onnx'));
  const S = loadFp32Scores();
  assert.ok(S && S.size > 2000);
  const any = [...S.values()].find(Boolean);
  assert.ok(any.fight >= 0 && any.fight <= 1 && any.zs >= 0 && any.box.length === 4);
});
