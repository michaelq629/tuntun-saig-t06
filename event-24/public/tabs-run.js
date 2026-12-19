import { t, pick } from '/i18n.js';
import { $, $$, esc, api, toast } from '/ui.js';
import { clock, clockSeconds, dayTime, fullDayTime, money, duration } from '/format.js';
import { chip, signupStateChip, refreshEvent, keepScroll } from '/app.js';

const OUTBOX_PAGE = 20;
const CLOCK_MAIN = ['t24', 't2', 'start', 'end', 'purge'];
const CLOCK_SMALL = ['hour', 'day', 'reset'];

function tile(value, label, tip, kind = '') {
  return `<div class="tile ${kind}" data-tip="${esc(tip)}" tabindex="0"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
}

const post = (url, body = {}) => api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function moveClock(event, action) {
  const result = await post(`/api/events/${event.id}/clock`, { action });
  const kinds = Object.entries(result.sentByKind).map(([kind, count]) => `${t(`kind_${kind}`)} ${count}`).join('，');
  toast(result.purged ? t('clockPurgedToast', { n: result.purged }) : result.sent ? t('clockSentToast', { n: result.sent, kinds }) : t('clockMovedToast'));
  keepScroll();
  await refreshEvent(result.event);
}

export function clockCard(event) {
  const c = event.clock;
  const lastRun = c.lastRunAt ? clockSeconds(c.lastRunAt) : '–';
  return `<article class="card clock" id="clock-card"><div class="card-h"><h2>${esc(t('clockTitle'))}</h2>${c.isSimulated ? chip('warn', t('clockAhead', { d: duration(c.offsetMs) }), t('clockAheadTip')) : chip('ok', t('clockReal'))}</div>
    <div class="clock-now"><span class="muted">${esc(t('clockNow'))}</span><b>${esc(fullDayTime(c.now))}</b></div>
    <p class="muted" data-tip="${esc(t('schedulerTip', { s: c.tickMs / 1000 }))}">${esc(t('schedulerLine', { s: c.tickMs / 1000, at: lastRun }))}</p>
    <div class="btn-row">${CLOCK_MAIN.map((action) => `<button class="btn ghost sm" data-clock="${action}" data-tip="${esc(t(`clockTip_${action}`))}">${esc(t(`clock_${action}`))}</button>`).join('')}</div>
    <div class="btn-row">${CLOCK_SMALL.map((action) => `<button class="btn link sm" data-clock="${action}">${esc(t(`clock_${action}`))}</button>`).join('')}</div>
  </article>`;
}

function wireClock(root, event) {
  $$('[data-clock]', root).forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await moveClock(event, button.dataset.clock);
    } catch (error) {
      toast(error.message);
      button.disabled = false;
    }
  }));
}

function scheduleCard(event) {
  const times = event.reminderTimes;
  const counts = event.reminderCounts;
  const rows = [
    { kind: 'confirm', when: t('whenInstant') },
    { kind: 't24', when: fullDayTime(times.t24) },
    { kind: 't2', when: fullDayTime(times.t2) },
    { kind: 'thanks', when: fullDayTime(times.thanks) },
  ];
  const cell = (kind, status) => counts[kind]?.[status] ?? 0;
  const rain = event.plan.rainPlan ? `<label class="switch" data-tip="${esc(t('rainSwitchTip'))}"><input type="checkbox" id="rain-switch"${event.isRainPlanOn ? ' checked' : ''}${event.purgedAt ? ' disabled' : ''}> ${esc(t('rainSwitch'))}</label>` : '';
  return `<article class="card" id="schedule-card"><div class="card-h"><h2>${esc(t('scheduleTitle'))}</h2><span class="muted">${esc(t('scheduleSub'))}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colMessage'))}</th><th>${esc(t('colWhen'))}</th><th class="num">${esc(t('colSent'))}</th><th class="num">${esc(t('colPending'))}</th><th class="num" data-tip="${esc(t('skippedTip'))}">${esc(t('colSkipped'))}</th></tr></thead><tbody>
    ${rows.map((row) => `<tr><td>${esc(t(`kind_${row.kind}`))}</td><td>${esc(row.when)}</td><td class="num">${cell(row.kind, 'sent')}</td><td class="num">${cell(row.kind, 'scheduled')}</td><td class="num">${cell(row.kind, 'skipped') + cell(row.kind, 'cancelled')}</td></tr>`).join('')}
    </tbody></table></div>${rain}</article>`;
}

function outboxCard(event, limit) {
  const items = event.outbox.slice(0, limit);
  const list = items.map((item) => `<li class="msg"><div class="msg-h">${chip('plain', t(`kind_${item.kind}`))}<span>${esc(dayTime(item.sentAt))}</span><span>${esc(item.to ?? t('deletedRecipient'))}</span>${item.isSimulated ? chip('warn', t('simSent'), t('simSentTip')) : ''}</div><p>${esc(item.text ?? t('deletedText'))}</p></li>`).join('');
  return `<article class="card" id="outbox-card"><div class="card-h"><h2>${esc(t('outboxTitle'))}</h2><span class="muted" data-tip="${esc(t('outboxTip'))}">${esc(t('outboxCount', { n: event.outboxTotal }))}</span></div>
    ${items.length ? `<ul class="msgs">${list}</ul>` : `<p class="muted">${esc(t('outboxEmpty'))}</p>`}
    ${event.outbox.length > limit ? `<div class="btn-row" style="margin-top:16px"><button class="btn ghost sm" id="outbox-more">${esc(t('showMore'))}</button></div>` : ''}</article>`;
}

function registrationsCard(event) {
  if (event.purgedAt) return `<article class="card"><div class="card-h"><h2>${esc(t('regsTitle'))}</h2></div><p class="muted">${esc(t('regsDeleted', { at: fullDayTime(event.purgedAt) }))}</p></article>`;
  const rows = event.registrations.map((item) => `<tr><td class="fname">${esc(item.code)}</td><td>${esc(item.name)}</td><td class="num">${esc(item.phone)}</td><td class="num">${item.partySize}</td>
    <td>${item.status === 'confirmed' ? chip('ok', item.promotedAt ? t('st_promoted') : t('st_confirmed')) : item.status === 'waitlist' ? chip('warn', t('st_waitlist', { n: item.waitlistPosition })) : chip('plain', t('st_cancelled'))}</td>
    <td>${item.checkedInAt ? chip('ok', `✓ ${clock(item.checkedInAt)}`) : item.status === 'confirmed' ? `<button class="btn link sm" data-checkin="${esc(item.code)}">${esc(t('checkIn'))}</button>` : ''}</td></tr>`).join('');
  return `<article class="card" id="regs-card"><div class="card-h"><h2>${esc(t('regsTitle'))}</h2><span class="muted" data-tip="${esc(t('maskTip'))}">${esc(t('regsMasked'))}</span></div>
    <form class="row-act tight" id="checkin-form" style="margin-bottom:16px"><input class="actual-input" style="width:160px;text-align:left" name="code" maxlength="6" placeholder="${esc(t('codePh'))}" aria-label="${esc(t('codePh'))}" autocomplete="off"><button class="btn ghost sm" type="submit">${esc(t('checkInByCode'))}</button></form>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colCode'))}</th><th>${esc(t('colName'))}</th><th class="num">${esc(t('colPhone'))}</th><th class="num">${esc(t('colSeats'))}</th><th>${esc(t('colStatus'))}</th><th>${esc(t('colCheckIn'))}</th></tr></thead><tbody>${rows || `<tr><td colspan="6" class="muted">${esc(t('regsEmpty'))}</td></tr>`}</tbody></table></div></article>`;
}

function privacyCard(event) {
  return `<article class="card danger" id="privacy-card"><div class="card-h"><h2>${esc(t('privacyTitle'))}</h2>${event.purgedAt ? chip('ok', t('privacyDone')) : chip('plain', t('privacyRecords', { n: event.personalRecords }), t('privacyRecordsTip'))}</div>
    <p class="muted">${esc(t('privacyBody', { at: fullDayTime(event.plan.purgeAt) }))}</p>
    <div class="btn-row" style="margin-top:16px"><button class="btn danger-btn" id="btn-purge"${event.purgedAt ? ' disabled' : ''}>${esc(t('purgeNow'))}</button></div></article>`;
}

export async function renderSignupTab(root, event) {
  const stats = event.stats;
  let outboxLimit = OUTBOX_PAGE;
  const draw = () => {
    root.innerHTML = `<article class="card" id="share-card"><div class="share"><img src="/api/s/${esc(event.slug)}/qr.svg" alt="${esc(t('qrAlt'))}" width="160" height="160">
        <div class="stack" style="gap:12px"><div class="card-h" style="margin:0"><h2>${esc(t('shareTitle'))}</h2>${signupStateChip(event.purgedAt ? 'deleted' : event.signupState)}</div>
        <div class="link-box" id="signup-link">${esc(event.signupUrl)}</div>
        <div class="btn-row"><a class="btn primary" id="btn-open-signup" href="/s/${esc(event.slug)}" target="_blank" rel="noopener">${esc(t('openSignup'))}</a><button class="btn ghost" id="btn-copy-link">${esc(t('copyLink'))}</button></div>
        <p class="muted">${esc(t('deadlineLine', { at: fullDayTime(event.plan.signupDeadlineAt) }))}</p></div></div></article>
      <div class="tiles">
        ${tile(`${event.seatsTaken}/${event.plan.input.capacity}`, t('tileSeats'), t('tileSeatsTip', { parties: stats.confirmedParties }))}
        ${tile(String(stats.waitlistParties), t('tileWaitlist'), t('tileWaitlistTip', { peak: stats.peakWaitlist }))}
        ${tile(String(stats.checkedInSeats), t('tileCheckedIn'), t('tileCheckedInTip'))}
        ${tile(String(stats.sent), t('tileSent'), t('tileSentTip', { onTime: stats.onTime }))}
      </div>
      ${clockCard(event)}
      ${scheduleCard(event)}
      ${outboxCard(event, outboxLimit)}
      ${registrationsCard(event)}
      ${privacyCard(event)}
      <details class="more-inline"><summary>${esc(t('moreDemo'))}</summary><div class="more-body"><p class="muted">${esc(t('eventDayHelp'))}</p><div class="btn-row"><button class="btn ghost sm" id="btn-event-day">${esc(t('eventDay'))}</button>${event.kind === 'sample' ? `<button class="btn ghost sm" id="btn-reset">${esc(t('resetSample'))}</button>` : ''}</div></div></details>`;
    wire();
  };
  const wire = () => {
    wireClock(root, event);
    $('#btn-copy-link', root).addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(event.signupUrl);
        toast(t('copiedToast'));
      } catch {
        toast(event.signupUrl);
      }
    });
    $('#outbox-more', root)?.addEventListener('click', () => {
      outboxLimit += OUTBOX_PAGE;
      draw();
    });
    $('#rain-switch', root)?.addEventListener('change', async (change) => {
      const updated = await post(`/api/events/${event.id}/rain`, { isOn: change.target.checked });
      toast(change.target.checked ? t('rainOnToast') : t('rainOffToast'));
      keepScroll();
      await refreshEvent(updated);
    });
    const checkIn = async (code) => {
      try {
        const result = await post(`/api/events/${event.id}/checkin`, { code });
        toast(t('checkedInToast', { code: result.code }));
        keepScroll();
        await refreshEvent(result.event);
      } catch (error) {
        toast(error.message);
      }
    };
    $$('[data-checkin]', root).forEach((button) => button.addEventListener('click', () => checkIn(button.dataset.checkin)));
    $('#checkin-form', root)?.addEventListener('submit', (submit) => {
      submit.preventDefault();
      checkIn(submit.target.code.value);
    });
    $('#btn-purge', root).addEventListener('click', async () => {
      if (!confirm(t('purgeConfirm'))) return;
      const result = await post(`/api/events/${event.id}/purge`);
      toast(t('purgedToast', { n: result.purged }));
      keepScroll();
      await refreshEvent(result.event);
    });
    $('#btn-event-day', root).addEventListener('click', async () => {
      try {
        const result = await post(`/api/events/${event.id}/event-day`);
        toast(t('eventDayToast', { n: result.checkedIn, f: result.feedback }));
        keepScroll();
        await refreshEvent(result.event);
      } catch (error) {
        toast(error.message);
      }
    });
    $('#btn-reset', root)?.addEventListener('click', async () => {
      if (!confirm(t('resetConfirm'))) return;
      const updated = await post(`/api/events/${event.id}/reset`);
      toast(t('resetToast'));
      await refreshEvent(updated);
    });
  };
  draw();
}

function bars(points) {
  if (!points.length) return '';
  const max = Math.max(...points.map((point) => point.seats));
  return `<div class="bars" role="img" aria-label="${esc(t('curveTitle'))}">${points.map((point) => `<span style="height:${Math.max(2, (point.seats / max) * 100)}%" data-tip="${esc(`${point.day}: ${point.seats}`)}"></span>`).join('')}</div>
    <div class="bars-x"><span>${esc(points[0].day.slice(5))}</span><span>${esc(points[points.length - 1].day.slice(5))}</span></div>`;
}

export async function renderSummaryTab(root, event) {
  const summary = event.summary;
  if (!summary.isReady) {
    root.innerHTML = `<article class="card empty"><h2>${esc(t('summaryNotYet'))}</h2><p>${esc(t('summaryNotYetBody', { at: fullDayTime(event.plan.endAt) }))}</p><button class="btn primary" id="btn-jump-end">${esc(t('jumpToEnd'))}</button></article>`;
    $('#btn-jump-end', root).addEventListener('click', () => moveClock(event, 'end').catch((error) => toast(error.message)));
    return;
  }
  const stats = summary.stats;
  const feedback = summary.feedback;
  const noCheckIns = stats.checkedInSeats === 0 && !event.purgedAt;
  root.innerHTML = `${noCheckIns ? `<p class="sim">${esc(t('noCheckIns'))} <button class="btn link sm" id="btn-fill-day">${esc(t('eventDay'))}</button></p>` : ''}
    <div class="btn-row"><a class="btn primary" id="btn-summary-pdf" href="/api/events/${esc(event.id)}/summary.pdf?lang=${document.documentElement.lang === 'en' ? 'en' : 'zh'}&download=1">${esc(t('downloadSummary'))}</a><a class="btn ghost" href="/api/events/${esc(event.id)}/summary.pdf?lang=${document.documentElement.lang === 'en' ? 'en' : 'zh'}" target="_blank" rel="noopener">${esc(t('viewSummary'))}</a></div>
    <div class="tiles">
      ${tile(`${stats.confirmedSeats}/${event.plan.input.capacity}`, t('sumSignups'), t('sumSignupsTip', { parties: stats.confirmedParties, cancelled: stats.cancelledParties }))}
      ${tile(summary.attendancePercent === null ? t('noCheckInTile') : `${summary.attendancePercent}%`, t('sumTurnout'), t('sumTurnoutTip', { a: stats.checkedInSeats, b: stats.confirmedSeats }), (summary.attendancePercent ?? 0) >= 85 ? 'good' : '')}
      ${tile(String(stats.sent), t('sumReminders'), t('sumRemindersTip', { onTime: summary.onTimePercent, t24: stats.sentByKind.t24, t2: stats.sentByKind.t2 }))}
      ${tile(feedback.average === null ? '–' : `${feedback.average}/5`, t('sumRating'), t('sumRatingTip', { n: feedback.count, dist: feedback.distribution.join(' / ') }))}
    </div>
    <div class="grid-2">
      <article class="card"><div class="card-h"><h2>${esc(t('curveTitle'))}</h2><span class="muted">${esc(t('curveSub'))}</span></div>${bars(stats.signupsByDay) || `<p class="muted">${esc(t('noData'))}</p>`}</article>
      <article class="card"><div class="card-h"><h2>${esc(t('insightsTitle'))}</h2></div>
        <h3>${esc(t('good'))}</h3><ul class="list-plain">${summary.insights.good.map((item) => `<li>${esc(pick(item))}</li>`).join('') || `<li class="muted">${esc(t('noData'))}</li>`}</ul>
        <h3 style="margin-top:16px">${esc(t('improve'))}</h3><ul class="list-plain">${summary.insights.improve.map((item) => `<li>${esc(pick(item))}</li>`).join('') || `<li class="muted">${esc(t('noData'))}</li>`}</ul></article>
    </div>
    <article class="card" id="actuals-card"><div class="card-h"><h2>${esc(t('actualsTitle'))}</h2><span class="chip ${summary.budget.difference <= 0 ? 'ok' : 'bad'}">${esc(summary.budget.difference <= 0 ? t('underBy', { n: money(-summary.budget.difference) }) : t('overBy', { n: money(summary.budget.difference) }))}</span></div>
      <form id="actuals-form"><div class="tbl-wrap"><table><thead><tr><th>${esc(t('colItem'))}</th><th class="num">${esc(t('colPlanned'))}</th><th class="num">${esc(t('colActual'))}</th></tr></thead><tbody>
      ${summary.budget.lines.map((line) => `<tr><td>${esc(pick(line.name))}</td><td class="num">${money(line.planned)}</td><td class="num"><input class="actual-input" type="number" inputmode="numeric" min="0" name="${esc(line.id)}" value="${line.isEntered ? line.actual : ''}" placeholder="${line.planned}" aria-label="${esc(pick(line.name))}"></td></tr>`).join('')}
      <tr class="total"><td>${esc(t('total'))}</td><td class="num">${money(summary.budget.planned)}</td><td class="num">${money(summary.budget.actual)}</td></tr></tbody></table></div>
      <div class="btn-row" style="margin-top:16px"><button class="btn ghost sm" type="submit">${esc(t('saveActuals'))}</button><span class="muted">${esc(t('actualsHelp'))}</span></div></form></article>
    ${feedback.praise.length ? `<article class="card"><div class="card-h"><h2>${esc(t('voicesTitle'))}</h2></div><ul class="msgs">${feedback.praise.map((quote) => `<li class="msg"><p>“${esc(quote)}”</p></li>`).join('')}</ul></article>` : ''}
    <article class="card"><div class="card-h"><h2>${esc(t('photosTitle'))}</h2><span class="muted">${esc(t('photosSub'))}</span></div><div class="photo-slots"><div>${esc(t('photo1'))}</div><div>${esc(t('photo2'))}</div><div>${esc(t('photo3'))}</div></div></article>
    <p class="muted">${esc(summary.purgedAt ? t('sumDeleted', { at: fullDayTime(summary.purgedAt) }) : t('sumWillDelete', { at: fullDayTime(summary.purgeAt) }))}</p>`;
  $('#btn-fill-day', root)?.addEventListener('click', async () => {
    try {
      const result = await post(`/api/events/${event.id}/event-day`);
      toast(t('eventDayToast', { n: result.checkedIn, f: result.feedback }));
      await refreshEvent(result.event);
    } catch (error) {
      toast(error.message);
    }
  });
  $('#actuals-form', root).addEventListener('submit', async (submit) => {
    submit.preventDefault();
    const lines = Object.fromEntries(new FormData(submit.target));
    try {
      const updated = await api(`/api/events/${event.id}/actuals`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lines }) });
      toast(t('savedToast'));
      keepScroll();
      await refreshEvent(updated);
    } catch (error) {
      toast(error.message);
    }
  });
}

