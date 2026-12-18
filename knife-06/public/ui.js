// Small shared browser helpers: DOM, tooltips (hover or tap), lightbox, toast, network calls with progress.
import { L } from '/i18n.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(msg, ms = 2600) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.append(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, ms);
}

// Every element with data-tip explains itself: on hover (mouse) or on tap (touch). Tips may contain simple HTML
// written by this app (never user text).
export function initTips() {
  const tip = document.createElement('div'); tip.className = 'tipbox'; tip.hidden = true; document.body.append(tip);
  let cur = null;
  const show = (el) => {
    cur = el; tip.innerHTML = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = Math.min(340, innerWidth - 24);
    tip.style.maxWidth = `${w}px`;
    const left = Math.max(12, Math.min(innerWidth - w - 12, r.left));
    tip.style.left = `${left}px`;
    const below = r.bottom + 8 + tip.offsetHeight < innerHeight;
    tip.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - tip.offsetHeight - 8)}px`;
  };
  const hide = () => { cur = null; tip.hidden = true; };
  document.addEventListener('mouseover', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && el !== cur) show(el); else if (!el && cur) hide(); });
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && matchMedia('(hover: none)').matches && !el.matches('button, a, canvas')) { e.preventDefault(); if (el === cur) hide(); else show(el); }
    else if (!el) hide();
  });
  addEventListener('scroll', hide, { passive: true });
}

// Click any picture to see it large.
export function lightbox(src, caption = '') {
  const box = document.createElement('div'); box.className = 'lightbox';
  box.innerHTML = `<img alt=""><div class="cap"></div><button class="close" aria-label="close">×</button>`;
  $('img', box).src = src; $('.cap', box).textContent = caption;
  const close = () => { box.remove(); removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && close();
  box.addEventListener('click', close); addEventListener('keydown', onKey);
  document.body.append(box);
}

export function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(L('图片无法读取', 'Cannot read the picture'))); im.src = src; });
}

// Any browser-readable image → JPEG with the longest side ≤ 960 px (the detector sees 640; crops need detail), so slow links upload
// ~100 KB instead of 5 MB and the server decodes it quickly.
export async function fileToJpeg(file, maxSide = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const im = await loadImage(url);
    const sc = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return { blob, url: URL.createObjectURL(blob), name: file.name };
  } finally { URL.revokeObjectURL(url); }
}

// GET a built-in sample by name (nothing uploaded) or POST an uploaded JPEG. onStage reports progress for the
// loading overlay; a 25 s timeout means the page never hangs silently on a bad link.
export function analyze(input, onStage = () => {}) {
  const q = new URLSearchParams();
  if (input.sample) q.set('sample', input.sample);
  if (input.set) q.set('set', input.set);
  if (input.nocache) q.set('nocache', '1');
  const get = !!(input.sample || input.set);
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(); const t = performance.now();
    x.open(get ? 'GET' : 'POST', `/api/analyze?${q}`); x.timeout = 25000; x.responseType = 'json';
    if (!get) {
      x.setRequestHeader('content-type', 'image/jpeg');
      x.upload.onprogress = (e) => e.lengthComputable && onStage(L(`上传中 ${Math.round((e.loaded / e.total) * 100)}%`, `Uploading ${Math.round((e.loaded / e.total) * 100)}%`));
      x.upload.onload = () => onStage(L('识别中…', 'Detecting…'));
    } else onStage(L('识别中…', 'Detecting…'));
    x.onload = () => {
      const j = x.response;
      if (x.status !== 200 || !j) return reject(new Error((j && j.error) || `HTTP ${x.status}`));
      j.roundtrip = Math.round(performance.now() - t);
      resolve(j);
    };
    x.ontimeout = () => reject(new Error(L('网络太慢，25 秒没有结果', 'Network too slow: no result in 25 s')));
    x.onerror = () => reject(new Error(L('网络连接失败', 'Network connection failed')));
    x.send(get ? null : input.blob);
  });
}

export async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
