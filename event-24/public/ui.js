import { t } from '/i18n.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error(t('errNetwork'));
  }
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) dispatchEvent(new CustomEvent('auth-required'));
  if (!response.ok) throw new Error(document.documentElement.lang === 'en' ? body.errorEn ?? body.error : body.error ?? t('errNetwork'));
  return body;
}

let toastTimer = 0;
export function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 3200);
}

let lastFocus = null;
let onSheetClose = null;
export function openSheet({ title, html, wide = false, onClose = null }) {
  lastFocus = document.activeElement;
  onSheetClose = onClose;
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet').classList.toggle('wide', wide);
  $('#sheet').hidden = false;
  $('#backdrop').hidden = false;
  $('#sheet-body').scrollTop = 0;
  $('#sheet-close').focus();
  return $('#sheet-body');
}

export function isSheetOpen() {
  return !$('#sheet').hidden;
}

export function closeSheet() {
  if ($('#sheet').hidden) return;
  $('#sheet').hidden = true;
  $('#backdrop').hidden = true;
  if (onSheetClose) onSheetClose();
  onSheetClose = null;
  lastFocus?.focus?.();
}

export function openLightbox(src, alt = '') {
  $('#lightbox-img').src = src;
  $('#lightbox-img').alt = alt;
  $('#lightbox').hidden = false;
  $('#lightbox-close').focus();
}

function closeLightbox() {
  $('#lightbox').hidden = true;
  $('#lightbox-img').removeAttribute('src');
}

function showTip(target) {
  const tip = $('#tip');
  tip.textContent = target.dataset.tip;
  tip.hidden = false;
  const rect = target.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), innerWidth - width - 8);
  const top = rect.bottom + 8 + height > innerHeight - 8 ? rect.top - height - 8 : rect.bottom + 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${Math.max(8, top)}px`;
}

function hideTip() {
  $('#tip').hidden = true;
}

export function installChrome() {
  $('#sheet-close').addEventListener('click', closeSheet);
  $('#backdrop').addEventListener('click', closeSheet);
  $('#lightbox').addEventListener('click', closeLightbox);
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!$('#lightbox').hidden) closeLightbox();
    else closeSheet();
  });
  document.addEventListener('pointerover', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (target && event.pointerType === 'mouse') showTip(target);
  });
  document.addEventListener('pointerout', (event) => {
    if (event.target.closest?.('[data-tip]')) hideTip();
  });
  document.addEventListener('focusin', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (target) showTip(target);
  });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('click', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (target && !target.closest('button, a, tr.clickable')) showTip(target);
    else hideTip();
  });
  addEventListener('scroll', hideTip, { passive: true, capture: true });
}
