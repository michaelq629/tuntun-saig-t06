// Events over a picture sequence, shared by the browser (sample sequences) and Node (self-test).
// A vehicle is followed from frame to frame (box overlap or nearby centre), so one vehicle that stays in a
// no-entry zone gives ONE prompt, not one per frame.
import { zoneHits, isVehicle, iou } from './rules.js';

export const SEQ = {
  confirm: 2,     // frames a vehicle must be seen inside the zone before the prompt (cuts one-frame mistakes)
  maxGap: 2,      // frames a vehicle may be missed before its track ends
};

// Greedy frame-to-frame matching of vehicles: overlap first, then centre distance relative to box size.
export function track(frames) {
  let next = 1;
  const live = []; // { id, det, last }
  return frames.map((f, fi) => {
    const out = new Map();
    const vehicles = f.dets.filter(isVehicle);
    const pairs = [];
    for (const t of live) {
      if (fi - t.last > SEQ.maxGap + 1) continue;
      vehicles.forEach((d, di) => {
        const o = iou(t.det.box, d.box);
        const [ax, ay] = centre(t.det.box), [bx, by] = centre(d.box);
        const dist = Math.hypot(ax - bx, ay - by) / Math.max(t.det.box[2], t.det.box[3], d.box[2], d.box[3]);
        if (o > 0.1 || dist < 1.5) pairs.push({ t, di, s: o + 1 / (1 + dist) });
      });
    }
    pairs.sort((a, b) => b.s - a.s);
    const usedT = new Set(), usedD = new Set();
    for (const p of pairs) {
      if (usedT.has(p.t) || usedD.has(p.di)) continue;
      usedT.add(p.t); usedD.add(p.di);
      p.t.det = vehicles[p.di]; p.t.last = fi; out.set(vehicles[p.di], p.t.id);
    }
    vehicles.forEach((d, di) => { if (!usedD.has(di)) { const t = { id: next++, det: d, last: fi }; live.push(t); out.set(d, t.id); } });
    return out; // det → track id
  });
}
const centre = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];

// Prompts for a sequence: the first time a tracked vehicle has been inside a zone for `confirm` frames in a row.
// 为什么连续 2 帧才提示：单帧的误检（阴影、海报）很少在下一帧同一位置重复出现，要求连续 2 帧可去掉大部分误报；
// 同一跟踪编号只提示一次，避免车停在禁行区时每帧都报。
export function runSequence(frames, zones, { confirm = SEQ.confirm } = {}) {
  const ids = track(frames);
  const streak = new Map(), prompted = new Set(), prompts = [];
  frames.forEach((f, fi) => {
    const seen = new Set();
    for (const h of zoneHits(f, zones)) {
      const key = `${ids[fi].get(h.det)}|${zones.indexOf(h.zone)}`;
      seen.add(key);
      const n = (streak.get(key) || 0) + 1; streak.set(key, n);
      if (n >= confirm && !prompted.has(key)) { prompted.add(key); prompts.push({ frame: fi, track: ids[fi].get(h.det), zone: zones.indexOf(h.zone), hit: h }); }
    }
    for (const k of streak.keys()) if (!seen.has(k)) streak.set(k, 0);
  });
  return prompts;
}

// Score prompts against hand labels: label.events = [{ from, to, zone }] — frames in which a labelled vehicle is
// inside that zone. A prompt within an event's frames (or one frame after, for the confirmation delay) finds it;
// a second prompt for an already-found event is a duplicate; a prompt matching no event is a false alarm.
export function scoreSequence(prompts, label, seconds) {
  const found = new Set();
  let falseAlarms = 0, duplicates = 0;
  for (const p of prompts) {
    const e = label.events.findIndex((ev) => ev.zone === p.zone && p.frame >= ev.from && p.frame <= ev.to + SEQ.confirm - 1);
    if (e < 0) falseAlarms++;
    else if (found.has(e)) duplicates++;
    else found.add(e);
  }
  return { events: label.events.length, found: found.size, falseAlarms, duplicates, seconds, prompts: prompts.map((p) => p.frame) };
}
