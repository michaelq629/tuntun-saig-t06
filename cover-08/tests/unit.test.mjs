import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSettings, inPeriod, gate, persistence, updateTracks, trackStats, decide, hits, clock, beijingToday, DEFAULTS } from '../public/rules.js';
import { createCameras } from '../lib/cameras.mjs';
import { headBox, bodyBox, decodePersons } from '../lib/detect.mjs';

const S = (o = {}) => cleanSettings({ ...DEFAULTS, enabled: true, ...o });
const at = (hhmm) => new Date(beijingToday(hhmm, Date.UTC(2026, 11, 18, 4)));
const person = (cover, bundle) => ({ box: [100, 100, 80, 240], score: 0.9, head: { box: [100, 90, 60, 60], cover }, body: { box: [60, 90, 200, 260], bundle } });

test('默认关闭；非法设置回到默认', () => {
  assert.equal(cleanSettings({}).enabled, false);
  assert.equal(cleanSettings({ enabled: 'yes' }).enabled, false);
  const s = cleanSettings({ periods: [{ start: '25:00', end: '06:00', days: [1] }, { start: '22:00', end: '22:00', days: [1] }, { start: '08:00', end: '09:00', days: [] }], durationSec: -5, coverThr: 3 });
  assert.equal(s.periods.length, 0);
  assert.equal(s.durationSec, 0);
  assert.equal(s.coverThr, 0.95);
});

test('跨午夜时段属于开始那天', () => {
  const p = { start: '22:00', end: '06:00', days: [5] };
  assert.equal(inPeriod(p, { day: 5, min: 23 * 60 }), true);
  assert.equal(inPeriod(p, { day: 6, min: 3 * 60 }), true);
  assert.equal(inPeriod(p, { day: 5, min: 3 * 60 }), false);
  assert.equal(inPeriod(p, { day: 6, min: 6 * 60 }), false);
  assert.equal(inPeriod({ start: '09:00', end: '11:00', days: [5] }, { day: 5, min: 10 * 60 }), true);
});

test('时段按北京时间，和服务器时区无关', () => {
  const c = clock(new Date(Date.UTC(2026, 11, 18, 15, 30)));
  assert.deepEqual(c, { day: 5, min: 23 * 60 + 30 });
  assert.deepEqual(clock(at('23:00')), { day: 5, min: 23 * 60 });
});

test('三道门：开关、时段', () => {
  assert.equal(gate(S({ enabled: false }), at('23:00')).why, 'off');
  assert.equal(gate(S(), at('14:00')).why, 'outside');
  assert.equal(gate(S({ periods: [] }), at('23:00')).why, 'noperiod');
  assert.equal(gate(S(), at('23:00')).active, true);
  assert.equal(gate(S({ periods: [{ start: '13:00', end: '15:00', days: [5] }, { start: '22:00', end: '06:00', days: [0] }] }), at('14:00')).active, true);
});

test('未开启时段：不提示，只给原因', () => {
  const d = decide({ settings: S(), when: at('14:00'), res: { persons: [person(0.99, 0.99)] } });
  assert.equal(d.kind, 'outside');
  assert.equal(d.zh, '未开启时段，不提示');
  assert.deepEqual(d.prompts, []);
});

function run(seq, s = S()) {
  const cams = createCameras(); let out;
  for (const [t, cover, box = [100, 100, 80, 240]] of seq) out = cams.step({ camera: 'C01', at: at('23:00').getTime() + t * 1000, res: { persons: [{ ...person(cover, 0.1), box }] }, settings: s });
  return out;
}
test('持续停留：同一位置 ≥3 帧、≥70% 遮面、满时长才提示', () => {
  assert.equal(run([[0, 0.99], [15, 0.99]]).decision.kind, 'waiting');
  const d = run([[0, 0.99], [15, 0.99], [30, 0.99]]).decision;
  assert.equal(d.kind, 'prompt'); assert.deepEqual(d.prompts, ['cover']); assert.equal(d.per.spanSec, 30);
  assert.equal(run([[0, 0.99], [30, 0.99]]).decision.kind, 'waiting');
  assert.equal(run([[0, 0.99], [10, 0.1], [20, 0.1], [30, 0.99]]).decision.kind, 'waiting');
  assert.equal(run([[0, 0.99], [15, 0.99], [30, 0.99], [45, 0.99]]).decision.kind, 'none');
  assert.equal(run([[0, 0.99], [100, 0.99], [115, 0.99], [130, 0.99]]).decision.per.spanSec, 30);
});
test('跟踪只看人框重叠：换了位置就是另一条轨迹', () => {
  const far = [600, 100, 80, 240];
  assert.equal(run([[0, 0.99], [15, 0.99], [30, 0.99, far]]).decision.kind, 'waiting');
  const t = updateTracks([], [{ box: [0, 0, 10, 10], cover: true }, { box: [50, 0, 10, 10], cover: false }], 0, S(), ((n) => () => `T${++n}`)(0));
  assert.deepEqual(t.ids, ['T1', 'T2']);
  const t2 = updateTracks(t.tracks, [{ box: [51, 0, 10, 10], cover: true }], 10000, S());
  assert.deepEqual(t2.ids, ['T2']);
  assert.equal(trackStats(t2.tracks.find((x) => x.id === 'T2'), S()).frac, 0.5);
  assert.equal(persistence(t2.tracks, t2.ids, S()).id, 'T2');
});

test('超大包裹单张即提示，短时间内同一摄像头不重复', () => {
  const res = { persons: [person(0.1, 0.9)] };
  assert.deepEqual(decide({ settings: S(), when: at('23:00'), res }).prompts, ['bundle']);
  assert.deepEqual(decide({ settings: S(), when: at('23:00'), res, recentBundle: true }).prompts, []);
});

test('阈值：口罩/帽子这种低概率不算', () => {
  const h = hits({ persons: [person(DEFAULTS.coverThr - 0.01, DEFAULTS.bundleThr - 0.01), { box: [0, 0, 10, 10], small: true }] }, DEFAULTS);
  assert.equal(h.cover.length + h.bundle.length, 0);
});

test('局部图位置：头部在人框顶部，身体图包住整个人', () => {
  const [x, y, w, h] = headBox([100, 100, 80, 240]);
  assert.ok(y < 100 + 240 * 0.2 && y + h > 100 && x < 140 && x + w > 140);
  const b = bodyBox([100, 100, 80, 240]);
  assert.ok(b[0] < 100 && b[0] + b[2] > 180 && b[1] <= 100 && b[1] + b[3] >= 340);
});

test('YOLOX 解码：只取 person 类，按置信度过滤', () => {
  const S2 = 64, n = (S2 / 8) ** 2 + (S2 / 16) ** 2 + (S2 / 32) ** 2, d = new Float32Array(n * 85);
  d.set([0.5, 0.5, Math.log(2), Math.log(4), 0.9, 0.9], 0);
  d.set([0.5, 0.5, 0, 0, 0.9, 0.01], 85);
  d.set([0.5, 0.5, 0, 0, 0.9, 0], 170); d[170 + 5 + 28] = 0.9;
  const out = decodePersons(d, 1, { w: 64, h: 64 }, S2, 0.3);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].box, [0, 0, 12, 20]);
});

test('红线：输出里没有身份和衣着字段', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../lib/detect.mjs', import.meta.url), 'utf8') + fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.ok(!/face_?id|identity\s*:|gender|ethnicity|religion\s*:/i.test(src));
  const all = ['server.mjs', 'lib/detect.mjs', 'lib/prompts.mjs', 'lib/store.mjs', 'public/rules.js', 'public/app.js', 'public/index.html', 'public/guide.html', 'README.md']
    .map((f) => { try { return fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'); } catch { return ''; } }).join('\n');
  assert.ok(!all.includes('奇装' + '异服'), '旧题名不得出现');
});
