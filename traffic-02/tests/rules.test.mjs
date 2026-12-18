// Unit tests for the zone rules (run: npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { inPoly, counts, zoneHits } from '../public/rules.js';

const sq = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
const res = { w: 100, h: 100, dets: [
  { cls: 'motor', kind: 'car', box: [40, 40, 20, 20], score: 0.9 },      // foot (0.5, 0.6): inside
  { cls: 'nonmotor', kind: 'bicycle', box: [0, 0, 10, 10], score: 0.8 },  // foot (0.05, 0.1): outside
  { cls: 'person', box: [45, 10, 5, 10], score: 0.7 },
  { cls: 'person', box: [1, 0, 8, 8], score: 0.7, rider: true },
] };

test('point in polygon', () => {
  assert.equal(inPoly([0.5, 0.5], sq), true);
  assert.equal(inPoly([0.1, 0.5], sq), false);
});
test('riders count with their vehicle, not as pedestrians', () => {
  assert.deepEqual(counts(res), { motor: 1, nonmotor: 1, person: 1, riders: 1 });
});
test('vehicle with its ground point in a no-entry zone is a red prompt', () => {
  const hits = zoneHits(res, [{ type: 'noentry', points: sq }]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].det.kind, 'car');
  assert.equal(hits[0].level, 'red');
});
test('walking zone prompts only motor vehicles; pedestrians never prompt', () => {
  const all = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const hits = zoneHits(res, [{ type: 'walk', points: all }]);
  assert.deepEqual(hits.map((h) => [h.det.kind, h.level]), [['car', 'yellow']]);
});
