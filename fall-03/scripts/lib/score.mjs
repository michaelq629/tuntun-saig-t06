import fs from 'node:fs';
import path from 'node:path';
import { runSequence } from '../../public/fall.js';

export function loadSets(dir) {
  return fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'index.json'))).sort()
    .map((d) => ({ name: d, ...JSON.parse(fs.readFileSync(path.join(dir, d, 'index.json'), 'utf8')) })).filter((s) => s.label === 'fall' || s.label === 'normal');
}

export function score(sets, peopleOf, cfg) {
  const rows = sets.map((s) => {
    const frames = s.frames.map((f, i) => ({ t: i * (s.interval || 1), people: peopleOf(s.name, f) }));
    const { events } = runSequence(frames, cfg);
    const hit = events.length > 0;
    return { name: s.name, label: s.label, cond: s.cond, title: s.title, alerted: hit, ok: s.label === 'fall' ? hit : !hit, latency: hit ? events[0].latency : null, alertAt: hit ? events[0].t : null, events: events.length };
  });
  const falls = rows.filter((r) => r.label === 'fall'), normals = rows.filter((r) => r.label === 'normal');
  const lat = falls.filter((r) => r.latency != null).map((r) => r.latency);
  return {
    recall: falls.length ? falls.filter((r) => r.alerted).length / falls.length : null, falls: falls.length, fallsHit: falls.filter((r) => r.alerted).length,
    fpRate: normals.length ? normals.filter((r) => r.alerted).length / normals.length : null, normals: normals.length, normalsAlerted: normals.filter((r) => r.alerted).length,
    latencyMax: lat.length ? Math.max(...lat) : null, latencyAvg: lat.length ? Math.round((lat.reduce((a, b) => a + b, 0) / lat.length) * 10) / 10 : null,
    rows,
  };
}
