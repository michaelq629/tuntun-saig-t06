// #05 异常聚集 rules. Pure functions shared by the browser page and scripts/falsealarm.mjs.
// Input per frame: time (s), zone counts and a zone "stillness" score. No identities: only counts and density maps.

// 中文：默认值的取舍——突增同时要求“绝对人数”和“比例”，避免人少时 3→6 或人多时 200→215 这类波动误报；
// “连续 2 张”和“15 分钟冷却”是把误报压到每小时 3 次以下的主要手段。
export const DEFAULT_RULES = {
  surgeWindowMin: 5, // look back this many minutes
  surgeAbs: 15, // count rose by at least this many people …
  surgePct: 60, // … and by at least this many percent over the lowest count in the window
  dwellMin: 12, // a gathering needs at least this many people in the zone …
  dwellStill: 0.5, // … standing still (stillness ≥ this; normal walking flow measures 0.2–0.3) …
  dwellMinutes: 4, // … continuously for at least this many minutes
  confirm: 2, // condition must hold on this many consecutive frames (filters one-frame glitches)
  cooldownMin: 15, // after a 提示 in a zone, the same type stays quiet this long
};

// "Stillness" of a zone between two frames from their density maps (same size): 1 = nothing moved, 0 = all moved.
// 1 − Σ|a−b| / Σ(a+b) over the zone's cells, after a small blur so a person shifting by a few pixels still counts as still.
// 中文：静止度只比较人群分布，不跟踪任何人——排队、围观、聚集的共同点是“人多且不动”，走动的人流约 0.2–0.3。
export function stillness(prevRes, res, poly, inZone, exclude = []) {
  if (!prevRes || prevRes.density.gw !== res.density.gw || prevRes.density.gh !== res.density.gh) return null;
  const { gw, gh } = res.density; const a = blur(prevRes.density.data, gw, gh), b = blur(res.density.data, gw, gh);
  let diff = 0, tot = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    if (!inZone((x + 0.5) / gw, (y + 0.5) / gh, poly, exclude)) continue;
    const i = y * gw + x; diff += Math.abs(a[i] - b[i]); tot += a[i] + b[i];
  }
  return tot < 1e-6 ? null : Math.max(0, 1 - diff / tot);
}
function blur(d, gw, gh) {
  const o = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) { s += d[yy * gw + xx]; n++; } }
    o[y * gw + x] = s / n;
  }
  return o;
}

const minutes = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
// Is a timestamp (seconds, local time) inside one of the whitelisted periods (e.g. 14:00–16:00)?
// 中文：活动时段可以跨午夜（如 22:00–02:00），所以分两种情况比较。
export function inPeriod(t, periods) {
  const d = new Date(t * 1000); const m = d.getHours() * 60 + d.getMinutes();
  return periods.find((p) => { const a = minutes(p.start), b = minutes(p.end); return a <= b ? m >= a && m < b : m >= a || m < b; }) || null;
}

// frames: [{ t, zc: [count per zone], still: [stillness per zone | null] }]
// zones:  [{ name, wl: 'none' | 'queue' | 'stage' }]
// Returns events: { k (frame index), zone, type: 'surge'|'dwell', fired: bool, why, suppressed?: reason }
export function evaluate(frames, zones, periods, R = DEFAULT_RULES) {
  const events = [];
  zones.forEach((z, zi) => {
    const last = { surge: -Infinity, dwell: -Infinity }; let surgeRun = 0, stillSince = null;
    frames.forEach((f, k) => {
      const c = f.zc[zi];
      // sudden rise: compare with the lowest count in the look-back window
      const win = frames.slice(0, k + 1).filter((g) => g.t >= f.t - R.surgeWindowMin * 60);
// 中文：和回看窗口里的最低值比，而不是和上一张比——人数是逐渐涨上来的，逐张比会每张都“没超过阈值”。
      const base = Math.min(...win.map((g) => g.zc[zi]));
      const rise = c - base, risePct = base > 0 ? (rise / base) * 100 : rise > 0 ? Infinity : 0;
      const surgeNow = rise >= R.surgeAbs && risePct >= R.surgePct;
      surgeRun = surgeNow ? surgeRun + 1 : 0;
      // long dwelling: enough people, mostly standing still, for long enough
      const s = f.still[zi];
// 中文：围聚 = 人够多 + 基本不动 + 持续够久，三个条件缺一不可；短暂停留（等红灯、拍照）不提示。
      const stillNow = c >= R.dwellMin && s != null && s >= R.dwellStill;
      if (stillNow) { if (stillSince == null) stillSince = k > 0 ? frames[k - 1].t : f.t; } else stillSince = null;
      const dwellFor = stillSince == null ? 0 : (f.t - stillSince) / 60;
      const checks = [
        ['surge', surgeRun >= R.confirm, `${R.surgeWindowMin} 分钟内从 ${fmt1(base)} 人升到 ${fmt1(c)} 人（+${fmt1(rise)} 人，+${Number.isFinite(risePct) ? Math.round(risePct) : '∞'}%），连续 ${surgeRun} 张满足`],
        ['dwell', stillNow && dwellFor >= R.dwellMinutes, `${fmt1(c)} 人在区域内基本不动（静止度 ${s == null ? '—' : s.toFixed(2)}），已持续 ${dwellFor.toFixed(1)} 分钟`],
      ];
      for (const [type, hit, why] of checks) {
        if (!hit) continue;
// 中文：同一区域同一类提示在冷却时间内不重复发，持续的聚集不会刷屏。
        if (f.t - last[type] < R.cooldownMin * 60) continue;
        last[type] = f.t;
        const period = inPeriod(f.t, periods);
// 中文：白名单只是不发提示，事件照常记录（曲线上显示灰线），方便事后核查。
        const suppressed = z.wl === 'queue' ? '排队区（白名单）' : z.wl === 'stage' ? '表演区（白名单）' : period ? `${period.label || '活动时段'} ${period.start}–${period.end}（白名单）` : null;
        events.push({ k, zone: zi, type, fired: !suppressed, suppressed, why, count: c });
      }
    });
  });
  return events.sort((a, b) => a.k - b.k);
}
const fmt1 = (v) => (Math.round(v * 10) / 10).toString();
