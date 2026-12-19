const TRACK_MIN_IOU = 0.3;
const MAX_PERIODS = 6;
export const DEFAULTS = {
  enabled: false,
  periods: [{ start: '22:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] }],
  durationSec: 30,
  maxGapSec: 60,
  minFrames: 3,
  minCoverFrac: 0.7,
  coverThr: 0.825,
  bundleThr: 0.65,
};
export function setDefaultThresholds({ cover, bundle } = {}) { if (cover) DEFAULTS.coverThr = cover; if (bundle) DEFAULTS.bundleThr = bundle; }
export const DAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];
export const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const clamp = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);

export function cleanSettings(s = {}) {
  const periods = (Array.isArray(s.periods) ? s.periods : DEFAULTS.periods).slice(0, MAX_PERIODS)
    .filter((p) => p && HHMM.test(p.start) && HHMM.test(p.end) && p.start !== p.end)
    .map((p) => ({ start: p.start, end: p.end, days: [...new Set((Array.isArray(p.days) ? p.days : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort() }))
    .filter((p) => p.days.length);
  return {
    enabled: s.enabled === true,
    periods,
    durationSec: Math.round(clamp(s.durationSec, 0, 3600, DEFAULTS.durationSec)),
    maxGapSec: Math.round(clamp(s.maxGapSec, 5, 3600, DEFAULTS.maxGapSec)),
    minFrames: Math.round(clamp(s.minFrames, 1, 20, DEFAULTS.minFrames)),
    minCoverFrac: +clamp(s.minCoverFrac, 0.5, 1, DEFAULTS.minCoverFrac).toFixed(2),
    coverThr: +clamp(s.coverThr, 0.1, 0.95, DEFAULTS.coverThr).toFixed(3),
    bundleThr: +clamp(s.bundleThr, 0.1, 0.95, DEFAULTS.bundleThr).toFixed(3),
  };
}

export function inPeriod(p, { day, min }) {
  const a = mins(p.start), b = mins(p.end);
  if (a < b) return p.days.includes(day) && min >= a && min < b;
  if (min >= a) return p.days.includes(day);
  return min < b && p.days.includes((day + 6) % 7);
}
const TZ = 'Asia/Shanghai';
const FMT = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export function clock(d) {
  const parts = Object.fromEntries(FMT.formatToParts(d).map((x) => [x.type, x.value]));
  return { day: WD[parts.weekday], min: Number(parts.hour) * 60 + Number(parts.minute) };
}
export function beijingToday(hhmm, now = Date.now()) {
  const c = clock(new Date(now));
  const midnight = now - (c.min * 60000) - (new Date(now).getUTCSeconds() * 1000) - new Date(now).getUTCMilliseconds();
  return midnight + mins(hhmm) * 60000;
}
export const fmtClock = (ms) => { const c = clock(new Date(ms)); return `${String(Math.floor(c.min / 60)).padStart(2, '0')}:${String(c.min % 60).padStart(2, '0')}`; };

export function gate(settings, when) {
  if (!settings.enabled) return { active: false, why: 'off' };
  if (!settings.periods.length) return { active: false, why: 'noperiod' };
  const c = when instanceof Date ? clock(when) : when;
  return settings.periods.some((p) => inPeriod(p, c)) ? { active: true, why: 'on' } : { active: false, why: 'outside' };
}

export function hits(res, s = DEFAULTS) {
  const out = { cover: [], bundle: [] };
  (res?.persons || []).forEach((p, i) => {
    if (p.head && p.head.cover >= s.coverThr) out.cover.push({ box: p.head.box, score: p.head.cover, person: i, pbox: p.box });
    if (p.body && p.body.bundle >= s.bundleThr) out.bundle.push({ box: p.box, score: p.body.bundle, person: i, pbox: p.box });
  });
  out.cover.sort((a, b) => b.score - a.score); out.bundle.sort((a, b) => b.score - a.score);
  return out;
}

const iou = (a, b) => {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return i / (a[2] * a[3] + b[2] * b[3] - i || 1);
};
export function updateTracks(tracks, people, t, s = DEFAULTS, nextId = () => `T${Math.random().toString(36).slice(2, 8)}`) {
  const live = tracks.filter((tr) => t - tr.obs.at(-1).t <= s.maxGapSec * 1000 && t > tr.obs.at(-1).t);
  const pairs = [];
  people.forEach((p, i) => live.forEach((tr, j) => { const v = iou(p.box, tr.box); if (v >= TRACK_MIN_IOU) pairs.push([v, i, j]); }));
  pairs.sort((x, y) => y[0] - x[0]);
  const usedP = new Set(), usedT = new Set(), ids = [];
  for (const [, i, j] of pairs) if (!usedP.has(i) && !usedT.has(j)) { usedP.add(i); usedT.add(j); ids[i] = j; }
  const out = live.map((tr) => ({ ...tr, obs: [...tr.obs] }));
  people.forEach((p, i) => {
    if (ids[i] != null) { const tr = out[ids[i]]; tr.box = p.box; tr.obs.push({ t, cover: p.cover }); ids[i] = tr.id; }
    else { const tr = { id: nextId(), box: p.box, obs: [{ t, cover: p.cover }] }; out.push(tr); ids[i] = tr.id; }
  });
  return { tracks: out, ids };
}
export function trackStats(tr, s = DEFAULTS) {
  const obs = tr.obs, last = obs.at(-1), covered = obs.filter((o) => o.cover).length, first = obs.find((o) => o.cover);
  const spanSec = first && last.cover ? Math.round((last.t - first.t) / 1000) : 0;
  const frac = covered / obs.length;
  return { id: tr.id, frames: obs.length, covered, frac: +frac.toFixed(2), spanSec, reached: !!last.cover && obs.length >= s.minFrames && frac >= s.minCoverFrac && spanSec >= s.durationSec };
}
export function persistence(tracks, ids, s = DEFAULTS) {
  const st = ids.map((id) => tracks.find((tr) => tr.id === id)).filter((tr) => tr && tr.obs.at(-1).cover).map((tr) => trackStats(tr, s));
  if (!st.length) return { id: null, frames: 0, covered: 0, frac: 0, spanSec: 0, reached: false };
  return st.sort((a, b) => Number(b.reached) - Number(a.reached) || b.spanSec - a.spanSec)[0];
}

const L2 = (per, s) => ({ zh: `全脸遮挡已持续 ${per.spanSec} 秒，但同一位置只有 ${per.frames} 帧、遮面 ${Math.round(per.frac * 100)}%（需 ≥${s.minFrames} 帧、≥${Math.round(s.minCoverFrac * 100)}%）`,
  en: `Covered for ${per.spanSec} s, but only ${per.frames} frames at this spot, ${Math.round(per.frac * 100)}% covered (needs ≥${s.minFrames} frames, ≥${Math.round(s.minCoverFrac * 100)}%)` });
export function decide({ settings, when, res, per = null, alreadyPrompted = false, recentBundle = false }) {
  const g = gate(settings, when);
  if (!g.active) {
    const msg = { off: ['提示开关关闭，不提示', 'Prompts switched off — no prompt'], noperiod: ['没有设置时段，不提示', 'No time period set — no prompt'], outside: ['未开启时段，不提示', 'Outside the active period — no prompt'] }[g.why];
    return { kind: g.why, zh: msg[0], en: msg[1], prompts: [] };
  }
  const h = hits(res, settings), prompts = [];
  per ||= { id: null, frames: h.cover.length ? 1 : 0, covered: h.cover.length ? 1 : 0, frac: h.cover.length ? 1 : 0, spanSec: 0, reached: false };
  if (h.bundle.length && !recentBundle) prompts.push('bundle');
  if (h.cover.length && per.reached && !alreadyPrompted) prompts.push('cover');
  if (prompts.length) {
    const zh = prompts.map((k) => (k === 'cover' ? `全脸遮挡已持续 ${per.spanSec} 秒` : '携带超大件不明包裹')).join('；');
    const en = prompts.map((k) => (k === 'cover' ? `full-face covering for ${per.spanSec} s` : 'oversized unidentified bundle')).join('; ');
    return { kind: 'prompt', zh: `提示：${zh}（待人工复核）`, en: `Prompt: ${en} (for human review)`, prompts, per };
  }
  if (h.cover.length) {
    if (per.reached) return { kind: 'none', zh: '这一段已提示过，不重复提示', en: 'Already prompted for this stretch — not repeated', prompts: [], per };
    const more = per.spanSec >= settings.durationSec ? L2(per, settings) : null;
    return { kind: 'waiting', zh: more ? more.zh : `全脸遮挡已持续 ${per.spanSec} 秒，满 ${settings.durationSec} 秒才提示`, en: more ? more.en : `Full-face covering for ${per.spanSec} s; prompts at ${settings.durationSec} s`, prompts: [], per };
  }
  if (h.bundle.length) return { kind: 'none', zh: '超大包裹刚提示过，不重复提示', en: 'Bundle already prompted just now — not repeated', prompts: [], per };
  return { kind: 'none', zh: '没有需要提示的情况', en: 'Nothing to prompt', prompts: [], per };
}
