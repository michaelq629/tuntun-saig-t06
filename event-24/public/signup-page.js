import { t, pick, getLang, setLang, applyStatic } from '/i18n.js';
import { $, $$, esc, api, toast, installChrome, openLightbox } from '/ui.js';
import { fullDayTime, clock, dayTime } from '/format.js';

const slug = location.pathname.split('/').filter(Boolean)[1];
const base = `/api/s/${slug}`;
const CODE_KEY = `event24-code-${slug}`;
const view = { event: null, registration: null, partySize: 1, rating: 0 };

function savedCode() {
  try {
    return localStorage.getItem(CODE_KEY);
  } catch {
    return null;
  }
}

function saveCode(code) {
  try {
    if (code) localStorage.setItem(CODE_KEY, code);
    else localStorage.removeItem(CODE_KEY);
  } catch {
    return;
  }
}

function headHtml(event) {
  const seats = event.seatsLeft > 0 ? t('suSeatsLeft', { n: event.seatsLeft, total: event.capacity }) : t('suFull', { n: event.waitlistParties });
  return `<article class="card"><div class="su-head"><img id="su-poster" src="${base}/poster.png" alt="${esc(t('posterAlt'))}">
    <div class="stack" style="gap:8px"><h1 style="font-size:24px">${esc(event.theme)}</h1>
    <p>${esc(fullDayTime(event.startAt))}–${esc(clock(event.endAt))}</p>
    <p class="muted">${esc(t('suMeet'))}：${esc(pick(event.meetingPoint))}</p>
    <div class="chips"><span class="chip ${event.seatsLeft > 0 ? 'ok' : 'warn'}">${esc(seats)}</span><span class="chip plain">${esc(t('suDeadline', { at: dayTime(event.signupDeadlineAt) }))}</span></div></div></div>
    ${event.isSimulated ? `<p class="sim" style="margin-top:16px">${esc(t('suSim', { now: fullDayTime(event.now) }))}</p>` : ''}</article>`;
}

function formHtml(event) {
  if (event.state !== 'open') return `<article class="card empty"><h2>${esc(t(`suState_${event.state}`))}</h2></article>`;
  const sizes = Array.from({ length: event.maxPartySize }, (_, index) => index + 1);
  return `<form class="card form-card" id="su-form" novalidate>
    <h2>${esc(t('suFormTitle'))}</h2>
    <label class="field-plain" id="su-name"><span>${esc(t('suName'))}</span><input name="name" maxlength="20" autocomplete="name" placeholder="${esc(t('suNamePh'))}"><small class="field-err" hidden></small></label>
    <label class="field-plain" id="su-phone"><span>${esc(t('suPhone'))}</span><input name="phone" type="tel" inputmode="numeric" maxlength="13" autocomplete="tel" placeholder="138 0000 0000"><small>${esc(t('suPhoneHelp'))}</small><small class="field-err" hidden></small></label>
    <div class="field-plain" id="su-partySize"><span>${esc(t('suParty'))}</span><div class="party" role="radiogroup">${sizes.map((size) => `<button type="button" role="radio" aria-checked="${size === view.partySize}" class="${size === view.partySize ? 'on' : ''}" data-size="${size}">${esc(t('suPartyN', { n: size }))}</button>`).join('')}</div><small class="field-err" hidden></small></div>
    <div id="su-hasConsent"><label class="check-line"><input type="checkbox" name="hasConsent"><span><b>${esc(t('suConsent'))}</b><br>${esc(pick(event.redLine))}</span></label><small class="field-err" hidden></small></div>
    <button class="btn primary big" id="su-submit" type="submit">${esc(t('suSubmit'))}</button>
    <p class="muted">${esc(t('suAfter'))}</p>
  </form>
  <p class="muted" style="text-align:center"><button class="btn link sm" id="su-have-code">${esc(t('suHaveCode'))}</button></p>`;
}

function kindLabel(kind) {
  return t(`kind_${kind}`);
}

function bookingHtml(registration, event) {
  const statusChip = registration.status === 'confirmed' ? `<span class="chip ok">${esc(t('st_confirmed'))}</span>` : registration.status === 'waitlist' ? `<span class="chip warn">${esc(t('st_waitlist', { n: registration.waitlistPosition }))}</span>` : `<span class="chip plain">${esc(t('st_cancelled'))}</span>`;
  const canCancel = registration.status !== 'cancelled' && !event.hasStarted;
  return `<article class="card stack" id="su-booking" style="gap:16px"><div class="card-h" style="margin:0"><h2>${esc(t('suBooking'))}</h2>${statusChip}</div>
    <div><p class="muted">${esc(t('suCode'))}</p><p class="code-big">${esc(registration.code)}</p><p class="muted">${esc(t('suCodeHelp'))}</p></div>
    <div><h3>${esc(t('suInbox'))}</h3><p class="muted" style="margin-bottom:12px">${esc(t('suInboxHelp'))}</p>
    <ul class="msgs">${[...registration.messages].reverse().map((message) => `<li class="msg"><div class="msg-h"><span class="chip plain">${esc(kindLabel(message.kind))}</span><span>${esc(dayTime(message.sentAt))}</span></div><p>${esc(message.text)}</p></li>`).join('')}</ul></div>
    ${registration.upcoming.length ? `<div><h3>${esc(t('suUpcoming'))}</h3><ul class="list-plain">${registration.upcoming.map((item) => `<li>${esc(kindLabel(item.kind))} · ${esc(fullDayTime(item.dueAt))}</li>`).join('')}</ul></div>` : ''}
    <div class="btn-row">${canCancel ? `<button class="btn ghost" id="su-cancel">${esc(t('suCancel'))}</button>` : ''}<button class="btn link" id="su-refresh">${esc(t('suRefresh'))}</button><button class="btn link" id="su-forget">${esc(t('suForget'))}</button></div>
  </article>`;
}

function feedbackHtml() {
  return `<form class="card form-card" id="fb-form"><h2>${esc(t('fbTitle'))}</h2><p class="muted">${esc(t('fbHelp'))}</p>
    <div class="stars" role="radiogroup" aria-label="${esc(t('fbStars'))}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star ${n <= view.rating ? 'on' : ''}" data-star="${n}" role="radio" aria-checked="${n === view.rating}" aria-label="${n}">★</button>`).join('')}</div>
    <label class="field-plain"><span>${esc(t('fbComment'))}</span><textarea name="comment" maxlength="200" rows="3"></textarea></label>
    <button class="btn primary big" type="submit">${esc(t('fbSubmit'))}</button></form>`;
}

function showFieldError(field, message) {
  const holder = $(`#su-${field}`);
  if (!holder) return toast(message);
  const error = $('.field-err', holder);
  error.textContent = message;
  error.hidden = false;
  holder.classList.add('bad');
  return holder.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function submitForm(form) {
  $$('.field-err', form).forEach((error) => { error.hidden = true; });
  $$('.bad', form).forEach((holder) => holder.classList.remove('bad'));
  const button = $('#su-submit');
  button.disabled = true;
  button.textContent = t('suSubmitting');
  try {
    const response = await fetch(`${base}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: form.name.value, phone: form.phone.value, partySize: view.partySize, hasConsent: form.hasConsent.checked, lang: getLang() }) });
    const body = await response.json();
    if (!response.ok) {
      showFieldError(body.field ?? 'none', getLang() === 'en' ? body.errorEn : body.error);
      return;
    }
    if (body.isDuplicate) {
      toast(t('suDuplicate'));
      return;
    }
    view.registration = body.registration;
    saveCode(body.registration.code);
    toast(t('suDone'));
    await render();
    scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    toast(t('errNetwork'));
  } finally {
    button.disabled = false;
    button.textContent = t('suSubmit');
  }
}

async function loadBooking(code) {
  const result = await api(`${base}/me?code=${encodeURIComponent(code)}`);
  view.registration = result.registration;
  view.event = result.event;
  saveCode(result.registration.code);
}

async function render() {
  const root = $('#su-root');
  view.event = await api(base);
  const isFeedback = new URLSearchParams(location.search).has('feedback');
  const event = view.event;
  if (view.registration) await loadBooking(view.registration.code).catch(() => { view.registration = null; saveCode(null); });
  const main = isFeedback ? (event.hasStarted ? feedbackHtml() : `<article class="card empty"><p>${esc(t('fbNotYet'))}</p></article>`) : view.registration ? bookingHtml(view.registration, event) : formHtml(event);
  root.innerHTML = `${headHtml(event)}${main}<p class="muted" style="padding-bottom:48px">${esc(pick(event.redLine))}</p>`;
  $('#su-poster').addEventListener('click', () => openLightbox(`${base}/poster.png`, t('posterAlt')));
  wire();
}

function wire() {
  const form = $('#su-form');
  if (form) {
    $$('[data-size]', form).forEach((button) => button.addEventListener('click', () => {
      view.partySize = Number(button.dataset.size);
      $$('[data-size]', form).forEach((other) => {
        other.classList.toggle('on', other === button);
        other.setAttribute('aria-checked', String(other === button));
      });
    }));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitForm(form);
    });
  }
  $('#su-have-code')?.addEventListener('click', async () => {
    const code = prompt(t('suCodePrompt'));
    if (!code) return;
    try {
      await loadBooking(code.trim());
      await render();
    } catch (error) {
      toast(error.message);
    }
  });
  $('#su-cancel')?.addEventListener('click', async () => {
    if (!confirm(t('suCancelConfirm'))) return;
    try {
      const result = await api(`${base}/cancel`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: view.registration.code }) });
      view.registration = result.registration;
      toast(t('suCancelled'));
      await render();
    } catch (error) {
      toast(error.message);
    }
  });
  $('#su-refresh')?.addEventListener('click', () => render().then(() => toast(t('suRefreshed'))));
  $('#su-forget')?.addEventListener('click', () => {
    view.registration = null;
    saveCode(null);
    render();
  });
  const feedback = $('#fb-form');
  if (feedback) {
    $$('[data-star]', feedback).forEach((star) => star.addEventListener('click', () => {
      view.rating = Number(star.dataset.star);
      $$('[data-star]', feedback).forEach((other) => {
        other.classList.toggle('on', Number(other.dataset.star) <= view.rating);
        other.setAttribute('aria-checked', String(Number(other.dataset.star) === view.rating));
      });
    }));
    feedback.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        await api(`${base}/feedback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating: view.rating, comment: feedback.comment.value }) });
        $('#su-root').insertAdjacentHTML('afterbegin', `<p class="sim">${esc(t('fbThanks'))}</p>`);
        feedback.remove();
      } catch (error) {
        toast(error.message);
      }
    });
  }
}

async function boot() {
  applyStatic();
  installChrome();
  document.title = t('suTitle');
  $('#btn-lang').addEventListener('click', () => {
    setLang(getLang() === 'zh' ? 'en' : 'zh');
    applyStatic();
    document.title = t('suTitle');
    render();
  });
  const code = savedCode();
  if (code) view.registration = { code };
  try {
    await render();
  } catch (error) {
    $('#su-root').innerHTML = `<article class="card empty"><p>${esc(error.message)}</p></article>`;
  }
}

boot();
