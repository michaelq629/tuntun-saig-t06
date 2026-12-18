// Guided tour: one highlighted target per step, skippable, replayable via the "演示教程" button.
const Tour = {
  i: 0, steps: [], hole: null, card: null,
  start(steps) {
    this.steps = steps; this.i = 0;
    if (!this.hole) { this.hole = document.createElement('div'); this.hole.className = 'tour-hole'; this.card = document.createElement('div'); this.card.className = 'tour-card'; this.card.id = 'tourCard'; }
    document.body.append(this.hole, this.card);
    this.show();
    this._onResize = () => this.place(); window.addEventListener('resize', this._onResize);
  },
  active() { return !!(this.card && this.card.isConnected); },
  async show() {
    const st = this.steps[this.i]; const txt = t('tourSteps')[this.i];
    if (st.before) await st.before();
    this.card.innerHTML = `<div class="step">${t('tourStep', { i: this.i + 1, n: this.steps.length })}</div><h4>${esc(txt[0])}</h4><p>${esc(txt[1])}</p>
      <div class="row"><button id="tourSkip">${t('tourSkip')}</button><span class="spacer"></span>${this.i ? `<button id="tourPrev">${t('tourPrev')}</button>` : ''}<button class="go" id="tourNext">${this.i === this.steps.length - 1 ? t('tourDone') : t('tourNext')}</button></div>`;
    this.card.querySelector('#tourSkip').onclick = () => this.end();
    this.card.querySelector('#tourNext').onclick = () => this.next();
    const pv = this.card.querySelector('#tourPrev'); if (pv) pv.onclick = () => { this.i--; this.show(); };
    setTimeout(() => this.place(), 60);
  },
  target() { const st = this.steps[this.i]; return typeof st.el === 'function' ? st.el() : document.querySelector(st.el); },
  place() {
    if (!this.active()) return;
    const el = this.target(); const pad = 6;
    if (!el) { this.hole.style.cssText = 'left:50%;top:50%;width:0;height:0'; this.card.style.left = '50%'; this.card.style.top = '30%'; this.card.style.transform = 'translateX(-50%)'; return; }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    Object.assign(this.hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const cw = this.card.offsetWidth, ch = this.card.offsetHeight, vw = innerWidth, vh = innerHeight;
    let left, top;
    if (r.right + 16 + cw < vw) { left = r.right + 16; top = Math.min(Math.max(8, r.top), vh - ch - 8); }
    else if (r.left - 16 - cw > 0) { left = r.left - 16 - cw; top = Math.min(Math.max(8, r.top), vh - ch - 8); }
    else if (r.bottom + 12 + ch < vh) { left = Math.min(Math.max(8, r.left), vw - cw - 8); top = r.bottom + 12; }
    else { left = Math.min(Math.max(8, r.left), vw - cw - 8); top = Math.max(8, r.top - ch - 12); }
    Object.assign(this.card.style, { left: `${left}px`, top: `${top}px`, transform: 'none' });
  },
  next() { if (this.i >= this.steps.length - 1) return this.end(); this.i++; this.show(); },
  // Called by the app when the user clicks the highlighted thing themselves.
  advanceIf(idx) { if (this.active() && this.i === idx) this.next(); },
  end() { this.hole?.remove(); this.card?.remove(); window.removeEventListener('resize', this._onResize); try { localStorage.setItem('b10-tour-done', '1'); } catch {} },
};
