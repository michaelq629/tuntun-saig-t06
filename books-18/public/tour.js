I18N.add({
  tourStep: ['教程 {n} / {total}', 'Step {n} of {total}'], tourNext: ['下一步', 'Next'], tourSkip: ['跳过', 'Skip'], tourDone: ['完成', 'Done'], tourReplay: ['再看一遍', 'Replay'],
  tour0: ['先点这里，进入演示账本（里面有 30 天模拟流水）。', 'First, open the demo ledger (it holds 30 days of simulated records).'],
  tour1: ['收工后点这个话筒，说今天卖了什么、进了什么货，说完再点一下。没有麦克风也没关系，下一步用示例录音。', 'After closing, tap the microphone and say what sold and what you bought; tap again when done. No microphone? The next step uses a sample recording.'],
  tour2: ['点一句示例录音：会播放这段话，交给店里自己的服务器（Whisper）听写，再拆成一条条账目。', 'Tap a sample recording: it plays, our own server (Whisper) transcribes it, and it is split into ledger lines.'],
  tour3: ['核对一下：菜名、数量都能改，金额由程序按菜单价算。没问题就点“记入账本”。', 'Check it: names and quantities can be changed; amounts are computed from menu prices. Then tap “Record”.'],
  tour4: ['日报自动出来了：营业额、进货、结余。每个数字放上鼠标（手机点一下）就能看到怎么算的。周报在旁边。', 'The daily report is ready: revenue, purchases, net. Hover (or tap) any number to see how it is worked out. The weekly report is next to it.'],
  tour5: ['明天备多少料、为什么：同一个星期几的平均 × 天气 × 趋势 × 余量。天气可以改，数字马上重算。', 'How much to prepare tomorrow and why: same-weekday average x weather x trend x buffer. Change the weather and it updates at once.'],
});

const TOUR = {
  total: 5,
  current: 0,
  els: null,
  frame: 0,
  seen() { return STORE.get('books18TourDone') === '1'; },
  visible(selector) { return [...document.querySelectorAll(selector)].find((el) => el.offsetParent !== null); },
  steps: {
    0: { target: () => TOUR.visible('#demoLogin'), text: 'tour0', next: () => { document.addEventListener('booksready', () => TOUR.show(1), { once: true }); $('demoLogin').click(); } },
    1: { target: () => TOUR.visible('#micBtn'), text: 'tour1', next: () => TOUR.show(2) },
    2: { target: () => TOUR.visible('[data-sample]'), text: 'tour2', next: () => { TOUR.waitFor(() => TOUR.visible('#saveBtn'), 3); TOUR.visible('[data-sample]').click(); } },
    3: { target: () => TOUR.visible('#saveBtn'), text: 'tour3', next: () => { const save = TOUR.visible('#saveBtn'); if (save && !save.disabled) save.click(); setTimeout(() => { selectTab('day'); TOUR.show(4); }, 600); } },
    4: { target: () => TOUR.visible('[data-tab=day]'), text: 'tour4', next: () => { selectTab('prep'); TOUR.show(5); } },
    5: { target: () => TOUR.visible('[data-tab=prep]'), text: 'tour5', last: true },
  },
  waitFor(condition, step) {
    this.hide();
    this.current = step;
    const started = Date.now();
    const poll = setInterval(() => {
      if (this.current !== step) { clearInterval(poll); return; }
      if (condition()) { clearInterval(poll); this.show(step); }
      else if (Date.now() - started > 45000) { clearInterval(poll); this.show(step === 3 ? 4 : step); }
    }, 300);
  },
  build() {
    if (this.els) return this.els;
    const ring = document.createElement('div');
    ring.className = 'tour-ring';
    const tipBox = document.createElement('div');
    tipBox.className = 'tour-tip';
    tipBox.setAttribute('role', 'dialog');
    document.body.append(ring, tipBox);
    this.els = { ring, tip: tipBox };
    return this.els;
  },
  hide() {
    this.els?.ring.remove();
    this.els?.tip.remove();
    this.els = null;
    cancelAnimationFrame(this.frame);
  },
  finish() {
    STORE.set('books18TourDone', '1');
    this.current = 0;
    this.hide();
  },
  start() {
    closeSheet();
    if (!state.me) { this.show(0); return; }
    selectTab('record');
    this.show(1);
  },
  show(n) {
    const step = this.steps[n];
    const target = step?.target();
    if (!target) { this.finish(); return; }
    this.current = n;
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    const { ring, tip: box } = this.build();
    const counter = n === 0 ? '' : `<p class="small">${esc(t('tourStep', { n, total: this.total }))}</p>`;
    const buttons = step.last
      ? `<button class="primary" data-tour="finish">${esc(t('tourDone'))}</button><button data-tour="replay">${esc(t('tourReplay'))}</button>`
      : `<button class="primary" data-tour="next">${esc(t('tourNext'))}</button><button class="link" data-tour="skip">${esc(t('tourSkip'))}</button>`;
    box.innerHTML = `${counter}<p><b>${esc(t(step.text))}</b></p><div class="row">${buttons}</div>`;
    box.querySelector('[data-tour=next]')?.addEventListener('click', () => step.next());
    box.querySelector('[data-tour=skip]')?.addEventListener('click', () => this.finish());
    box.querySelector('[data-tour=finish]')?.addEventListener('click', () => this.finish());
    box.querySelector('[data-tour=replay]')?.addEventListener('click', () => this.start());
    const place = () => {
      if (this.current !== n || !this.els) return;
      const el = step.target();
      if (!el) { this.hide(); return; }
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
      const width = Math.min(380, innerWidth - 32);
      box.style.width = `${width}px`;
      box.style.left = `${Math.max(16, Math.min(r.left, innerWidth - width - 16))}px`;
      const below = r.bottom + 16;
      box.style.top = `${below + box.offsetHeight < innerHeight - 8 ? below : Math.max(8, r.top - box.offsetHeight - 16)}px`;
      this.frame = requestAnimationFrame(place);
    };
    cancelAnimationFrame(this.frame);
    place();
  },
  init() {
    document.querySelectorAll('[data-act=tour]').forEach((b) => b.addEventListener('click', () => this.start()));
    document.addEventListener('langchange', () => { if (this.current && this.els) this.show(this.current); });
    if (this.seen()) return;
    const begin = () => { if (!this.current) this.show(state.me ? 1 : 0); };
    if (!AUTH.token()) { begin(); return; }
    document.addEventListener('booksready', begin, { once: true });
    setTimeout(() => { if (!state.me) begin(); }, 3000);
  },
};

TOUR.init();
