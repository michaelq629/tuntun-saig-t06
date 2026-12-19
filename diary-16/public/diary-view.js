import { esc, L, T, getLang } from '/ui.js';

const STATUS_ICON = {
  done: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1a7f37"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  disputed: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#b25000"/><path d="M12 6.5v7M12 17v.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  none: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#86868b"/><path d="M8 12h8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
};
export const statusIcon = (kind) => STATUS_ICON[kind] || STATUS_ICON.none;
export const oneLiner = (d) => T(d.ending?.zh ? d.ending : d.title);

export function dateLabel(v, lang = getLang()) {
  const L = (zh, en) => (lang === 'en' ? en : zh);
  const [, m, day] = String(v.sc?.date || '').split('-').map(Number);
  const when = m ? L(`${m}月${day}日`, new Date(Date.UTC(2026, m - 1, day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })) : '';
  const errand = { lunch: L('午饭', 'Lunch'), latenight: L('夜宵', 'Late night'), breakfast: L('早饭', 'Breakfast'), custom: L('跑腿', 'Errand') }[v.sc?.id] || '';
  return [when, errand].filter(Boolean).join(' · ');
}

export function markFacts(text, refs, v, meta) {
  const lang = getLang(); const ev = v.log.events.filter((e) => refs.includes(e.id));
  const bad = [...v.check[lang].wrong, ...v.check[lang].invented].map((w) => String(w.what).trim());
  const names = [];
  for (const p of Object.values(meta.places)) names.push(T(p));
  for (const f of Object.values(meta.foods)) names.push(T(f));
  for (const c of Object.values(v.cast)) names.push(T(c.owner), T(c.tuntun));
  const reName = names.filter(Boolean).sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(\\d{1,2}:\\d{2})|([¥￥]\\s?\\d+)${reName ? `|(${reName})` : ''}`, 'g');
  let out = ''; let last = 0;
  for (const m of text.matchAll(re)) {
    out += esc(text.slice(last, m.index)); last = m.index + m[0].length;
    const tok = m[0]; const num = tok.match(/\d+/)?.[0];
    const src = ev.find((e) => JSON.stringify(e.data).includes(tok.includes(':') ? `"${tok}"` : num ? `:${num}` : '') || T(v.chips[e.id]).includes(tok));
    const isBad = bad.some((b) => b && (tok.includes(b) || b.includes(tok)));
    const tip = src ? `${src.at} · ${T(v.chips[src.id])}` : L('出自这一段写到的经过', 'From the steps this paragraph covers');
    out += `<span class="fact${isBad ? ' badf' : ''}" tabindex="0" data-tip="${esc(tip)}">${esc(tok)}</span>`;
  }
  return out + esc(text.slice(last));
}

export function entriesHtml(v, { meta, marked = false } = {}) {
  const lang = getLang();
  return v.diary.entries.map((e, i) => {
    const text = lang === 'en' ? e.en : e.zh;
    return `<div class="dc-entry"><div class="dc-time">${esc(e.at || '')}</div><div class="dc-text" data-i="${i}">${marked ? markFacts(text, e.refs || [], v, meta) : esc(text)}</div></div>`;
  }).join('');
}

export function moneyLine(v) {
  const d = v.receipt.deal;
  if (!d) return L('没谈成，一分钱没花', 'No deal, no money spent');
  return L(`一共 ¥${d.total}（饭钱 ¥${d.foodPrice} + 跑腿费 ¥${d.fee}）· 从豚豚钱包付，演示余额，不扣真钱`, `¥${d.total} in all (food ¥${d.foodPrice} + fee ¥${d.fee}) · paid from the Tuntun wallet, demo balance, no real money`);
}

export function headlineHtml(v) {
  const h = v.diary.headline;
  return `<div class="hl"><span class="hl-ico">${statusIcon(h.kind)}</span><b class="hl-t">${esc(T(h))}</b></div>`;
}
