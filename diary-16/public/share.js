import { mascotDataUrl } from '/mascot.js';
import { dateLabel } from '/diary-view.js';

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Color Emoji", "Apple Color Emoji", sans-serif';
const CANVAS_WIDTH = 1080, CARD_MARGIN = 48, CARD_PADDING = 56;
const W = CANVAS_WIDTH, M = CARD_MARGIN, PAD = CARD_PADDING;
const CARD_RADIUS = 40, BUBBLE_RADIUS = 32, AVATAR_SIZE = 160, MAX_HEADLINE_LINES = 5, MAX_VOICE_LINES = 4;
const LINE_HEIGHT = { who: 1.4, headline: 1.35, voice: 1.55, foot: 1.5 };
const C = { ink: '#1d1d1f', ink2: '#6e6e73', ok: '#146c2e', okBg: '#e7f4eb', warn: '#8a3f00', warnBg: '#fdf0e3', none: '#4a4a4f', noneBg: '#eeeef1' };
const SZ = { who: 34, date: 30, pill: 30, headline: 54, voice: 42, foot: 28, brand: 32 };
const PILL = { done: ['办好了', 'Done', 'ok', 'okBg'], disputed: ['还没收到', 'Not received', 'warn', 'warnBg'], none: ['没谈成', 'No deal', 'none', 'noneBg'] };

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

function units(text) { return String(text).match(/\d+(?:[:：]\d{2})?\s?(?:分钟|号|点)|[¥￥]\d+|[㐀-鿿豈-﫿]|[！-～　-〿“”‘’…—]|\p{Extended_Pictographic}️?|[A-Za-z0-9#'’.,:;!?%+\-=/()]+\s*|\s+|./gu) || []; }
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
  const d = v.diary; const me = v.cast.me; const p = meta.personas[me.persona];
  const headline = d.headline; const voice = T(d.ending?.zh ? d.ending : d.title);
  const cw = W - M * 2; const inner = cw - PAD * 2;
  const meas = document.createElement('canvas').getContext('2d');
  const draws = [];
  const checks = { lines: 0, overflow: 0, minFont: Infinity };
  const text = (str, x, y, { px, color, bold, maxW }) => { meas.font = font(px, bold); if (meas.measureText(str).width > maxW + 0.5) checks.overflow++; checks.minFont = Math.min(checks.minFont, px); checks.lines++; draws.push(['t', str, x, y, px, color, bold]); };
  let y = M + PAD;
  draws.push(['avatar', M + PAD, y, AVATAR_SIZE]);
  const hx = M + PAD + AVATAR_SIZE + 32; const hw = inner - AVATAR_SIZE - 32;
  text(`${T(me.tuntun)}${L('的日记', '\'s diary')}`, hx, y + 56, { px: SZ.who, color: C.ink, bold: true, maxW: hw });
  text(dateLabel(v, lang), hx, y + 56 + SZ.date * LINE_HEIGHT.who + 8, { px: SZ.date, color: C.ink2, bold: false, maxW: hw });
  const [pz, pe, fg, bg] = PILL[headline.kind] || PILL.none;
  meas.font = font(SZ.pill, true); const pillText = L(pz, pe); const pillW = meas.measureText(pillText).width + 48;
  const pillY = y + 56 + SZ.date * LINE_HEIGHT.who + 32;
  draws.push(['pill', hx, pillY, pillW, SZ.pill + 24, C[bg]]); text(pillText, hx + 24, pillY + SZ.pill + 4, { px: SZ.pill, color: C[fg], bold: true, maxW: pillW - 48 });
  y = Math.max(y + AVATAR_SIZE, pillY + SZ.pill + 24) + 48;
  meas.font = font(SZ.headline, true);
  for (const ln of wrap(meas, T(headline), inner).slice(0, MAX_HEADLINE_LINES)) { text(ln, M + PAD, y + SZ.headline, { px: SZ.headline, color: C.ink, bold: true, maxW: inner }); y += SZ.headline * LINE_HEIGHT.headline; }
  y += 40;
  const bubblePad = 40; const bw = inner - bubblePad * 2;
  meas.font = font(SZ.voice);
  const voiceLines = wrap(meas, voice, bw).slice(0, MAX_VOICE_LINES);
  const bubbleH = voiceLines.length * SZ.voice * LINE_HEIGHT.voice + bubblePad * 2 - (SZ.voice * (LINE_HEIGHT.voice - 1));
  draws.push(['bubble', M + PAD, y, inner, bubbleH, p.tint]);
  let vy = y + bubblePad;
  for (const ln of voiceLines) { text(ln, M + PAD + bubblePad, vy + SZ.voice * 0.92, { px: SZ.voice, color: C.ink, bold: false, maxW: bw }); vy += SZ.voice * LINE_HEIGHT.voice; }
  y += bubbleH + 48;
  meas.font = font(SZ.foot);
  for (const ln of wrap(meas, L('钱包为演示余额，不扣真钱 · 人物地点均为虚构 · 豚豚形象为 SAIG #16 原创示意，仅用于本题，不得另作商用', 'Demo wallet, no real money · fictional people and places · Tuntun character is an original sketch for SAIG #16 only, not for other commercial use'), inner)) { text(ln, M + PAD, y + SZ.foot, { px: SZ.foot, color: C.ink2, bold: false, maxW: inner }); y += SZ.foot * LINE_HEIGHT.foot; }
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
    else if (dr[0] === 'pill') { const [, x, yy, w, h, fill] = dr; roundRect(ctx, { x, y: yy, w, h }, h / 2); ctx.fillStyle = fill; ctx.fill(); }
    else if (dr[0] === 'bubble') {
      const [, x, yy, w, h, fill] = dr; ctx.fillStyle = fill; roundRect(ctx, { x, y: yy, w, h }, BUBBLE_RADIUS); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 56, yy); ctx.lineTo(x + 80, yy - 22); ctx.lineTo(x + 104, yy); ctx.closePath(); ctx.fill();
    }
  }
  ctx.drawImage(small, W / 2 - 120, brandY, 56, 56);
  ctx.font = font(SZ.brand, true); ctx.fillStyle = C.ink; ctx.fillText(L('豚豚日记', 'Tuntun Diary'), W / 2 - 52, brandY + 40);
  checks.minFont = Math.min(checks.minFont, SZ.brand);
  checks.contrast = { body: +contrast(C.ink, '#ffffff').toFixed(2), grey: +contrast(C.ink2, '#ffffff').toFixed(2), bubble: +contrast(C.ink, p.tint).toFixed(2), pill: +contrast(C[fg], C[bg]).toFixed(2) };
  checks.margin = M + PAD;
  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  return { blob, url: URL.createObjectURL(blob), w: W, h: H, checks };
}
