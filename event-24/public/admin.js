import { t } from '/i18n.js';
import { $$, esc, api } from '/ui.js';
import { fullDayTime, clockSeconds } from '/format.js';
import { state, signupStateChip, chip } from '/app.js';

export async function renderAdmin(root) {
  root.innerHTML = `<div class="dash"><div class="spinner">${esc(t('loading'))}</div></div>`;
  const [{ events, scheduler }, info] = await Promise.all([api('/api/events'), api('/api/info')]);
  state.info = info;
  const lastRun = scheduler.lastRunAt ? clockSeconds(scheduler.lastRunAt) : '–';
  const personal = events.reduce((sum, item) => sum + item.personalRecords, 0);
  root.innerHTML = `<div class="dash">
    <div><h1>${esc(t('adminTitle'))}</h1><p class="muted">${esc(t('adminSub'))}</p></div>
    <div class="tiles">
      <div class="tile" data-tip="${esc(t('aEventsTip'))}" tabindex="0"><b>${events.length}</b><span>${esc(t('aEvents'))}</span></div>
      <div class="tile" data-tip="${esc(t('aSchedulerTip', { s: info.scheduler.tickMs / 1000 }))}" tabindex="0"><b>${esc(lastRun)}</b><span>${esc(t('aScheduler', { n: scheduler.runs }))}</span></div>
      <div class="tile" data-tip="${esc(t('aSentTip'))}" tabindex="0"><b>${events.reduce((sum, item) => sum + item.sent, 0)}</b><span>${esc(t('aSent'))}</span></div>
      <div class="tile" data-tip="${esc(t('aPersonalTip'))}" tabindex="0"><b>${personal}</b><span>${esc(t('aPersonal'))}</span></div>
    </div>
    <article class="card"><div class="card-h"><h2>${esc(t('aAiTitle'))}</h2>${info.llm.isAvailable ? chip('ok', t('aAiOn')) : chip('plain', t('aAiOff'))}</div>
      <p class="muted">${esc(t('aAiBody', { model: info.llm.model, cached: info.llm.cached }))}</p></article>
    <article class="card"><div class="card-h"><h2>${esc(t('aListTitle'))}</h2></div>
      <div class="tbl-wrap"><table><thead><tr><th>${esc(t('colTheme'))}</th><th>${esc(t('colDate'))}</th><th class="num">${esc(t('colSeats'))}</th><th class="num">${esc(t('colSent'))}</th><th>${esc(t('colNextDue'))}</th><th class="num" data-tip="${esc(t('aPersonalTip'))}">${esc(t('colPersonal'))}</th><th>${esc(t('colStatus'))}</th></tr></thead><tbody>
      ${events.map((item) => `<tr class="clickable" tabindex="0" data-open="${esc(item.id)}"><td class="wrap">${esc(item.theme)}</td><td>${esc(fullDayTime(item.startAt))}</td><td class="num">${item.seatsTaken}/${item.capacity}</td><td class="num">${item.sent}</td><td>${item.nextDueAt ? esc(fullDayTime(item.nextDueAt)) : '–'}</td><td class="num">${item.personalRecords}</td><td>${signupStateChip(item.purgedAt ? 'deleted' : item.signupState)}</td></tr>`).join('')}
      </tbody></table></div></article>
  </div>`;
  $$('[data-open]', root).forEach((row) => {
    const open = () => { location.hash = `#e/${row.dataset.open}/signup`; };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (event) => { if (event.key === 'Enter') open(); });
  });
}

export function renderGuide(root) {
  const sections = ['g1', 'g2', 'g3', 'g4', 'g5'];
  root.innerHTML = `<div class="doc">
    <div><h1>${esc(t('guideTitle'))}</h1><p class="muted" style="margin-top:12px">${esc(t('guideSub'))}</p></div>
    ${sections.map((key) => `<section><h2>${esc(t(`${key}Title`))}</h2><ul>${t(`${key}Body`).split('\n').map((line) => `<li>${esc(line)}</li>`).join('')}</ul></section>`).join('')}
    <section><h2>${esc(t('gLinksTitle'))}</h2><ul>
      <li><a href="/README.md" target="_blank" rel="noopener">README.md</a></li>
      <li><a href="/samples/README.md" target="_blank" rel="noopener">${esc(t('gSamples'))}</a></li>
    </ul></section>
    <p class="muted">${esc(t('fictional'))}</p>
  </div>`;
}
