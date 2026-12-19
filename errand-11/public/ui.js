export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function storeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function storeSet(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
export const lang = () => storeGet('lang11') || 'zh';
export const L = (zh, en) => (lang() === 'en' ? en : zh);
export const T = (o) => (o ? (lang() === 'en' ? o.en ?? o.zh : o.zh ?? o.en) : '');
export function applyLang(root = document) {
  const en = lang() === 'en';
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  for (const el of root.querySelectorAll('[data-en]')) { if (el.dataset.zh == null) el.dataset.zh = el.innerHTML; el.innerHTML = en ? el.dataset.en : el.dataset.zh; }
  for (const el of root.querySelectorAll('[data-tip-en]')) { if (el.dataset.tipZh == null) el.dataset.tipZh = el.dataset.tip; el.dataset.tip = en ? el.dataset.tipEn : el.dataset.tipZh; }
  for (const el of root.querySelectorAll('[data-ph-en]')) { if (el.dataset.phZh == null) el.dataset.phZh = el.placeholder; el.placeholder = en ? el.dataset.phEn : el.dataset.phZh; }
  for (const el of root.querySelectorAll('[data-al-en]')) { if (el.dataset.alZh == null) el.dataset.alZh = el.getAttribute('aria-label'); el.setAttribute('aria-label', en ? el.dataset.alEn : el.dataset.alZh); }
  const t = document.querySelector('title');
  if (t?.dataset.en) { t.dataset.zh ??= t.textContent; t.textContent = en ? t.dataset.en : t.dataset.zh; }
  const b = $('#btnLang'); if (b) { b.textContent = en ? '中文' : 'EN'; b.setAttribute('aria-label', en ? '切换到中文' : 'Switch to English'); }
}
export function initLang(onChange) {
  if (!history.__errandTop) {
    history.__errandTop = 1;
    history.scrollRestoration = 'manual';
    addEventListener('pageshow', () => scrollTo(0, 0));
  }
  $('#btnLang')?.addEventListener('click', () => {
    storeSet('lang11', lang() === 'en' ? 'zh' : 'en');
    $('.toast')?.remove();
    applyLang(); onChange?.(); document.dispatchEvent(new Event('langchange'));
  });
  applyLang();
}

export function bindViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const apply = () => {
    document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    document.documentElement.style.setProperty('--vvtop', `${Math.round(vv.offsetTop)}px`);
    document.documentElement.classList.add('vv');
  };
  vv.addEventListener('resize', apply);
  vv.addEventListener('scroll', apply);
  apply();
}

export function confirmDialog({ title, body, ok, danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
    const s = sheet(`<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="dlg-acts"><button class="btn ghost" type="button" id="dlgNo">${esc(L('取消', 'Cancel'))}</button><button class="btn ${danger ? 'danger' : 'pri'}" type="button" id="dlgYes">${esc(ok)}</button></div>`, { onClose: () => finish(false) });
    s.el.querySelector('#dlgNo').onclick = () => { finish(false); s.close(); };
    s.el.querySelector('#dlgYes').onclick = () => { finish(true); s.close(); };
    s.el.querySelector('#dlgYes').focus();
  });
}

export async function getJSON(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  const j = await r.json().catch(() => ({ zh: '服务器返回异常', en: 'Bad server response' }));
  if (!r.ok) throw Object.assign(new Error(j.en || j.error || 'error'), { zh: j.zh, en: j.en, status: r.status, body: j });
  return j;
}
export async function postJSON(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({ zh: '服务器返回异常', en: 'Bad server response' }));
  if (!r.ok) throw Object.assign(new Error(j.en || j.error || 'error'), { zh: j.zh || j.detail, en: j.en || j.detail, status: r.status, body: j });
  return j;
}
export const errMsg = (e) => L(e.zh || e.message, e.en || e.message);
export async function busy(btn, fn) {
  if (btn?.dataset.busy) return; if (btn) { btn.dataset.busy = '1'; btn.disabled = true; }
  try { return await fn(); } finally { if (btn) { delete btn.dataset.busy; btn.disabled = false; } }
}

let tipEl = null, tipFor = null;
function showTip(el) {
  const text = el.dataset.tip; if (!text) return;
  tipEl ||= Object.assign(document.createElement('div'), { className: 'tipbox', role: 'tooltip' });
  tipEl.textContent = text; document.body.append(tipEl); tipFor = el;
  const r = el.getBoundingClientRect(); tipEl.style.maxWidth = `${Math.min(320, innerWidth - 24)}px`;
  const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
  const below = r.bottom + th + 10 < innerHeight;
  tipEl.style.left = `${Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width / 2 - tw / 2))}px`;
  tipEl.style.top = `${below ? r.bottom + 8 : r.top - th - 8}px`;
}
export const hideTip = () => { tipEl?.remove(); tipFor = null; };
export function initTips() {
  const fine = matchMedia('(hover: hover)').matches;
  if (fine) document.addEventListener('mouseover', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && el !== tipFor) showTip(el); else if (!el && tipFor) hideTip(); });
  document.addEventListener('click', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && !fine && !el.matches('button,a')) { el === tipFor ? hideTip() : showTip(el); } else if (!el) hideTip(); }, true);
  addEventListener('scroll', hideTip, true);
}

let toastT;
export function toast(msg, bad = false) {
  $('.toast')?.remove(); clearTimeout(toastT);
  const t = Object.assign(document.createElement('div'), { className: `toast${bad ? ' bad' : ''}`, textContent: msg });
  t.setAttribute('role', 'status');
  document.documentElement.style.setProperty('--toast-space', '72px');
  document.body.append(t);
  toastT = setTimeout(() => { t.remove(); if (!$('.toast')) document.documentElement.style.removeProperty('--toast-space'); }, bad ? 4200 : 2600);
}

export function lightbox(html, cap = '') {
  $('.mask')?.remove();
  const lb = document.createElement('div'); lb.className = 'lightbox';
  lb.innerHTML = `<button class="close" aria-label="${L('关闭', 'Close')}">×</button>${html}${cap ? `<div class="cap">${esc(cap)}</div>` : ''}`;
  const close = () => { lb.remove(); removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && close();
  lb.addEventListener('click', (e) => { if (e.target === lb || e.target.closest('.close') || e.target.tagName === 'IMG') close(); });
  addEventListener('keydown', onKey);
  document.body.append(lb);
}

export function sheet(html, { wide = false, onClose } = {}) {
  $$('.mask').forEach((x) => x._close?.());
  const m = document.createElement('div'); m.className = 'mask';
  m.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true"><button class="x" aria-label="${L('关闭', 'Close')}">×</button>${html}</div>`;
  const close = () => { m.remove(); removeEventListener('keydown', onKey); onClose?.(); };
  m._close = close;
  const onKey = (e) => e.key === 'Escape' && close();
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('.x')) close(); });
  addEventListener('keydown', onKey);
  document.body.append(m); applyLang(m);
  m.querySelector('.x').focus({ preventScroll: true });
  return { el: m.firstElementChild, close };
}

export function initShots() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-zoom]'); if (!b) return;
    lightbox(`<img src="${esc(b.dataset.zoom)}" alt="">`, b.dataset.cap || '');
  });
}

export const hm = (ms) => { const d = new Date(ms + 8 * 3600e3); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
export const hmIso = (s) => (s ? s.slice(11, 16) : '');
export const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
