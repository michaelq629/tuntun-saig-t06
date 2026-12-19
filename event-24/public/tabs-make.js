import { t, pick, getLang } from '/i18n.js';
import { $, $$, esc, api, toast, openSheet, closeSheet, openLightbox } from '/ui.js';
import { clock, dayTime, money, inputDate } from '/format.js';
import { state, chip, wireForm, refreshEvent, keepScroll, inputForm } from '/app.js';

const STATUS_MARK = { ok: '✓', warn: '!', fail: '×' };

function roleName(plan, id) {
  if (id === 'system') return t('roleSystem');
  return pick(plan.roles.find((role) => role.id === id)?.name ?? { zh: id, en: id });
}

function checksCard(planChecks) {
  const isAllOk = planChecks.passed === planChecks.total;
  return `<article class="card" id="plan-checks">
    <div class="card-h"><div class="score"><b data-tip="${esc(t('scoreTip'))}" style="color:var(${isAllOk ? '--ok' : '--warn'})">${planChecks.passed}/${planChecks.total}</b><div><h2>${esc(t('checksTitle'))}</h2><p class="muted">${esc(t('checksSub'))}</p></div></div></div>
    <ul class="checks">${planChecks.checks.map((item) => `<li><span class="mark ${item.status}" aria-label="${esc(t(`status_${item.status}`))}">${STATUS_MARK[item.status]}</span><div><h3>${esc(pick(item.label))}</h3><p>${esc(pick(item.detail))}</p></div></li>`).join('')}</ul>
  </article>`;
}

function timelineCard(plan) {
  return `<article class="card" id="plan-timeline"><div class="card-h"><h2>${esc(t('runTitle'))}</h2><span class="muted" data-tip="${esc(t('guestMinutesTip'))}">${esc(t('guestMinutes', { n: plan.guestMinutes }))}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colTime'))}</th><th>${esc(t('colBlock'))}</th><th>${esc(t('colOwner'))}</th><th class="wrap">${esc(t('colNotes'))}</th></tr></thead><tbody>
    ${plan.timeline.map((block) => `<tr class="${block.isStaffOnly ? 'staff' : ''}"><td class="num">${clock(block.startAt)}–${clock(block.endAt)}</td><td>${esc(pick(block.title))}${block.isStaffOnly ? ` ${chip('plain', t('staffOnly'))}` : ''}</td><td>${esc(roleName(plan, block.owner))}</td><td class="wrap">${esc(pick(block.detail))}</td></tr>`).join('')}
    </tbody></table></div></article>`;
}

function rolesCard(plan) {
  return `<article class="card"><div class="card-h"><h2>${esc(t('rolesTitle'))}</h2><span class="muted" data-tip="${esc(t('staffTip'))}">${esc(t('staffTotal', { n: plan.staff }))}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colRole'))}</th><th class="num">${esc(t('colCount'))}</th><th class="wrap">${esc(t('colDuty'))}</th></tr></thead><tbody>
    ${plan.roles.map((role) => `<tr><td>${esc(pick(role.name))}</td><td class="num">${role.count}</td><td class="wrap">${esc(pick(role.duty))}</td></tr>`).join('')}</tbody></table></div></article>`;
}

function prepCard(plan) {
  return `<article class="card"><div class="card-h"><h2>${esc(t('prepTitle'))}</h2><span class="muted">${esc(t('prepSub'))}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colDue'))}</th><th class="wrap">${esc(t('colTask'))}</th><th>${esc(t('colOwner'))}</th></tr></thead><tbody>
    ${plan.prep.map((task) => `<tr><td class="num">${esc(dayTime(task.dueAt))}</td><td class="wrap">${esc(pick(task.title))}</td><td>${esc(roleName(plan, task.owner))}</td></tr>`).join('')}</tbody></table></div></article>`;
}

function materialsCard(plan) {
  const total = plan.materials.reduce((sum, item) => sum + item.cost, 0);
  return `<article class="card"><div class="card-h"><h2>${esc(t('materialsTitle'))}</h2><span class="muted">${esc(t('materialsSub'))}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colItem'))}</th><th class="num">${esc(t('colQty'))}</th><th class="num">${esc(t('colUnit'))}</th><th class="num">${esc(t('colCost'))}</th></tr></thead><tbody>
    ${plan.materials.map((item) => `<tr><td>${esc(pick(item.name))}</td><td class="num"><span data-tip="${esc(pick(item.rule))}">${item.quantity} ${esc(pick(item.unit))}</span></td><td class="num">${money(item.unitPrice)}</td><td class="num">${money(item.cost)}</td></tr>`).join('')}
    <tr class="total"><td>${esc(t('total'))}</td><td></td><td></td><td class="num">${money(total)}</td></tr></tbody></table></div></article>`;
}

function budgetCard(plan) {
  const budget = plan.budget;
  return `<article class="card" id="plan-budget"><div class="card-h"><h2>${esc(t('budgetTitle'))}</h2><span class="chip ${budget.headroom >= 0 ? 'ok' : 'bad'}" data-tip="${esc(t('headroomTip'))}">${esc(budget.headroom >= 0 ? t('headroomOk', { n: money(budget.headroom) }) : t('headroomBad', { n: money(-budget.headroom) }))}</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colItem'))}</th><th class="num">${esc(t('colAmount'))}</th><th class="wrap">${esc(t('colBasis'))}</th></tr></thead><tbody>
    ${budget.lines.map((line) => `<tr><td>${esc(pick(line.name))}</td><td class="num">${money(line.amount)}</td><td class="wrap muted">${esc(pick(line.rule))}</td></tr>`).join('')}
    <tr class="total"><td>${esc(t('total'))}</td><td class="num">${money(budget.total)}</td><td class="wrap muted">${esc(t('budgetOf', { n: money(budget.budget) }))}</td></tr></tbody></table></div></article>`;
}

function risksCard(plan) {
  const rain = plan.rainPlan ? `<div class="callout"><b>${esc(t('rainTitle'))}</b><span>${esc(t('rainTrigger', { h: plan.rainPlan.decisionHoursBefore, trigger: pick(plan.rainPlan.trigger) }))}</span><span>${esc(pick(plan.rainPlan.action))}</span><span>${esc(pick(plan.rainPlan.notify))}</span></div>` : '';
  return `<article class="card"><div class="card-h"><h2>${esc(t('risksTitle'))}</h2></div>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colRisk'))}</th><th class="wrap">${esc(t('colAction'))}</th><th>${esc(t('colOwner'))}</th></tr></thead><tbody>
    ${plan.risks.map((item) => `<tr><td class="wrap" style="min-width:120px">${esc(pick(item.risk))}</td><td class="wrap">${esc(pick(item.action))}</td><td>${esc(roleName(plan, item.owner))}</td></tr>`).join('')}</tbody></table></div>${rain}</article>`;
}

function routeCard(plan) {
  if (!plan.route) return '';
  const isEn = getLang() === 'en';
  const stops = plan.route.stops.map((stop) => `<li><b>${esc(isEn ? stop.nameEn : stop.nameZh)}</b><p>${esc(isEn ? stop.addressEn : stop.addressZh)}</p>
    <div>${stop.facts.map((fact) => `<p>${esc(fact[isEn ? 'en' : 'zh'])} <a class="src" href="${esc(fact.source.url)}" target="_blank" rel="noopener noreferrer">${esc(t('source'))}：${esc(fact.source.publisher)}</a></p>`).join('')}</div></li>`).join('');
  return `<article class="card"><div class="card-h"><h2>${esc(t('routeTitle'))}</h2><span class="muted" data-tip="${esc(t('routeTip'))}">${esc(t('routeSub', { stops: plan.route.stops.length, stopMin: plan.route.stopMinutes, walkMin: plan.route.walkingMinutes }))}</span></div>
    ${plan.route.isLocal ? `<p class="note">${esc(t('routeSourced'))}</p>` : `<p class="note">${esc(t('routeGeneric'))}</p>`}
    <ol class="stops">${stops}</ol></article>`;
}

function openReplan(event) {
  const plan = event.plan;
  const body = openSheet({ title: t('editInputs'), html: `<p class="muted">${esc(t('editInputsHelp'))}</p><div id="replan-slot"></div>` });
  const input = plan.input;
  $('#replan-slot', body).innerHTML = inputForm({ ...input, date: inputDate(plan.startAt), posterTheme: event.posterTheme }, { submitKey: 'replan' });
  const form = $('#event-form', body);
  $('.more-inline', form)?.setAttribute('open', '');
  wireForm(form, async (values) => {
    const updated = await api(`/api/events/${event.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) });
    closeSheet();
    toast(t('replannedToast'));
    await refreshEvent(updated);
  });
}

export async function renderPlanTab(root, event) {
  const plan = event.plan;
  root.innerHTML = `${checksCard(event.planChecks)}
    <div class="btn-row"><a class="btn primary" id="btn-plan-pdf" href="/api/events/${esc(event.id)}/plan.pdf?lang=${getLang()}&download=1">${esc(t('downloadPlan'))}</a>
    <a class="btn ghost" href="/api/events/${esc(event.id)}/plan.pdf?lang=${getLang()}" target="_blank" rel="noopener">${esc(t('viewPlan'))}</a>
    <button class="btn ghost" id="btn-replan">${esc(t('editInputs'))}</button></div>
    ${timelineCard(plan)}
    <div class="grid-2">${rolesCard(plan)}${prepCard(plan)}</div>
    ${routeCard(plan)}
    <div class="grid-2">${materialsCard(plan)}${budgetCard(plan)}</div>
    ${risksCard(plan)}`;
  $('#btn-replan', root).addEventListener('click', () => openReplan(event));
}

function copyChecksChips(check) {
  const chips = [];
  chips.push(chip(check.isWithinLimit ? 'ok' : 'bad', check.limit ? t('charsOf', { n: check.length, max: check.limit }) : t('chars', { n: check.length }), t('charsTip')));
  chips.push(chip(check.banned.length ? 'bad' : 'ok', check.banned.length ? t('bannedFound', { list: check.banned.join(' ') }) : t('bannedNone'), t('bannedTip')));
  chips.push(chip(check.unknownNumbers.length ? 'bad' : 'ok', check.unknownNumbers.length ? t('numbersBad', { list: check.unknownNumbers.join(' ') }) : t('numbersOk'), t('numbersTip')));
  if (check.missing.length) chips.push(chip('bad', t('missingParts', { n: check.missing.length }), check.missing.join(' / ')));
  return chips.join('');
}

function sourceChip(copy) {
  if (copy.source === 'ai') return chip('ok', copy.isCached ? t('srcAiCached') : t('srcAi'), t('srcAiTip'));
  if (copy.source === 'edited') return chip('plain', t('srcEdited'));
  return chip('plain', t('srcTemplate'), t('srcTemplateTip'));
}

export async function renderCopyTab(root, event) {
  const lang = getLang();
  const copy = event.copy[lang];
  const checks = event.copyChecks[lang];
  const parts = [
    { key: 'wechat', title: t('copyWechat'), sub: t('copyWechatSub'), isTall: true },
    { key: 'social', title: t('copySocial'), sub: t('copySocialSub') },
    { key: 'sms', title: t('copySms'), sub: t('copySmsSub') },
  ];
  const notes = (event.copy.notes ?? []).filter((note) => note.lang === lang);
  root.innerHTML = `<article class="card"><div class="card-h"><div><h2>${esc(t('copyTitle'))}</h2><p class="muted">${esc(t('copySub'))}</p></div><span class="chips">${sourceChip(event.copy)}</span></div>
      <div class="btn-row"><button class="btn primary" id="btn-polish"${state.info.llm.isAvailable || state.info.llm.cached ? '' : ' disabled'}>${esc(t('polish'))}</button></div>
      ${state.info.llm.isAvailable ? '' : `<p class="note">${esc(t('polishOff'))}</p>`}
      ${notes.length ? `<p class="note">${esc(t('polishNotes', { n: notes.length, parts: notes.map((note) => t(`part_${note.part}`)).join('、') }))}</p>` : ''}
    </article>
    ${parts.map((part) => `<article class="card copy-card" id="copy-${part.key}"><div class="card-h"><div><h2>${esc(part.title)}</h2><p class="muted">${esc(part.sub)}</p></div><span class="chips">${copyChecksChips(checks[part.key])}</span></div>
      <label class="field-plain"><span class="muted">${esc(t('editHere'))}</span><textarea data-part="${part.key}" class="${part.isTall ? 'tall' : ''}">${esc(copy[part.key])}</textarea></label>
      <div class="btn-row"><button class="btn ghost sm" data-copy="${part.key}">${esc(t('copyBtn'))}</button><button class="btn ghost sm" data-save="${part.key}" hidden>${esc(t('saveEdit'))}</button></div></article>`).join('')}`;
  $$('textarea[data-part]', root).forEach((area) => area.addEventListener('input', () => { $(`[data-save="${area.dataset.part}"]`, root).hidden = false; }));
  $$('[data-copy]', root).forEach((button) => button.addEventListener('click', async () => {
    const area = $(`textarea[data-part="${button.dataset.copy}"]`, root);
    try {
      await navigator.clipboard.writeText(area.value);
    } catch {
      area.select();
      document.execCommand('copy');
    }
    toast(t('copiedToast'));
  }));
  $$('[data-save]', root).forEach((button) => button.addEventListener('click', async () => {
    const part = button.dataset.save;
    const result = await api(`/api/events/${event.id}/copy`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang, [part]: $(`textarea[data-part="${part}"]`, root).value }) });
    toast(t('savedToast'));
    keepScroll();
    await refreshEvent({ ...event, copy: result.copy, copyChecks: result.copyChecks });
  }));
  $('#btn-polish', root).addEventListener('click', async (clickEvent) => {
    const button = clickEvent.currentTarget;
    button.disabled = true;
    button.textContent = t('polishing');
    try {
      const result = await api(`/api/events/${event.id}/polish`, { method: 'POST' });
      toast(result.copy.isCached ? t('polishedCachedToast') : t('polishedToast'));
      keepScroll();
      await refreshEvent({ ...event, copy: result.copy, copyChecks: result.copyChecks });
    } catch (error) {
      toast(error.message);
      button.disabled = false;
      button.textContent = t('polish');
    }
  });
}

export async function renderPosterTab(root, event) {
  const base = `/api/events/${event.id}`;
  const version = `${event.posterTheme}-${event.plan.createdAt}`;
  root.innerHTML = `<div class="poster-wrap">
      <div><img class="poster-img" id="poster-img" src="${base}/poster.png?v=${esc(version)}" alt="${esc(t('posterAlt'))}"><p class="note">${esc(t('posterZoom'))}</p></div>
      <div class="stack">
        <article class="card" id="poster-checks"><div class="card-h"><h2>${esc(t('posterChecksTitle'))}</h2><span id="poster-score" class="chip plain">${esc(t('checking'))}</span></div><ul class="checks" id="poster-check-list"><li><div class="spinner">${esc(t('posterChecking'))}</div></li></ul></article>
        <article class="card"><div class="card-h"><h2>${esc(t('posterColour'))}</h2></div>
          <div class="swatches">${Object.entries(event.posterThemes).map(([key, theme]) => `<button class="swatch ${key === event.posterTheme ? 'on' : ''}" data-theme="${key}" aria-pressed="${key === event.posterTheme}"><i style="background:${esc(theme.accent)}"></i>${esc(pick(theme.name))}</button>`).join('')}</div></article>
        <div class="btn-row"><a class="btn primary" id="btn-poster-pdf" href="${base}/poster.pdf?v=${esc(version)}">${esc(t('downloadPosterPdf'))}</a><a class="btn ghost" href="${base}/poster-share.png?v=${esc(version)}">${esc(t('downloadPosterPng'))}</a></div>
        <p class="note">${esc(t('posterNote'))}</p>
      </div></div>`;
  $('#poster-img', root).addEventListener('click', () => openLightbox($('#poster-img', root).src, t('posterAlt')));
  $$('[data-theme]', root).forEach((button) => button.addEventListener('click', async () => {
    await api(`${base}/poster-theme`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ theme: button.dataset.theme }) });
    keepScroll();
    await refreshEvent({ ...event, posterTheme: button.dataset.theme });
  }));
  const result = await api(`${base}/poster-check`);
  if (!$('#poster-check-list')) return;
  $('#poster-score').className = `chip ${result.passed === result.total ? 'ok' : 'bad'}`;
  $('#poster-score').textContent = t('passedOf', { n: result.passed, total: result.total });
  $('#poster-check-list').innerHTML = result.checks.map((item) => `<li><span class="mark ${item.isOk ? 'ok' : 'bad'}">${item.isOk ? '✓' : '×'}</span><div><h3>${esc(pick(item.label))}</h3><p>${esc(pick(item.detail))}</p></div></li>`).join('');
}
