import test from 'node:test';
import assert from 'node:assert/strict';
import { colours, colourSim, whiteBalance, family, CDIM, LDIM, layout, layoutSim } from '../lib/track.mjs';
import { track } from '../lib/library.mjs';

const solid = (w, h, top, bottom) => {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = y < h / 2 ? top : bottom, i = (y * w + x) * 4; rgba.set([...c, 255], i); }
  return { w, h, rgba };
};

test('colour signature: same outfit ~1, different top colour clearly lower', () => {
  const red = solid(40, 80, [220, 30, 30], [40, 60, 140]), red2 = solid(40, 80, [210, 40, 35], [45, 65, 150]), green = solid(40, 80, [30, 180, 40], [40, 60, 140]);
  const g = [1, 1, 1], box = [0, 0, 40, 80];
  const a = colours(red, box, g), b = colours(red2, box, g), c = colours(green, box, g);
  assert.equal(a.length, CDIM);
  assert.ok(colourSim(a, 0, b, 0) > 0.9);
  assert.ok(colourSim(a, 0, c, 0) < 0.6);
});

test('grey-world white balance pulls an orange night cast back towards grey', () => {
  const night = solid(20, 20, [200, 150, 90], [200, 150, 90]);
  const [r, g, b] = whiteBalance(night);
  assert.ok(r < 1 && b > 1 && Math.abs(200 * r - 90 * b) < 40);
});

test('families: people only match people, e-bikes match bicycles/motorcycles, bags match bags', () => {
  assert.equal(family('person'), 'person');
  assert.equal(family('bicycle'), family('motorcycle'));
  assert.equal(family('suitcase'), family('backpack'));
});

test('track keeps confident hits in time order and collapses weaker ones', () => {
  const v = (x) => { const a = new Float32Array(512); a[0] = x; a[1] = Math.sqrt(1 - x * x); return a; };
  const col = new Float32Array(CDIM).fill(1 / 15);
  const lay = new Float32Array(LDIM);
  const img = (id, time, x, kind = 'person') => ({ id, time, h: 1, camera: id, regions: [{ kind, box: [0, 0, 1, 1] }], vectors: v(x), colours: col, layouts: lay });
  const lib = { images: [img('b', '2026-12-18T10:05:00+08:00', 0.99), img('a', '2026-12-18T09:00:00+08:00', 0.98), img('c', '2026-12-18T08:00:00+08:00', 0.8), img('d', '2026-12-18T07:00:00+08:00', 0.2), img('e', '2026-12-18T07:00:00+08:00', 1, 'suitcase')] };
  // each image is its own camera here; z is relative to the pool of 4 person images
  const r = track(lib, { kind: 'person', vec: v(1), col, lay }, { th: { z: 0.5, zPossible: 0, minHeight: 0 } });
  assert.deepEqual(r.hits.map((h) => h.e.id), ['a', 'b']);
  assert.ok(r.hits.every((h, i, a) => !i || a[i - 1].e.time <= h.e.time));
  assert.ok(!r.hits.concat(r.possible).some((h) => h.e.id === 'e' || h.e.id === 'd'));
});

test('colour layout: same top/bottom colours in the same place match, swapped places do not', () => {
  const a = solid(30, 80, [220, 30, 30], [40, 60, 140]), b = solid(30, 80, [40, 60, 140], [220, 30, 30]);
  const g = [1, 1, 1], box = [0, 0, 30, 80];
  const la = layout(a, box, g), lb = layout(b, box, g);
  assert.ok(layoutSim(la, 0, la, 0) > 0.99);
  assert.ok(layoutSim(la, 0, lb, 0) < 0.4);
});
