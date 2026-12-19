import test from 'node:test';
import assert from 'node:assert/strict';
import { inPoly, inZone, zoneCount, FULL } from '../../public/geometry.js';

const LEFT_HALF = [[0, 0], [0.5, 0], [0.5, 1], [0, 1]];

test('point-in-polygon works for inside and outside points', () => {
  assert.equal(inPoly(0.25, 0.5, LEFT_HALF), true);
  assert.equal(inPoly(0.75, 0.5, LEFT_HALF), false);
});

test('density counts add up the cells inside the zone', () => {
  const res = { method: 'density', density: { gw: 4, gh: 1, data: Float32Array.from([1, 2, 3, 4]) } };
  assert.equal(zoneCount(res, FULL), 10);
  assert.equal(zoneCount(res, LEFT_HALF), 3);
});

test('ordinary zones leave whitelisted areas out', () => {
  const res = { method: 'density', density: { gw: 4, gh: 1, data: Float32Array.from([1, 2, 3, 4]) } };
  assert.equal(zoneCount(res, FULL, [LEFT_HALF]), 7);
  assert.equal(inZone(0.25, 0.5, FULL, [LEFT_HALF]), false);
});

test('sparse scenes count person boxes by their foot point', () => {
  const res = { method: 'detector', w: 100, h: 100, boxes: [[10, 10, 10, 30], [70, 10, 10, 30], [20, 60, 10, 30]] };
  assert.equal(zoneCount(res, LEFT_HALF), 2);
});
