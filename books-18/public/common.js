const STORE = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { return null; } return value; },
  remove(key) { try { localStorage.removeItem(key); } catch { return null; } return null; },
};

const BOOT = (() => { try { return JSON.parse(document.getElementById('boot').textContent); } catch { return {}; } })();

const I18N = {
  lang: 'zh',
  dict: {
    langBtn: ['EN', '中文'], langAria: ['Switch to English', '切换到中文'],
    brand: ['陶仙居 · 店主账本', 'Taoxianju · Owner\'s ledger'], brandSub: ['说一句，账就记好了', 'Say it once, the books are done'],
    tourBtn: ['演示教程', 'Show me how'], judgeBtn: ['评审演示', 'Judge demo'], guideBtn: ['使用说明', 'Guide'],
    close: ['关闭', 'Close'], netErr: ['网络不好，没连上，请再试一次。', 'Network problem - please try again.'],
    yuan: ['元', 'yuan'], simulated: ['模拟', 'simulated'],
    weekday: [['周一', '周二', '周三', '周四', '周五', '周六', '周日'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']],
  },
  add(entries) { Object.assign(this.dict, entries); },
  pick(pair) { return pair ? pair[this.lang] ?? pair.zh ?? '' : ''; },
  init() {
    const fromUrl = new URLSearchParams(location.search).get('lang');
    this.lang = fromUrl === 'en' || fromUrl === 'zh' ? fromUrl : STORE.get('lang') === 'en' ? 'en' : 'zh';
    this.apply();
    document.querySelectorAll('[data-act=lang]').forEach((b) => b.addEventListener('click', () => this.toggle()));
  },
  toggle() {
    this.lang = this.lang === 'zh' ? 'en' : 'zh';
    STORE.set('lang', this.lang);
    const url = new URL(location.href);
    url.searchParams.set('lang', this.lang);
    history.replaceState(null, '', url);
    this.apply();
    document.dispatchEvent(new Event('langchange'));
  },
  apply(root = document) {
    document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
    root.querySelectorAll('[data-i]').forEach((el) => { el.textContent = t(el.dataset.i); });
    root.querySelectorAll('[data-i-ph]').forEach((el) => { el.placeholder = t(el.dataset.iPh); });
    root.querySelectorAll('[data-i-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.iAria)); });
    root.querySelectorAll('[data-i-tip]').forEach((el) => { el.dataset.tip = t(el.dataset.iTip); });
    root.querySelectorAll('[data-lang]').forEach((el) => { el.hidden = el.dataset.lang !== this.lang; });
    const title = document.querySelector('[data-i-title]');
    if (title) document.title = t(title.dataset.iTitle);
  },
};

function t(key, vars) {
  const pair = I18N.dict[key];
  let text = pair ? pair[I18N.lang === 'en' ? 1 : 0] : key;
  if (vars && typeof text === 'string') for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const yuanText = (fen) => {
  const abs = Math.abs(fen);
  const text = abs % 100 === 0 ? (abs / 100).toLocaleString('en-US') : (abs / 100).toLocaleString('en-US', { minimumFractionDigits: abs % 10 === 0 ? 1 : 2, maximumFractionDigits: 2 });
  return `${fen < 0 ? '−' : ''}${text}`;
};
const money = (fen) => `¥${yuanText(fen)}`;
const tip = (text) => `data-tip="${esc(text)}" tabindex="0"`;
const weekdayName = (index) => t('weekday')[index];
const dayLabel = (day) => {
  const [, m, d] = day.split('-').map(Number);
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return I18N.lang === 'en' ? `${weekdayName(weekday)} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}` : `${m}月${d}日 ${weekdayName(weekday)}`;
};
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weatherName = (id) => I18N.pick((BOOT.weather ?? []).find((w) => w.id === id));
const nameOf = (pair) => I18N.pick(pair);

const AUTH = {
  token() { return STORE.get('books18Token') ?? ''; },
  set(token) { STORE.set('books18Token', token); },
  clear() { STORE.remove('books18Token'); },
};

async function api(path, { body, raw, method } = {}) {
  let response;
  const headers = { authorization: `Bearer ${AUTH.token()}` };
  try {
    if (raw) response = await fetch(path, { method: 'POST', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: raw });
    else if (body !== undefined) response = await fetch(path, { method: method ?? 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    else response = await fetch(path, { headers });
  } catch {
    throw Object.assign(new Error(t('netErr')), { status: 0 });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) AUTH.clear();
    throw Object.assign(new Error(data.error ? I18N.pick(data.error) : `HTTP ${response.status}`), { status: response.status, data });
  }
  return data;
}

async function download(path, fallbackName) {
  const response = await fetch(path, { headers: { authorization: `Bearer ${AUTH.token()}` } });
  if (!response.ok) throw new Error(t('netErr'));
  const blob = await response.blob();
  const match = /filename\*=UTF-8''([^;]+)/.exec(response.headers.get('content-disposition') ?? '');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = match ? decodeURIComponent(match[1]) : fallbackName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

let toastTimer = 0;
function toast(message, ms = 2800) {
  document.querySelectorAll('.toast').forEach((el) => el.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ms);
}

function openSheet(title, html, onReady) {
  closeSheet();
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="x" data-close aria-label="${esc(t('close'))}">×</button><h2>${esc(title)}</h2><div class="sheet-body">${html}</div></div>`;
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) closeSheet(); });
  document.body.append(back);
  back.querySelector('[data-close]').focus();
  onReady?.(back.querySelector('.sheet-body'));
  return back;
}
function closeSheet() { document.querySelectorAll('.sheet-back').forEach((el) => el.remove()); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

const TIP_TOGGLE_GRACE_MS = 400;
(function tooltips() {
  let box = null;
  let owner = null;
  let shownAt = 0;
  const hide = () => { box?.remove(); box = null; owner = null; };
  const show = (el) => {
    if (!el.dataset.tip) return;
    hide();
    owner = el;
    shownAt = Date.now();
    box = document.createElement('div');
    box.className = 'tipbox';
    box.setAttribute('role', 'tooltip');
    box.textContent = el.dataset.tip;
    document.body.append(box);
    const r = el.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - box.offsetWidth / 2, innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${r.top - box.offsetHeight - 8 > 8 ? r.top - box.offsetHeight - 8 : r.bottom + 8}px`;
  };
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const el = e.target.closest?.('[data-tip]'); if (el && el !== owner) show(el); else if (!el && owner) hide(); });
  document.addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && !el.closest('button')) { if (el !== owner) show(el); else if (Date.now() - shownAt > TIP_TOGGLE_GRACE_MS) hide(); } else if (!el) hide();
  }, true);
  addEventListener('scroll', hide, { passive: true });
})();
