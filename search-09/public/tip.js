// One tooltip for every element with data-tip: shown on hover, keyboard focus or tap; positioned inside
// the viewport (never clipped); hidden on mouseleave, scroll, Esc or a tap elsewhere.
(() => {
  const tip = document.getElementById('tip');
  let owner = null;
  const hide = () => { tip.hidden = true; owner = null; };
  function show(el) {
    owner = el;
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), m = 8;
    let x = Math.min(Math.max(m, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - m);
    let y = r.bottom + m;
    if (y + t.height > innerHeight - m) y = Math.max(m, r.top - t.height - m);
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  const find = (e) => e.target.closest?.('[data-tip]');
  document.addEventListener('mouseover', (e) => { const el = find(e); if (el && el !== owner) show(el); });
  document.addEventListener('mouseout', (e) => { const el = find(e); if (el && el === owner && !el.contains(e.relatedTarget)) hide(); });
  document.addEventListener('focusin', (e) => { const el = find(e); if (el) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('click', (e) => { const el = find(e); if (el && el !== owner) show(el); else if (!el) hide(); }, true);
  addEventListener('scroll', hide, true);
  addEventListener('resize', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  document.querySelectorAll('[data-tip]').forEach((el) => { if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT)$/.test(el.tagName)) el.tabIndex = 0; });
  window.tipHide = hide;
})();
