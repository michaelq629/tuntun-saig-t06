// 值班日报 — generated purely by code from the stored alerts + audit log (no AI, no network).
import { TYPES, LEVELS, STATUS, CAMERAS, dutyWindow, fmtBj, DUTY_START_MIN } from './common.mjs';

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const p90 = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)]; };
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
const camName = (id) => CAMERAS.find((c) => c.id === id)?.zh || id;

// 日报完全由代码按存档记录统计，不调用 AI：同样的记录永远得到同样的数字，每个数都能回查到具体提示和处置记录。
export function buildReport(store, day, now = Date.now()) {
  const [start, end] = dutyWindow(day);
  const until = Math.min(end, now);
  // Status of each alert as at the end of the window (or now, if the window is still running).
  // 按“统计截止时刻”回放状态：补打往日日报时，看到的是当时的状态，而不是今天被改过之后的状态。
  const statusAt = (a) => { let s = 'open'; for (const e of a.history) if (Date.parse(e.at) < until && e.to) s = e.to; return s; };
  const firstAction = (a) => a.history.find((e) => e.action !== 'received' && e.officer !== '系统');
  const handledEv = (a) => a.history.find((e) => e.action === 'handled');
  const all = [...store.alerts.values()];
  const list = all.filter((a) => { const t = Date.parse(a.time); return t >= start && t < until; }).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const rows = list.map((a) => {
    const fa = firstAction(a); const he = handledEv(a);
    // 响应时间 = 看板收到提示 → 值班员第一次按按钮；系统自动记录不算，只统计人的动作。
    const respMin = fa && Date.parse(fa.at) < until ? (Date.parse(fa.at) - Date.parse(a.receivedAt)) / 60000 : null;
    const handleMin = he && Date.parse(he.at) < until ? (Date.parse(he.at) - Date.parse(a.receivedAt)) / 60000 : null;
    return { a, status: statusAt(a), respMin, handleMin, firstBy: fa?.officer || '', handledBy: he?.officer || '', lastNote: [...a.history].reverse().find((e) => e.note && e.officer !== '系统')?.note || '' };
  });
  const group = (keyFn, keys) => {
    const m = new Map(keys.map((k) => [k, []]));
    for (const r of rows) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return [...m.entries()].map(([k, rs]) => {
      const reviewed = rs.filter((r) => r.status !== 'open');
      const fa = rs.filter((r) => r.status === 'false_alarm').length;
      return { key: k, total: rs.length, open: rs.filter((r) => r.status === 'open').length, confirmed: rs.filter((r) => r.status === 'confirmed').length, falseAlarm: fa, handled: rs.filter((r) => r.status === 'handled').length,
        red: rs.filter((r) => r.a.level === 'red').length, orange: rs.filter((r) => r.a.level === 'orange').length, yellow: rs.filter((r) => r.a.level === 'yellow').length, blue: rs.filter((r) => r.a.level === 'blue').length, info: rs.filter((r) => r.a.level === 'info').length,
        faRate: reviewed.length ? fa / reviewed.length : null, avgResp: r1(avg(rs.map((r) => r.respMin).filter((x) => x !== null))) };
    });
  };
  const resp = rows.map((r) => r.respMin).filter((x) => x !== null);
  const handle = rows.map((r) => r.handleMin).filter((x) => x !== null);
  const reviewed = rows.filter((r) => r.status !== 'open');
  const totals = {
    total: rows.length, open: rows.filter((r) => r.status === 'open').length, confirmed: rows.filter((r) => r.status === 'confirmed').length,
    falseAlarm: rows.filter((r) => r.status === 'false_alarm').length, handled: rows.filter((r) => r.status === 'handled').length,
    reviewed: reviewed.length, faRate: reviewed.length ? rows.filter((r) => r.status === 'false_alarm').length / reviewed.length : null,
    avgResp: r1(avg(resp)), medResp: r1(median(resp)), p90Resp: r1(p90(resp)), avgHandle: r1(avg(handle)),
    redOrange: rows.filter((r) => ['red', 'orange'].includes(r.a.level)).length,
  };
  const byType = group((r) => r.a.source, Object.keys(TYPES)).map((g) => ({ ...g, name: TYPES[g.key]?.zh || g.key, nameEn: TYPES[g.key]?.en || g.key }));
  const byLevel = group((r) => r.a.level, Object.keys(LEVELS)).map((g) => ({ ...g, name: LEVELS[g.key]?.zh || g.key }));
  const byCamera = group((r) => r.a.camera, CAMERAS.map((c) => c.id)).map((g) => ({ ...g, name: camName(g.key) })).sort((a, b) => b.total - a.total);
  const hours = [];
  for (let h = 0; h < 24; h++) { const s = start + h * 3600e3; hours.push({ label: fmtBj(s, false).slice(0, 5), total: rows.filter((r) => { const t = Date.parse(r.a.time); return t >= s && t < s + 3600e3; }).length }); }
  // Officer workload from the audit log inside the window.
  const evs = store.events.filter((e) => { const t = Date.parse(e.at); return t >= start && t < until && e.officer !== '系统' && e.alertId; });
  const off = new Map();
  for (const e of evs) { const o = off.get(e.officer) || { officer: e.officer, actions: 0, confirm: 0, false_alarm: 0, handled: 0, note: 0 }; o.actions++; o[e.action] = (o[e.action] || 0) + 1; off.set(e.officer, o); }
  // Open items: anything not closed (open or confirmed-not-handled) as of now, including carry-overs from earlier days.
  const openItems = all.filter((a) => Date.parse(a.time) < until && ['open', 'confirmed'].includes(statusAt(a)))
    .sort((a, b) => LEVELS[b.level].rank - LEVELS[a.level].rank || Date.parse(a.time) - Date.parse(b.time))
    .map((a) => ({ id: a.id, time: a.time, source: a.source, type: TYPES[a.source]?.zh, level: a.level, camera: a.camera, cameraName: camName(a.camera), title: a.title, status: statusAt(a), carryOver: Date.parse(a.time) < start, ageMin: Math.round((until - Date.parse(a.receivedAt)) / 60000) }));
  const keyEvents = rows.filter((r) => ['red', 'orange'].includes(r.a.level)).map((r) => ({ id: r.a.id, time: r.a.time, type: TYPES[r.a.source]?.zh, level: r.a.level, cameraName: camName(r.a.camera), title: r.a.title, status: r.status, respMin: r1(r.respMin), by: r.firstBy, note: r.lastNote }));
  const busiest = [...hours].sort((a, b) => b.total - a.total)[0];
  const topType = [...byType].sort((a, b) => b.total - a.total)[0];
  const topCam = byCamera[0];
  const pct = (x) => (x === null ? '—' : `${Math.round(x * 100)}%`);
  // 文字小结用固定模板拼接（不是 AI 生成），句中每个数字都来自上面的 totals，可逐项核对。
  const summary = rows.length === 0 ? `${day} 值班日内暂无提示。` :
    `${day} 值班日（${fmtBj(start).slice(5, 16)} 至 ${fmtBj(until).slice(5, 16)}）共收到 AI 提示 ${totals.total} 条，其中红/橙级 ${totals.redOrange} 条。` +
    `人工已复核 ${totals.reviewed} 条：确认后已处置 ${totals.handled} 条、确认待处置 ${totals.confirmed} 条、判为误报 ${totals.falseAlarm} 条（误报率 ${pct(totals.faRate)}）；仍有 ${totals.open} 条待复核。` +
    `提示最多的类型是“${topType.name}”（${topType.total} 条），最多的点位是 ${topCam.name}（${topCam.total} 条），最忙时段 ${busiest.label} 起一小时（${busiest.total} 条）。` +
    (totals.avgResp !== null ? `从收到提示到值班员首次操作平均 ${totals.avgResp} 分钟（中位数 ${totals.medResp}，90% 在 ${totals.p90Resp} 分钟内）。` : '') +
    (openItems.length ? `交班时请交接未结事项 ${openItems.length} 项。` : '无未结事项。');
  return {
    day, window: { start: new Date(start).toISOString(), end: new Date(end).toISOString(), until: new Date(until).toISOString(), running: until < end },
    generatedAt: new Date(now).toISOString(), dutyStart: `${String(Math.floor(DUTY_START_MIN / 60)).padStart(2, '0')}:${String(DUTY_START_MIN % 60).padStart(2, '0')}`,
    totals, byType, byLevel, byCamera, hours, officers: [...off.values()].sort((a, b) => b.actions - a.actions), openItems, keyEvents, summary,
    simShare: rows.length ? rows.filter((r) => r.a.sim).length / rows.length : 0,
    rows: rows.map((r) => ({ id: r.a.id, time: r.a.time, receivedAt: r.a.receivedAt, source: r.a.source, type: TYPES[r.a.source]?.zh, subtype: r.a.type, level: r.a.level, camera: r.a.camera, cameraName: camName(r.a.camera), title: r.a.title, confidence: r.a.confidence, count: r.a.count, status: r.status, respMin: r1(r.respMin), handleMin: r1(r.handleMin), firstBy: r.firstBy, handledBy: r.handledBy, note: r.lastNote, sim: !!r.a.sim })),
    audit: evs.map((e) => ({ seq: e.seq, at: e.at, officer: e.officer, alertId: e.alertId, action: e.action, from: e.from, to: e.to, note: e.note, hash: e.hash.slice(0, 16) })),
  };
}

const ACT_ZH = { confirm: '确认', false_alarm: '误报', handled: '已处置', note: '补充记录', received: '接收' };
// Excel 各工作表：每个指标旁写明“含义与算法”，单元格只放结果值、不放公式，转给他人也不会算错或被篡改。
export function reportSheets(rep) {
  const S = (s) => STATUS[s]?.zh || s; const L = (l) => LEVELS[l]?.zh || l;
  const t = rep.totals;
  return [
    { name: '汇总', title: `值班日报 ${rep.day}（江岸区 巴公房子·黎黄陂路街区）`,
      notes: [`统计口径：值班日 ${rep.dutyStart} 起 24 小时；生成时间 ${fmtBj(rep.generatedAt)}（北京时间）。本表由系统按存档记录自动生成，未使用 AI。`, rep.summary, '所有提示均为 AI“提示”，结论以值班员人工复核为准。'],
      columns: [{ h: '指标', w: 28 }, { h: '数值', w: 12, fmt: 'dec1' }, { h: '含义与算法', w: 80 }], freezeCol: true,
      rows: [
        ['收到提示', t.total, '本值班日内各子系统（#01–#09）送达看板的提示条数'],
        ['红/橙级提示', t.redOrange, '级别为红或橙的提示条数'],
        ['已人工复核', t.reviewed, '值班员已按“确认 / 误报 / 已处置”任一按钮的条数'],
        ['已处置', t.handled, '确认属实并已在现场处置完毕'],
        ['确认待处置', t.confirmed, '确认属实、尚未标记处置完毕'],
        ['误报', t.falseAlarm, '值班员看图判断不属实'],
        ['待复核', t.open, '还没有任何人工操作的提示'],
        ['误报率', t.faRate === null ? '—' : `${Math.round(t.faRate * 1000) / 10}%`, '误报条数 ÷ 已人工复核条数'],
        ['平均响应（分钟）', t.avgResp, '从看板收到提示到值班员第一次按按钮的时间，取平均'],
        ['响应中位数（分钟）', t.medResp, '同上，一半提示在此时间内得到响应'],
        ['90% 响应在（分钟）内', t.p90Resp, '同上，90% 的提示在此时间内得到响应'],
        ['平均处置完毕（分钟）', t.avgHandle, '从收到提示到标记“已处置”的时间，取平均'],
        ['未结事项', rep.openItems.length, '待复核或已确认未处置的提示（含往日遗留），交班时须交接'],
      ].map((r) => [r[0], r[1] === null ? '—' : r[1], r[2]]) },
    { name: '按类型', columns: [{ h: '类型', w: 18 }, { h: '来源', w: 8 }, { h: '提示数', w: 9, fmt: 'int' }, { h: '红', w: 6, fmt: 'int' }, { h: '橙', w: 6, fmt: 'int' }, { h: '黄', w: 6, fmt: 'int' }, { h: '蓝', w: 6, fmt: 'int' }, { h: '信息', w: 6, fmt: 'int' }, { h: '已处置', w: 9, fmt: 'int' }, { h: '确认待处置', w: 11, fmt: 'int' }, { h: '误报', w: 8, fmt: 'int' }, { h: '待复核', w: 9, fmt: 'int' }, { h: '误报率', w: 9, fmt: 'pct' }, { h: '平均响应(分钟)', w: 14, fmt: 'dec1' }], freezeCol: true,
      rows: rep.byType.map((g) => [g.name, `#${g.key}`, g.total, g.red, g.orange, g.yellow, g.blue, g.info, g.handled, g.confirmed, g.falseAlarm, g.open, g.faRate, g.avgResp]) },
    { name: '按点位', columns: [{ h: '摄像头点位', w: 24 }, { h: '编号', w: 8 }, { h: '提示数', w: 9, fmt: 'int' }, { h: '红', w: 6, fmt: 'int' }, { h: '橙', w: 6, fmt: 'int' }, { h: '已处置', w: 9, fmt: 'int' }, { h: '误报', w: 8, fmt: 'int' }, { h: '待复核', w: 9, fmt: 'int' }, { h: '平均响应(分钟)', w: 14, fmt: 'dec1' }], freezeCol: true,
      rows: rep.byCamera.map((g) => [g.name, g.key, g.total, g.red, g.orange, g.handled, g.falseAlarm, g.open, g.avgResp]) },
    { name: '按时段', columns: [{ h: '开始时间', w: 12 }, { h: '提示数', w: 9, fmt: 'int' }], rows: rep.hours.map((h) => [h.label, h.total]) },
    { name: '值班员', columns: [{ h: '值班员', w: 18 }, { h: '操作次数', w: 10, fmt: 'int' }, { h: '确认', w: 8, fmt: 'int' }, { h: '误报', w: 8, fmt: 'int' }, { h: '已处置', w: 9, fmt: 'int' }, { h: '补充记录', w: 10, fmt: 'int' }], freezeCol: true,
      rows: rep.officers.map((o) => [o.officer, o.actions, o.confirm || 0, o.false_alarm || 0, o.handled || 0, o.note || 0]) },
    { name: '未结事项', columns: [{ h: '编号', w: 16 }, { h: '时间', w: 17, fmt: 'datetime' }, { h: '类型', w: 14 }, { h: '级别', w: 6 }, { h: '点位', w: 22 }, { h: '提示内容', w: 40 }, { h: '状态', w: 10 }, { h: '往日遗留', w: 9 }, { h: '已挂起(分钟)', w: 12, fmt: 'int' }], freezeCol: true,
      rows: rep.openItems.map((o) => [o.id, o.time, o.type, L(o.level), o.cameraName, o.title, S(o.status), o.carryOver ? '是' : '', o.ageMin]) },
    { name: '处置记录', columns: [{ h: '序号', w: 8, fmt: 'int' }, { h: '时间', w: 17, fmt: 'datetime' }, { h: '值班员', w: 16 }, { h: '提示编号', w: 16 }, { h: '操作', w: 10 }, { h: '状态变化', w: 18 }, { h: '处置说明', w: 44 }, { h: '记录指纹', w: 18 }], freezeCol: true,
      rows: rep.audit.map((e) => [e.seq, e.at, e.officer, e.alertId, ACT_ZH[e.action] || e.action, e.to ? `${S(e.from)} → ${S(e.to)}` : '—', e.note, e.hash]) },
    { name: '原始提示', columns: [{ h: '编号', w: 16 }, { h: '发生时间', w: 17, fmt: 'datetime' }, { h: '来源', w: 6 }, { h: '类型', w: 14 }, { h: '子类', w: 16 }, { h: '级别', w: 6 }, { h: '点位', w: 22 }, { h: '提示内容', w: 40 }, { h: '置信度', w: 8, fmt: 'pct' }, { h: '人数', w: 7, fmt: 'int' }, { h: '当前状态', w: 10 }, { h: '响应(分钟)', w: 10, fmt: 'dec1' }, { h: '处置用时(分钟)', w: 13, fmt: 'dec1' }, { h: '首次操作人', w: 14 }, { h: '最后说明', w: 36 }, { h: '模拟数据', w: 9 }], freezeCol: true,
      rows: rep.rows.map((r) => [r.id, r.time, `#${r.source}`, r.type, r.subtype, L(r.level), r.cameraName, r.title, r.confidence, r.count, S(r.status), r.respMin, r.handleMin, r.firstBy, r.note, r.sim ? '是' : '']) },
  ];
}
