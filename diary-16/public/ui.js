export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let lang = 'zh';
lang = readPref('lang16') || 'zh';
if (/[?&]lang=en/.test(location.search)) lang = 'en';
export function readPref(key) { try { return localStorage.getItem(key); } catch { return null; } }
export function writePref(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }
export const getLang = () => lang;
export const L = (zh, en) => (lang === 'en' ? en : zh);
export const T = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] ?? o.zh ?? '');
const listeners = [];
export const onLang = (fn) => listeners.push(fn);
export function setLang(l) {
  lang = l; writePref('lang16', l);
  applyLang(); listeners.forEach((f) => f(l));
}
export function applyLang(root = document) {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  for (const el of $$('[data-zh]', root)) el.textContent = el.dataset[lang] ?? el.dataset.zh;
  for (const el of $$('[data-zh-tip]', root)) el.dataset.tip = lang === 'en' ? el.dataset.enTip : el.dataset.zhTip;
  for (const el of $$('[data-zh-ph]', root)) el.placeholder = lang === 'en' ? el.dataset.enPh : el.dataset.zhPh;
  for (const el of $$('[data-zh-aria]', root)) el.setAttribute('aria-label', lang === 'en' ? el.dataset.enAria : el.dataset.zhAria);
  for (const el of $$('[data-zh-title]', root)) el.title = lang === 'en' ? el.dataset.enTitle : el.dataset.zhTitle;
  const b = $('#btnLang'); if (b) { b.textContent = lang === 'en' ? '中文' : 'EN'; b.setAttribute('aria-label', lang === 'en' ? '切换到中文' : 'Switch to English'); }
  const t = document.querySelector('title'); if (t?.dataset.zh) t.textContent = lang === 'en' ? t.dataset.en : t.dataset.zh;
}

export async function api(url, body) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 70000);
  try {
    const r = await fetch(url, body === undefined ? { signal: ctl.signal } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(T(j.error) || `HTTP ${r.status}`); e.status = r.status; throw e; }
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(L('网络太慢了，请再试一次', 'The network is slow, please try again'));
    if (e instanceof TypeError) throw new Error(L('连不上服务器，请检查网络后再试', 'Can\'t reach the server, check your connection and try again'));
    throw e;
  } finally { clearTimeout(t); }
}

export function toast(msg, ms = 2600) {
  let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = msg; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), ms);
}

let tipEl = null, tipFor = null, tipAt = 0;
function showTip(el) {
  const txt = el.dataset.tip; if (!txt) return;
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.append(tipEl); }
  tipEl.textContent = txt; tipEl.style.display = 'block'; if (tipFor !== el) tipAt = Date.now(); tipFor = el;
  const r = el.getBoundingClientRect(); const w = Math.min(300, innerWidth - 24);
  tipEl.style.maxWidth = `${w}px`;
  const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
  const left = Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width / 2 - tw / 2));
  let top = r.bottom + 8; if (top + th > innerHeight - 8) top = Math.max(8, r.top - th - 8);
  tipEl.style.left = `${left}px`; tipEl.style.top = `${top}px`;
}
const hideTip = () => { if (tipEl) tipEl.style.display = 'none'; tipFor = null; };
export function initTips() {
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine) {
    document.addEventListener('mouseover', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && el !== tipFor) showTip(el); else if (!el && tipFor) hideTip(); });
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && !el.closest('button,a,input,select,textarea,summary') ) { if (tipFor === el && !fine && Date.now() - tipAt > 400) hideTip(); else showTip(el); }
    else if (!el) hideTip();
  });
  document.addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el); });
  addEventListener('scroll', () => { if (Date.now() - tipAt > 400) hideTip(); }, { passive: true });
}
export const tipAttr = (zh, en) => `tabindex="0" data-zh-tip="${esc(zh)}" data-en-tip="${esc(en)}" data-tip="${esc(L(zh, en))}"`;

let openSheet = null;
export function sheet({ title, body, wide = false, onClose }) {
  closeSheet();
  const back = document.createElement('div'); back.className = 'backdrop';
  const s = document.createElement('div'); s.className = `sheet${wide ? ' wide' : ''}`; s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true');
  s.innerHTML = `<div class="sheet-head"><h2>${title}</h2><button class="icon-btn close" aria-label="${L('关闭', 'Close')}">×</button></div><div class="sheet-body"></div>`;
  const b = s.querySelector('.sheet-body'); if (typeof body === 'string') b.innerHTML = body; else b.append(body);
  back.append(s); document.body.append(back); document.body.classList.add('noscroll');
  const close = () => { back.remove(); document.body.classList.remove('noscroll'); openSheet = null; onClose?.(); };
  s.querySelector('.close').onclick = close;
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  openSheet = { close, el: s };
  setTimeout(() => s.querySelector('.close').focus(), 30);
  return { el: s, body: b, close };
}
const closeSheet = () => openSheet?.close();
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('.lightbox')) $('.lightbox').remove(); else closeSheet(); } });

export function lightbox(src, alt = '') {
  const d = document.createElement('div'); d.className = 'lightbox'; d.setAttribute('role', 'dialog');
  d.innerHTML = `<img src="${src}" alt="${esc(alt)}"><button class="icon-btn close" aria-label="${L('关闭', 'Close')}">×</button>`;
  d.onclick = () => d.remove(); document.body.append(d);
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
