import { mascotDataUrl } from '/mascot.js';

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Color Emoji", "Apple Color Emoji", sans-serif';
const CANVAS_WIDTH = 1080, CARD_MARGIN = 48, CARD_PADDING = 56;
const W = CANVAS_WIDTH, M = CARD_MARGIN, PAD = CARD_PADDING;
const CARD_RADIUS = 40, BOX_RADIUS = 24, AVATAR_SIZE = 152, TIME_COLUMN_WIDTH = 132, MAX_TITLE_LINES = 3, MAX_VALUE_LINES = 2;
const LINE_HEIGHT = { sub: 1.4, title: 1.3, body: 1.6, label: 1.4, value: 1.5, valueWrap: 1.3, foot: 1.5 };
const C = { ink: '#1d1d1f', ink2: '#6e6e73', line: '#e5e5ea', bg: '#f5f5f7', accent: '#b8255a', ok: '#1a7f37', okBg: '#eef7f0' };
const SZ = { title: 60, sub: 32, time: 34, body: 40, end: 36, rk: 30, rv: 38, foot: 28, brand: 32 };

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

function units(text) { return String(text).match(/\d+(?:[:：]\d{2})?\s?(?:积分|分钟|号|点)|[㐀-鿿豈-﫿]|[！-～　-〿“”‘’…—]|\p{Extended_Pictographic}️?|[A-Za-z0-9'’.,:;!?%+\-=/()]+\s*|\s+|./gu) || []; }
const NO_START = /^[，。！？、；：”’）》…,.!?;:)\]]/;
export function wrap(ctx, text, maxW) {
  const lines = []; let cur = '';
  for (const u of units(text)) {
    const t = cur + u;
    if (ctx.measureText(t.trimEnd()).width <= maxW || !cur) { cur = t; continue; }
    if (NO_START.test(u)) {
      const last = [...cur].pop(); lines.push(cur.slice(0, -last.length)); cur = last + u; continue;
    }
    lines.push(cur.trimEnd()); cur = u.trimStart();
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}
function roundRect(ctx, { x, y, w, h }, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
const font = (px, bold) => `${bold ? 600 : 400} ${px}px ${FONT}`;
function lum(hex) { const c = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

export async function renderShare(v, opts = {}) {
  const lang = opts.lang || 'zh'; const meta = opts.meta;
  const T = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] ?? o.zh);
  const L = (zh, en) => (lang === 'en' ? en : zh);
  const d = v.diary; const me = v.cast.me; const p = meta.personas[me.persona]; const rc = v.receipt; const deal = rc.deal; const ck = v.check[lang];
  const cw = W - M * 2; const inner = cw - PAD * 2; const timeW = TIME_COLUMN_WIDTH; const textW = inner - timeW;
  const meas = document.createElement('canvas').getContext('2d');
  const draws = [];
  const checks = { maxLineW: 0, limitW: inner, minFont: Infinity, lines: 0, overflow: 0 };
  const text = (str, x, y, { px, color, bold, maxW }) => { meas.font = font(px, bold); const w = meas.measureText(str).width; checks.maxLineW = Math.max(checks.maxLineW, x - M - PAD + w); if (w > maxW + 0.5) checks.overflow++; checks.minFont = Math.min(checks.minFont, px); checks.lines++; draws.push(['t', str, x, y, px, color, bold]); };
  let y = M + PAD;
  const av = AVATAR_SIZE;
  draws.push(['avatar', M + PAD, y, av]);
  meas.font = font(SZ.sub); const sub = `${T(me.tuntun)}${L('的日记', '\'s diary')} · ${T(p)} · ${v.sc.date}`;
  const hx = M + PAD + av + 32; const hw = inner - av - 32;
  let hy = y + 8;
  for (const ln of wrap(meas, sub, hw)) { text(ln, hx, hy + SZ.sub, { px: SZ.sub, color: C.ink2, bold: false, maxW: hw }); hy += SZ.sub * LINE_HEIGHT.sub; }
  meas.font = font(SZ.title, true);
  for (const ln of wrap(meas, T(d.title), hw).slice(0, MAX_TITLE_LINES)) { text(ln, hx, hy + SZ.title, { px: SZ.title, color: C.ink, bold: true, maxW: hw }); hy += SZ.title * LINE_HEIGHT.title; }
  y = Math.max(y + av, hy) + 40;
  d.entries.forEach((e, i) => {
    if (i) { draws.push(['line', M + PAD, y, inner]); y += 32; }
    text(e.at || '', M + PAD, y + SZ.time + 4, { px: SZ.time, color: C.accent, bold: true, maxW: timeW });
    meas.font = font(SZ.body);
    for (const ln of wrap(meas, lang === 'en' ? e.en : e.zh, textW)) { text(ln, M + PAD + timeW, y + SZ.body, { px: SZ.body, color: C.ink, bold: false, maxW: textW }); y += SZ.body * LINE_HEIGHT.body; }
    y += 8;
  });
  if (d.ending) { y += 16; meas.font = font(SZ.end); for (const ln of wrap(meas, T(d.ending), inner)) { text(ln, M + PAD, y + SZ.end, { px: SZ.end, color: C.ink2, bold: false, maxW: inner }); y += SZ.end * LINE_HEIGHT.body; } }
  y += 32;
  const rows = deal ? [
    [L('饭菜', 'Food'), T(meta.foods[rc.food])], [L('合计（虚拟积分）', 'Total (virtual pts)'), `${deal.total}（${deal.foodPrice} + ${deal.fee}）`],
    [deal.mode === 'drop' ? L('放在', 'Left at') : L('交接', 'Hand-off'), `${deal.time} · ${T(meta.places[deal.place])}`], [L('帮忙的同学', 'Helped by'), T(deal.helperOwner)],
    [L('谈了几轮', 'Rounds'), String(rc.rounds)], [L('你拍板', 'You decided'), L(`同意 ${rc.ownerYes} · 不同意 ${rc.ownerNo}`, `yes ${rc.ownerYes} · no ${rc.ownerNo}`)],
  ] : [[L('结果', 'Result'), L('没谈成，积分没花', 'No deal, no points spent')], [L('谈了几轮', 'Rounds'), String(rc.rounds)]];
  const colW = (inner - 48 - 32) / 2; const boxY = y; let ry = y + 32; const rowH = SZ.rk * LINE_HEIGHT.label + SZ.rv * LINE_HEIGHT.value + 16;
  const boxRows = [];
  for (let i = 0; i < rows.length; i += 2) {
    for (let j = 0; j < 2 && i + j < rows.length; j++) {
      const [k, val] = rows[i + j]; const x = M + PAD + 24 + j * (colW + 32);
      meas.font = font(SZ.rv, true); const vs = wrap(meas, val, colW);
      boxRows.push(() => { text(k, x, ry + SZ.rk, { px: SZ.rk, color: C.ink2, bold: false, maxW: colW }); vs.slice(0, MAX_VALUE_LINES).forEach((s, q) => text(s, x, ry + SZ.rk * LINE_HEIGHT.label + SZ.rv + q * SZ.rv * LINE_HEIGHT.valueWrap, { px: SZ.rv, color: C.ink, bold: true, maxW: colW })); });
    }
    boxRows.push(() => { ry += rowH; });
  }
  draws.push(['box', M + PAD, boxY, inner, Math.ceil(rows.length / 2) * rowH + 48]);
  boxRows.forEach((f) => f());
  y = boxY + Math.ceil(rows.length / 2) * rowH + 48 + 40;
  const badge = L(`✓ 事实核对 ${ck.covered}/${ck.keyTotal} · 记错 ${ck.wrong.length} · 编造 ${ck.invented.length}`, `✓ Facts ${ck.covered}/${ck.keyTotal} · wrong ${ck.wrong.length} · invented ${ck.invented.length}`);
  meas.font = font(SZ.foot, true); const bw = Math.min(inner, meas.measureText(badge).width + 48);
  draws.push(['pill', M + PAD, y, bw, SZ.foot + 28]); text(badge, M + PAD + 24, y + SZ.foot + 8, { px: SZ.foot, color: C.ok, bold: true, maxW: bw - 48 });
  y += SZ.foot + 28 + 24;
  meas.font = font(SZ.foot);
  for (const ln of wrap(meas, L('AI 写作、代码核对 · 人物地点均为虚构，只用虚拟积分 · 豚豚形象为 SAIG #16 原创示意，仅用于本题，不得另作商用', 'AI-written, code-checked · fictional people and places, virtual points only · Tuntun character is an original sketch for SAIG #16 only, not for other commercial use'), inner)) { text(ln, M + PAD, y + SZ.foot, { px: SZ.foot, color: C.ink2, bold: false, maxW: inner }); y += SZ.foot * LINE_HEIGHT.foot; }
  y += PAD - 8;
  const cardH = y - M;
  const H = Math.ceil(M + cardH + 32 + 64 + M / 2);
  const brandY = M + cardH + 32;

  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, p.tint); g.addColorStop(1, '#ffffff');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.08)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 8; roundRect(ctx, { x: M, y: M, w: cw, h: cardH }, CARD_RADIUS); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
  const big = await loadImg(mascotDataUrl(me.persona, { bg: p.tint }));
  const small = await loadImg(mascotDataUrl(me.persona));
  for (const dr of draws) {
    if (dr[0] === 't') { const [, s, x, yy, px, color, bold] = dr; ctx.font = font(px, bold); ctx.fillStyle = color; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, yy); }
    else if (dr[0] === 'avatar') { const [, x, yy, s] = dr; ctx.drawImage(big, x, yy, s, s); }
    else if (dr[0] === 'line') { const [, x, yy, w] = dr; ctx.strokeStyle = C.line; ctx.setLineDash([8, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); ctx.setLineDash([]); }
    else if (dr[0] === 'box') { const [, x, yy, w, h] = dr; roundRect(ctx, { x, y: yy, w, h }, BOX_RADIUS); ctx.fillStyle = C.bg; ctx.fill(); }
    else if (dr[0] === 'pill') { const [, x, yy, w, h] = dr; roundRect(ctx, { x, y: yy, w, h }, h / 2); ctx.fillStyle = C.okBg; ctx.fill(); }
  }
  ctx.drawImage(small, W / 2 - 120, brandY, 56, 56);
  ctx.font = font(SZ.brand, true); ctx.fillStyle = C.ink; ctx.fillText(L('豚豚日记', 'Tuntun Diary'), W / 2 - 52, brandY + 40);
  checks.minFont = Math.min(checks.minFont, SZ.brand);
  checks.contrast = { body: +contrast(C.ink, '#ffffff').toFixed(2), grey: +contrast(C.ink2, '#ffffff').toFixed(2), greyOnBox: +contrast(C.ink2, C.bg).toFixed(2), time: +contrast(C.accent, '#ffffff').toFixed(2), badge: +contrast(C.ok, C.okBg).toFixed(2) };
  checks.margin = M + PAD;
  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  return { blob, url: URL.createObjectURL(blob), w: W, h: H, checks };
}
