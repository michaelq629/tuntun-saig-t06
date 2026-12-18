// One shared tooltip for every number on the board and the duty report (rule 10: every number explains itself).
// Mark an element with data-tip='{"w":"what","h":"how it is worked out","s":"where it comes from"}' (use tipAttr()).
// Mouse: hover (small delay for the first one, then instant switching between numbers — no flicker).
// Keyboard: focus. Touch: tap to open, tap again or tap anywhere else to close.
// Closes on mouse leave, scroll, resize, Esc, or when the number is re-rendered. Always kept fully on screen.
const Tip = (() => {
  const css = `.tip{position:fixed;z-index:300;left:0;top:0;max-width:min(340px,calc(100vw - 16px));background:#0b1222;color:#e7edf7;border:1px solid #3b4f75;border-radius:10px;padding:8px 11px;font-size:13px;line-height:1.5;box-shadow:0 10px 30px rgba(0,0,0,.45);pointer-events:none;opacity:0;transition:opacity .12s;font-family:inherit;text-align:left;white-space:normal}
.tip.on{opacity:1}.tip b{display:block;color:#fff;font-size:13.5px;margin-bottom:2px}.tip .h{color:#cbd5e1}.tip .s{color:#8fa1bd;font-size:12px;margin-top:4px;border-top:1px solid #24324d;padding-top:4px}
[data-tip]{cursor:help}[data-tip]:focus-visible{outline:2px solid #38bdf8;outline-offset:2px;border-radius:3px}
.num-tip{text-decoration:underline dotted rgba(143,161,189,.75);text-decoration-thickness:1px;text-underline-offset:4px}`;
  let el = null, cur = null, showT = 0, hideT = 0, lastPointer = 'mouse';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const srcLabel = () => (document.documentElement.lang === 'en' ? 'Source: ' : '来源：');
  function ensure() {
    if (el) return;
    const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    el = document.createElement('div'); el.className = 'tip'; el.id = 'tip'; el.setAttribute('role', 'tooltip'); document.body.append(el);
  }
  function place() {
    if (!cur) return;
    const r = cur.getBoundingClientRect(); const vw = document.documentElement.clientWidth, vh = innerHeight, m = 8, gap = 8;
    el.style.left = '0px'; el.style.top = '0px';
    const w = el.offsetWidth, h = el.offsetHeight;
    // Prefer above the number (never on top of it); flip below if there is no room; shift sideways to stay on screen.
    let top = r.top - gap - h;
    if (top < m) top = r.bottom + gap;
    if (top + h > vh - m) top = Math.max(m, Math.min(vh - m - h, r.top - gap - h)); // very tall: best fit
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(m, Math.min(vw - m - w, left));
    el.style.left = `${Math.round(left)}px`; el.style.top = `${Math.round(top)}px`;
  }
  function show(t) {
    ensure(); clearTimeout(hideT); clearTimeout(showT);
    let d; try { d = JSON.parse(t.dataset.tip); } catch { d = { w: t.dataset.tip }; }
    if (!d || !(d.w || d.h)) return;
    cur = t;
    el.innerHTML = `${d.w ? `<b>${esc(d.w)}</b>` : ''}${d.h ? `<div class="h">${esc(d.h)}</div>` : ''}${d.s ? `<div class="s">${srcLabel()}${esc(d.s)}</div>` : ''}`;
    t.setAttribute('aria-describedby', 'tip');
    place(); el.classList.add('on');
  }
  function hide() {
    clearTimeout(showT); clearTimeout(hideT);
    if (cur) cur.removeAttribute('aria-describedby');
    cur = null; if (el) el.classList.remove('on');
  }
  const target = (n) => (n && n.closest ? n.closest('[data-tip]') : null);
  function init() {
    ensure();
    document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType || 'mouse'; if (!target(e.target)) hide(); }, true);
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      const t = target(e.target); if (!t) return;
      clearTimeout(hideT);
      if (t === cur) return;
      clearTimeout(showT);
      if (cur) show(t); else showT = setTimeout(() => show(t), 120);
    });
    document.addEventListener('pointerout', (e) => {
      if (e.pointerType === 'touch') return;
      const t = target(e.target); if (!t) return;
      if (target(e.relatedTarget) === t) return; // still inside the same number
      clearTimeout(showT); hideT = setTimeout(hide, 90); // a short grace so moving to the next number does not flicker
    });
    // Keyboard: focusing a number (or a tile/button that contains one) shows its explanation.
    const own = (n) => (n && n.matches ? (n.matches('[data-tip]') ? n : n.querySelector('[data-tip]')) : null);
    document.addEventListener('focusin', (e) => { if (lastPointer === 'touch') return; const t = own(e.target); if (t && t !== cur) show(t); });
    document.addEventListener('focusout', (e) => { if (cur && e.target.contains && e.target.contains(cur)) hide(); });
    // Touch: tap toggles the explanation and does not trigger the tile/row underneath.
    document.addEventListener('click', (e) => {
      if (lastPointer !== 'touch') return;
      const t = target(e.target); if (!t) return;
      e.preventDefault(); e.stopPropagation();
      if (t === cur) hide(); else show(t);
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) hide(); });
    addEventListener('scroll', hide, true); addEventListener('resize', hide);
    new MutationObserver(() => { if (cur && !cur.isConnected) hide(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { show, hide, current: () => cur };
})();
// Attribute string for a number: what it is · how it is worked out (with the real inputs) · where it comes from.
function tipAttr(w, h, s, focusable = true) {
  const j = JSON.stringify({ w, h, s }).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return ` data-tip="${j}"${focusable ? ' tabindex="0"' : ''}`;
}
