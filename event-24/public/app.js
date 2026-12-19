import { t, pick, getLang, setLang, applyStatic } from '/i18n.js';
import { $, $$, esc, api, toast, installChrome } from '/ui.js';
import { fullDayTime, inputDate, clock } from '/format.js';
import { renderPlanTab, renderCopyTab, renderPosterTab } from '/tabs-make.js';
import { renderSignupTab, renderSummaryTab } from '/tabs-run.js';
import { renderAdmin, renderGuide } from '/admin.js';
import { openJudge } from '/judge.js';
import { startTour, maybeAutoTour } from '/tour.js';

export const TABS = ['plan', 'copy', 'poster', 'signup', 'summary'];
const PICKS = ['pick1', 'pick2', 'pick3'];
const DEFAULT_DAYS_AHEAD = 28;
const DEFAULT_CAPACITY = 30;
const DEFAULT_BUDGET = 6000;

export const state = { info: null, events: [], event: null, tab: 'plan', isBusy: false };

export function chip(kind, label, tip = '') {
  return `<span class="chip ${kind}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${esc(label)}</span>`;
}

export function signupStateChip(signupState) {
  const kinds = { open: 'ok', closed: 'warn', deleted: 'plain' };
  return chip(kinds[signupState] ?? 'plain', t(`state_${signupState}`));
}

function defaultDate() {
  return inputDate(Date.now() + DEFAULT_DAYS_AHEAD * 86_400_000);
}

export function inputForm(values, { submitKey }) {
  const v = { theme: '', date: defaultDate(), time: '14:00', capacity: DEFAULT_CAPACITY, budget: DEFAULT_BUDGET, venue: '', organiser: '', posterTheme: 'brick', ...values };
  const themes = state.info?.posterThemes ?? {};
  return `<form class="card form-card" id="event-form" novalidate>
    <label class="field-plain" id="f-theme"><span>${esc(t('fTheme'))}</span>
      <input name="theme" maxlength="60" required value="${esc(v.theme)}" placeholder="${esc(t('fThemePh'))}" autocomplete="off">
      <small>${esc(t('fThemeHelp'))}</small></label>
    <div class="picks" aria-label="${esc(t('picksLabel'))}">${PICKS.map((key) => `<button type="button" class="pick" data-pick="${esc(t(key))}">${esc(t(key))}</button>`).join('')}</div>
    <div class="row-3">
      <label class="field-plain" id="f-date"><span>${esc(t('fDate'))}</span><input type="date" name="date" required value="${esc(v.date)}"></label>
      <label class="field-plain" id="f-time"><span>${esc(t('fTime'))}</span><input type="time" name="time" required value="${esc(v.time)}"></label>
      <label class="field-plain" id="f-capacity"><span>${esc(t('fCapacity'))}</span><input type="number" name="capacity" inputmode="numeric" min="5" max="200" required value="${esc(v.capacity)}"></label>
    </div>
    <details class="more-inline"><summary>${esc(t('more'))}</summary><div class="more-body">
      <label class="field-plain" id="f-venue"><span>${esc(t('fVenue'))}</span><input name="venue" maxlength="60" value="${esc(v.venue)}" placeholder="${esc(t('fVenuePh'))}"><small>${esc(t('fVenueHelp'))}</small></label>
      <div class="row-2">
        <label class="field-plain" id="f-budget"><span>${esc(t('fBudget'))}</span><input type="number" name="budget" inputmode="numeric" min="0" step="100" value="${esc(v.budget)}"><small>${esc(t('fBudgetHelp'))}</small></label>
        <label class="field-plain" id="f-organiser"><span>${esc(t('fOrganiser'))}</span><input name="organiser" maxlength="30" value="${esc(v.organiser)}" placeholder="江岸区墨以文化"></label>
      </div>
      <label class="field-plain"><span>${esc(t('fPosterTheme'))}</span><select name="posterTheme">${Object.entries(themes).map(([key, theme]) => `<option value="${key}"${key === v.posterTheme ? ' selected' : ''}>${esc(pick(theme.name))}</option>`).join('')}</select></label>
    </div></details>
    <p class="field-err" id="form-err" role="alert" hidden></p>
    <div><button class="btn primary big" id="btn-generate" type="submit">${esc(t(submitKey))}</button></div>
  </form>`;
}

function readForm(form) {
  const data = Object.fromEntries(new FormData(form));
  return { ...data, capacity: Number(data.capacity), budget: Number(data.budget || 0) };
}

export function wireForm(form, onSubmit) {
  $$('.pick', form).forEach((button) => button.addEventListener('click', () => {
    form.theme.value = button.dataset.pick;
    form.theme.focus();
  }));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = $('#form-err', form);
    error.hidden = true;
    const button = $('#btn-generate', form);
    button.disabled = true;
    const label = button.textContent;
    button.textContent = t('generating');
    try {
      await onSubmit(readForm(form));
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}

function eventCard(item) {
  const badge = item.kind === 'sample' ? chip('plain', t('sampleBadge')) : '';
  const sim = item.isSimulated ? chip('warn', t('simBadge'), t('simBadgeTip')) : '';
  return `<button class="event-card" data-open="${esc(item.id)}">
    <span class="chips">${badge}${signupStateChip(item.purgedAt ? 'deleted' : item.signupState)}${sim}</span>
    <b>${esc(item.theme)}</b>
    <span class="muted">${esc(fullDayTime(item.startAt))}</span>
    <span class="muted" data-tip="${esc(t('cardSeatsTip'))}">${esc(t('cardSeats', { seats: item.seatsTaken, capacity: item.capacity, sent: item.sent }))}</span>
  </button>`;
}

async function renderHome() {
  const view = $('#view-home');
  view.innerHTML = `<div class="hero wrap-720"><h1>${esc(t('heroTitle'))}</h1><p>${esc(t('heroSub'))}</p></div>
    <div class="wrap-720">${inputForm({}, { submitKey: 'generate' })}</div>
    <div class="section-h"><h2>${esc(t('yourEvents'))}</h2><span class="muted">${esc(t('yourEventsHint'))}</span></div>
    <div class="cards" id="event-cards"><div class="spinner">${esc(t('loading'))}</div></div>`;
  wireForm($('#event-form'), async (input) => {
    const event = await api('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
    state.event = event;
    location.hash = `#e/${event.id}/plan`;
    toast(t('generatedToast'));
  });
  const { events } = await api('/api/events');
  state.events = events;
  $('#event-cards').innerHTML = events.map(eventCard).join('') || `<p class="muted">${esc(t('noEvents'))}</p>`;
  $$('[data-open]').forEach((card) => card.addEventListener('click', () => { location.hash = `#e/${card.dataset.open}/plan`; }));
}

export async function loadEvent(id) {
  state.event = await api(`/api/events/${id}`);
  return state.event;
}

function tabCount(tab, event) {
  if (tab === 'plan') return `${event.planChecks.passed}/${event.planChecks.total}`;
  if (tab === 'signup') return `${event.seatsTaken}/${event.plan.input.capacity}`;
  return '';
}

function renderEventShell(event) {
  const plan = event.plan;
  const view = $('#view-event');
  view.innerHTML = `<div class="ev-head">
      <a class="back" href="#home">← ${esc(t('allEvents'))}</a>
      <h1>${esc(plan.input.theme)}</h1>
      <div class="meta-line"><span>${esc(fullDayTime(plan.startAt))}–${esc(clock(plan.endAt))}</span><span>${esc(pick(plan.meetingPoint))}</span><span>${esc(t('metaCapacity', { n: plan.input.capacity }))}</span></div>
      ${event.clock.isSimulated ? `<p class="sim" id="sim-banner">${esc(t('simBanner', { now: fullDayTime(event.clock.now) }))}</p>` : ''}
    </div>
    <nav class="seg" id="seg">${TABS.map((tab, index) => `<a href="#e/${event.id}/${tab}" data-tab="${tab}" class="${tab === state.tab ? 'on' : ''}">${index + 1} ${esc(t(`tab_${tab}`))}${tabCount(tab, event) ? ` <span class="n">${esc(tabCount(tab, event))}</span>` : ''}</a>`).join('')}</nav>
    <div id="tab-body" class="stack"></div>`;
  const seg = $('#seg', view);
  const active = $('a.on', seg);
  if (active) seg.scrollLeft = active.offsetLeft - (seg.clientWidth - active.offsetWidth) / 2;
}

const RENDERERS = { plan: renderPlanTab, copy: renderCopyTab, poster: renderPosterTab, signup: renderSignupTab, summary: renderSummaryTab };

export async function renderEvent({ reload = true } = {}) {
  const event = reload || !state.event ? await loadEvent(state.eventId) : state.event;
  renderEventShell(event);
  await RENDERERS[state.tab]($('#tab-body'), event);
}

export function refreshEvent(event) {
  state.event = event;
  return renderEvent({ reload: false });
}

function showView(name) {
  for (const view of ['home', 'event', 'admin', 'guide', 'login']) $(`#view-${view}`).hidden = view !== name;
  $('#btn-logout').hidden = !state.isOrganiser;
  $$('#tabs a').forEach((link) => link.classList.toggle('on', link.dataset.view === name || (name === 'event' && link.dataset.view === 'home')));
}

export async function route() {
  const hash = location.hash.replace(/^#/, '') || 'home';
  const [page, id, tab] = hash.split('/');
  try {
    if (page !== 'guide' && !state.isOrganiser) {
      showView('login');
      renderLogin($('#view-login'));
    } else if (page === 'e' && id) {
      state.eventId = id;
      state.tab = TABS.includes(tab) ? tab : 'plan';
      showView('event');
      await renderEvent({ reload: state.event?.id !== id || !state.event });
    } else if (page === 'admin') {
      showView('admin');
      await renderAdmin($('#view-admin'));
    } else if (page === 'guide') {
      showView('guide');
      renderGuide($('#view-guide'));
    } else {
      showView('home');
      await renderHome();
    }
  } catch (error) {
    toast(error.message);
    if (page === 'e') {
      $('#view-event').innerHTML = `<div class="empty"><p>${esc(error.message)}</p><a class="btn primary" href="#home">${esc(t('allEvents'))}</a></div>`;
    }
  }
  if (!location.hash.startsWith('#e/') || !state.scrollKept) scrollTo({ top: 0, behavior: 'instant' });
  state.scrollKept = false;
}

export function keepScroll() {
  state.scrollKept = true;
}

export async function ensureSampleOpen(tab) {
  if (state.eventId !== state.info.sampleId || state.tab !== tab || location.hash !== `#e/${state.info.sampleId}/${tab}`) {
    location.hash = `#e/${state.info.sampleId}/${tab}`;
    await route();
  }
}

function renderLogin(root) {
  root.innerHTML = `<div class="wrap-720 stack" style="padding-top:48px">
    <div class="hero" style="padding:0"><h1>${esc(t('loginTitle'))}</h1><p>${esc(t('loginSub'))}</p></div>
    <form class="card form-card" id="login-form" novalidate>
      <label class="field-plain"><span>${esc(t('loginPin'))}</span><input name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="12" autofocus>
      ${state.demoPin ? `<small>${esc(t('loginDemoHint', { pin: state.demoPin }))}</small>` : ''}</label>
      <p class="field-err" id="login-err" role="alert" hidden></p>
      <div><button class="btn primary big" type="submit" id="btn-login">${esc(t('loginBtn'))}</button></div>
    </form>
    <article class="card"><h2>${esc(t('loginPublicTitle'))}</h2><p class="muted" style="margin-top:8px">${esc(t('loginPublicBody'))}</p>
      <div class="btn-row" style="margin-top:16px"><a class="btn ghost" href="/s/lhp-walk" target="_blank" rel="noopener">${esc(t('loginOpenSample'))}</a><a class="btn link" href="#guide">${esc(t('navGuide'))}</a></div></article>
  </div>`;
  $('#login-form', root).addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = $('#login-err', root);
    error.hidden = true;
    try {
      await api('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: event.target.pin.value }) });
      state.isOrganiser = true;
      await route();
      maybeAutoTour();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    }
  });
}

export function requireLogin() {
  if (state.isOrganiser) return true;
  toast(t('loginNeeded'));
  location.hash = '#home';
  route();
  return false;
}

async function logout() {
  await api('/api/logout', { method: 'POST' });
  state.isOrganiser = false;
  state.event = null;
  location.hash = '#home';
  await route();
}

function toggleLang() {
  setLang(getLang() === 'zh' ? 'en' : 'zh');
  applyStatic();
  keepScroll();
  route();
}

async function boot() {
  applyStatic();
  installChrome();
  $('#btn-lang').addEventListener('click', toggleLang);
  $('#btn-tour').addEventListener('click', () => requireLogin() && startTour());
  $('#btn-judge').addEventListener('click', () => requireLogin() && openJudge());
  $('#btn-logout').addEventListener('click', logout);
  addEventListener('auth-required', () => {
    if (!state.isOrganiser) return;
    state.isOrganiser = false;
    route();
  });
  state.info = await api('/api/info');
  const session = await api('/api/session');
  state.isOrganiser = session.isOrganiser;
  state.demoPin = session.demoPin;
  addEventListener('hashchange', route);
  await route();
  if (state.isOrganiser) maybeAutoTour();
}

boot();
