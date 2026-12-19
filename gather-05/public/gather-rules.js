
export const DEFAULT_RULES = {
  surgeWindowMin: 5,
  surgeAbs: 15,
  surgePct: 60,
  dwellMin: 12,
  dwellStill: 0.5,
  dwellMinutes: 4,
  confirm: 2,
  cooldownMin: 15,
};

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
export function inPeriod(t, periods) {
  const d = new Date(t * 1000); const m = d.getHours() * 60 + d.getMinutes();
  return periods.find((p) => { const a = minutes(p.start), b = minutes(p.end); return a <= b ? m >= a && m < b : m >= a || m < b; }) || null;
}

export function evaluate(frames, zones, periods, R = DEFAULT_RULES) {
  const events = [];
  zones.forEach((z, zi) => {
    const last = { surge: -Infinity, dwell: -Infinity }; let surgeRun = 0, stillSince = null;
    frames.forEach((f, k) => {
      const c = f.zc[zi];
      const win = frames.slice(0, k + 1).filter((g) => g.t >= f.t - R.surgeWindowMin * 60);
      const base = Math.min(...win.map((g) => g.zc[zi]));
      const rise = c - base, risePct = base > 0 ? (rise / base) * 100 : rise > 0 ? Infinity : 0;
      const surgeNow = rise >= R.surgeAbs && risePct >= R.surgePct;
      surgeRun = surgeNow ? surgeRun + 1 : 0;
      const s = f.still[zi];
      const stillNow = c >= R.dwellMin && s != null && s >= R.dwellStill;
      if (stillNow) { if (stillSince == null) stillSince = k > 0 ? frames[k - 1].t : f.t; } else stillSince = null;
      const dwellFor = stillSince == null ? 0 : (f.t - stillSince) / 60;
      const checks = [
        ['surge', surgeRun >= R.confirm, `${R.surgeWindowMin} 分钟内从 ${fmt1(base)} 人升到 ${fmt1(c)} 人（+${fmt1(rise)} 人，+${Number.isFinite(risePct) ? Math.round(risePct) : '∞'}%），连续 ${surgeRun} 张满足`],
        ['dwell', stillNow && dwellFor >= R.dwellMinutes, `${fmt1(c)} 人在区域内基本不动（静止度 ${s == null ? '—' : s.toFixed(2)}），已持续 ${dwellFor.toFixed(1)} 分钟`],
      ];
      for (const [type, hit, why] of checks) {
        if (!hit) continue;
        if (f.t - last[type] < R.cooldownMin * 60) continue;
        last[type] = f.t;
        const period = inPeriod(f.t, periods);
        const suppressed = z.wl === 'queue' ? '排队区（白名单）' : z.wl === 'stage' ? '表演区（白名单）' : period ? `${period.label || '活动时段'} ${period.start}–${period.end}（白名单）` : null;
        events.push({ k, zone: zi, type, fired: !suppressed, suppressed, why, count: c });
      }
    });
  });
  return events.sort((a, b) => a.k - b.k);
}
const fmt1 = (v) => (Math.round(v * 10) / 10).toString();
