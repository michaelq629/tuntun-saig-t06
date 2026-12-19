export const DEFAULTS = {
  threshold: 0.6,
  k: 3, m: 4,
  cooldown: 6,
  around: 5,
};

export const groupScore = (r, g) => g.fight;
export function frameScore(r) {
  const gs = (r && r.groups) || [];
  return gs.length ? Math.max(...gs.map((g) => groupScore(r, g))) : 0;
}

export function bestGroup(r) {
  const gs = (r && r.groups) || [];
  return gs.length ? gs.reduce((a, b) => (groupScore(r, b) > groupScore(r, a) ? b : a)) : null;
}

export function runEvents(scores, o = {}) {
  const { threshold, m, cooldown, total } = { ...DEFAULTS, ...o };
  const k = total ? Math.min(o.k ?? DEFAULTS.k, total) : (o.k ?? DEFAULTS.k);
  const hot = scores.map((s) => s >= threshold);
  const events = [];
  let cur = null, calm = 0;
  for (let i = 0; i < scores.length; i++) {
    if (cur) {
      if (hot[i]) { calm = 0; cur.end = i; cur.peak = Math.max(cur.peak, scores[i]); } else if (++calm >= cooldown) cur = null;
      continue;
    }
    let n = 0; for (let j = Math.max(0, i - m + 1); j <= i; j++) n += hot[j] ? 1 : 0;
    if (hot[i] && n >= k) {
      let start = i; while (start > 0 && hot[start - 1]) start--;
      cur = { at: i, start, key: start, end: i, peak: scores[i] }; calm = 0; events.push(cur);
    }
  }
  return events;
}

export function contextFrames(at, total, around = DEFAULTS.around) {
  const before = [], after = [];
  for (let i = Math.max(0, at - around); i < at; i++) before.push(i);
  for (let i = at + 1; i <= Math.min(total - 1, at + around); i++) after.push(i);
  return { before, after };
}
