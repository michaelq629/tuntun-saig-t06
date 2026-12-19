import { t, pick } from '/i18n.js';
import { $, esc, api, openSheet } from '/ui.js';
import { state } from '/app.js';

const REQUIRED_README_SECTIONS = ['亮点', '验收标准', '怎么工作', '代码地图', '技术栈', '运行', '红线', 'English'];
const SAMPLE_FILES = ['plan.pdf', 'plan-en.pdf', 'copy.md', 'poster-A3-bleed.pdf', 'poster.png', 'signup-form.png', 'reminder-log.md', 'summary.pdf', 'summary-en.pdf', 'README.md'];
const LOCKED_PROBES = [['GET', '/api/events'], ['GET', '/api/events/sample'], ['DELETE', '/api/events/sample'], ['POST', '/api/events/sample/purge'], ['POST', '/api/events/sample/checkin'], ['POST', '/api/events/sample/clock'], ['GET', '/api/events/sample/summary.pdf'], ['POST', '/api/demo/sandbox']];
const EXPORT_PROBES = ['/api/events/sample/export', '/api/events/sample/registrations.csv', '/api/events/sample/registrations', '/api/s/lhp-walk/list'];

const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const passTag = (isPass) => `<span class="chip ${isPass ? 'ok' : 'bad'}">${esc(isPass ? t('passTag') : t('failTag'))}</span>`;
const kpi = (isPass, text) => `<div class="kpi">${passTag(isPass)}<b>${esc(text)}</b></div>`;
const rows = (items) => `<ul class="jlist">${items.map(([isPass, text]) => `<li>${isPass ? '✓' : '✗'} ${esc(text)}</li>`).join('')}</ul>`;

async function expectError(promise) {
  try {
    await promise;
    return null;
  } catch (error) {
    return error.message;
  }
}

async function runPlan(out) {
  const sample = await api(`/api/events/${state.info.sampleId}`);
  const checks = sample.planChecks;
  const budgetSum = sample.plan.budget.lines.reduce((sum, line) => sum + line.amount, 0);
  const gaps = sample.plan.timeline.slice(1).filter((block, index) => block.startAt !== sample.plan.timeline[index].endAt).length;
  const tight = await api('/api/events', json({ theme: '汉口老照片分享会', date: new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10), time: '19:00', capacity: 80, budget: 1000, isDemo: true }));
  const tightBudget = tight.planChecks.checks.find((item) => item.id === 'budget');
  const emptyError = await expectError(api('/api/events', json({ theme: '', date: '2027-01-16', time: '14:00', capacity: 30, budget: 3000, isDemo: true })));
  const isPass = checks.passed === checks.total && budgetSum === sample.plan.budget.total && gaps === 0 && tightBudget.status === 'fail' && Boolean(emptyError);
  out.innerHTML = `${kpi(isPass, t('j1Result', { passed: checks.passed, total: checks.total }))}
    ${rows([
      [gaps === 0, t('j1Timeline', { n: sample.plan.timeline.length, gaps })],
      [budgetSum === sample.plan.budget.total, t('j1Budget', { sum: budgetSum, total: sample.plan.budget.total, budget: sample.plan.budget.budget })],
      [true, t('j1Staff', { staff: sample.plan.staff, materials: sample.plan.materials.length, prep: sample.plan.prep.length, risks: sample.plan.risks.length })],
      [tightBudget.status === 'fail', `${t('j1Tight')}${pick(tightBudget.detail)}`],
      [Boolean(emptyError), t('j1Empty', { msg: emptyError ?? '-' })],
    ])}
    <div class="row-act tight"><a class="btn link sm" href="#e/${esc(state.info.sampleId)}/plan" data-close>${esc(t('j1Open'))}</a><a class="btn link sm" href="/api/events/${esc(state.info.sampleId)}/plan.pdf" target="_blank" rel="noopener">${esc(t('j1Pdf'))}</a></div>`;
}

async function runSignup(out) {
  const sandbox = await api('/api/demo/sandbox', { method: 'POST' });
  const slug = sandbox.slug;
  const base = `/api/s/${slug}`;
  const start = sandbox.seatsTaken;
  const first = await api(`${base}/register`, json({ name: '评审甲', phone: '13700000001', partySize: 2, hasConsent: true }));
  const second = await api(`${base}/register`, json({ name: '评审乙', phone: '13700000002', partySize: 1, hasConsent: true }));
  const noConsent = await expectError(api(`${base}/register`, json({ name: '评审丙', phone: '13700000003', partySize: 1, hasConsent: false })));
  const badPhone = await expectError(api(`${base}/register`, json({ name: '评审丁', phone: '12345', partySize: 1, hasConsent: true })));
  const duplicate = await api(`${base}/register`, json({ name: '评审甲', phone: '13700000001', partySize: 2, hasConsent: true }));
  const cancelled = await api(`${base}/cancel`, json({ code: first.registration.code }));
  const steps = [];
  for (const action of ['t24', 't2', 'end']) {
    const result = await api(`/api/events/${sandbox.id}/clock`, json({ action }));
    steps.push({ action, sent: result.sent, confirmed: result.event.stats.confirmedParties });
  }
  const again = await api(`/api/events/${sandbox.id}/clock`, json({ action: 'hour' }));
  const inbox = await api(`${base}/me?code=${second.registration.code}`);
  const kinds = inbox.registration.messages.map((message) => message.kind);
  const isPass = first.registration.status === 'confirmed' && second.registration.status === 'waitlist' && Boolean(noConsent) && Boolean(badPhone) && duplicate.isDuplicate && cancelled.promoted === 1
    && steps.every((step) => step.sent === step.confirmed) && again.sent === 0 && ['waitlist', 'promoted', 't24', 't2', 'thanks'].every((kind) => kinds.includes(kind));
  out.innerHTML = `${kpi(isPass, t('j2Result', { sent: steps.reduce((sum, step) => sum + step.sent, 0) }))}
    ${rows([
      [first.registration.status === 'confirmed', t('j2First', { start, code: first.registration.code })],
      [second.registration.status === 'waitlist', t('j2Second', { n: second.registration.waitlistPosition })],
      [Boolean(noConsent) && Boolean(badPhone), t('j2Invalid', { a: noConsent ?? '-', b: badPhone ?? '-' })],
      [duplicate.isDuplicate, t('j2Duplicate')],
      [cancelled.promoted === 1, t('j2Promote')],
      ...steps.map((step) => [step.sent === step.confirmed, t('j2Step', { kind: t(`kind_${step.action === 'end' ? 'thanks' : step.action}`), sent: step.sent, confirmed: step.confirmed })]),
      [again.sent === 0, t('j2Once')],
      [kinds.length >= 5, t('j2Inbox', { list: kinds.map((kind) => t(`kind_${kind}`)).join(' → ') })],
    ])}
    <div class="row-act tight"><a class="btn link sm" href="/s/${esc(slug)}" target="_blank" rel="noopener">${esc(t('j2OpenForm'))}</a><a class="btn link sm" href="#e/${esc(sandbox.id)}/signup" data-close>${esc(t('j2OpenSandbox'))}</a></div>`;
}

async function runPoster(out) {
  const result = await api(`/api/events/${state.info.sampleId}/poster-check`);
  out.innerHTML = `${kpi(result.passed === result.total, t('j3Result', { passed: result.passed, total: result.total }))}
    ${rows(result.checks.map((item) => [item.isOk, `${pick(item.label)}：${pick(item.detail)}`]))}
    <div class="row-act tight"><a class="btn link sm" href="/api/events/${esc(state.info.sampleId)}/poster.pdf" target="_blank" rel="noopener">${esc(t('j3Pdf'))}</a><a class="btn link sm" href="#e/${esc(state.info.sampleId)}/poster" data-close>${esc(t('j3Open'))}</a></div>`;
}

async function runWriteUp(out) {
  const readme = await fetch('/README.md').then((response) => (response.ok ? response.text() : ''));
  const headings = readme.split('\n').filter((line) => /^##\s/.test(line));
  const have = REQUIRED_README_SECTIONS.filter((section) => headings.some((heading) => heading.includes(section))).length;
  const files = await Promise.all(SAMPLE_FILES.map(async (name) => ({ name, isOk: (await fetch(`/samples/${name}`, { method: 'HEAD' })).ok })));
  const present = files.filter((file) => file.isOk).length;
  out.innerHTML = `${kpi(have === REQUIRED_README_SECTIONS.length && present === SAMPLE_FILES.length, t('j4Result', { have, need: REQUIRED_README_SECTIONS.length, files: present, total: SAMPLE_FILES.length }))}
    <ul class="jlist">${files.map((file) => `<li>${file.isOk ? '✓' : '✗'} <a href="/samples/${esc(file.name)}" target="_blank" rel="noopener">${esc(file.name)}</a></li>`).join('')}</ul>
    <div class="row-act tight"><a class="btn link sm" href="/README.md" target="_blank" rel="noopener">README.md</a><a class="btn link sm" href="#guide" data-close>${esc(t('j4Guide'))}</a></div>`;
}

async function statusWithoutPin(path, method = 'GET') {
  return (await fetch(path, { method, credentials: 'omit', headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' })).status;
}

async function runRedLine(out) {
  const form = await api('/api/s/lhp-walk');
  const noConsent = await expectError(api('/api/s/lhp-walk/register', json({ name: '测试', phone: '13700000009', partySize: 1 })));
  const locked = await Promise.all(LOCKED_PROBES.map(async ([method, path]) => ({ path: `${method} ${path}`, status: await statusWithoutPin(path, method) })));
  const exports = await Promise.all(EXPORT_PROBES.map(async (path) => ({ path, status: (await fetch(path)).status })));
  const wrongCode = (await fetch('/api/s/lhp-walk/me?code=AAAAAA', { credentials: 'omit' })).status;
  const sample = await api(`/api/events/${state.info.sampleId}`);
  const masked = sample.registrations.filter((item) => /^\d{3}\*{4}\d{4}$/.test(item.phone)).length;
  const sandbox = await api('/api/demo/sandbox', { method: 'POST' });
  const before = sandbox.personalRecords;
  const purged = await api(`/api/events/${sandbox.id}/clock`, json({ action: 'purge' }));
  const after = purged.event.personalRecords;
  const isLocked = locked.every((probe) => probe.status === 401);
  const isPass = Boolean(form.redLine?.zh) && form.registrations === undefined && Boolean(noConsent) && isLocked && exports.every((probe) => probe.status === 404) && wrongCode === 404 && masked === sample.registrations.length && after === 0;
  out.innerHTML = `${kpi(isPass, t('j5Result'))}
    ${rows([
      [isLocked, t('j5Locked', { list: locked.map((probe) => `${probe.path} → ${probe.status}`).join('；') })],
      [Boolean(form.redLine?.zh) && form.registrations === undefined, t('j5Form', { text: pick(form.redLine) })],
      [wrongCode === 404, t('j5OwnOnly', { status: wrongCode })],
      [Boolean(noConsent), t('j5Consent', { msg: noConsent ?? '-' })],
      [exports.every((probe) => probe.status === 404), t('j5Export', { list: exports.map((probe) => `${probe.path} → ${probe.status}`).join('；') })],
      [masked === sample.registrations.length, t('j5Masked', { masked, total: sample.registrations.length })],
      [after === 0, t('j5Purge', { before, after })],
    ])}`;
}

const STEPS = [
  { id: 1, title: 'j1Title', pts: 'j1Pts', what: 'j1What', run: runPlan },
  { id: 2, title: 'j2Title', pts: 'j2Pts', what: 'j2What', run: runSignup },
  { id: 3, title: 'j3Title', pts: 'j3Pts', what: 'j3What', run: runPoster },
  { id: 4, title: 'j4Title', pts: 'j4Pts', what: 'j4What', run: runWriteUp },
  { id: 5, title: 'j5Title', pts: 'j5Pts', what: 'j5What', run: runRedLine, isRedLine: true },
];

async function runStep(step, body) {
  const button = $(`[data-run="${step.id}"]`, body);
  const out = $(`#jout-${step.id}`, body);
  button.disabled = true;
  button.textContent = t('running');
  out.innerHTML = `<div class="spinner">${esc(t('running'))}</div>`;
  try {
    await step.run(out);
    out.querySelectorAll('[data-close]').forEach((link) => link.addEventListener('click', () => $('#sheet-close').click()));
  } catch (error) {
    out.innerHTML = `<span class="chip bad">${esc(error.message)}</span>`;
  } finally {
    button.disabled = false;
    button.textContent = t('demoRun');
  }
}

export function openJudge() {
  const body = openSheet({
    title: t('judgeTitle'),
    html: `<div class="row-act tight"><button class="btn primary sm" id="run-all">${esc(t('runAll'))}</button><span class="muted">${esc(t('runAllHint'))}</span></div>
      ${STEPS.map((step) => `<div class="jstep ${step.isRedLine ? 'red' : ''}" id="jstep-${step.id}">
        <div class="jstep-h"><h3>${step.isRedLine ? '' : `${step.id}. `}${esc(t(step.title))}</h3><span class="pts">${esc(t(step.pts))}</span></div>
        <p>${esc(t(step.what))}</p>
        <div><button class="btn ghost sm" data-run="${step.id}">${esc(t('demoRun'))}</button></div>
        <div class="jout" id="jout-${step.id}"><span class="muted">${esc(t('notRun'))}</span></div>
      </div>`).join('')}`,
  });
  for (const step of STEPS) $(`[data-run="${step.id}"]`, body).addEventListener('click', () => runStep(step, body));
  const runAll = $('#run-all', body);
  runAll.addEventListener('click', async () => {
    runAll.disabled = true;
    for (const step of STEPS) {
      $(`#jstep-${step.id}`, body).scrollIntoView({ block: 'start', behavior: 'smooth' });
      await runStep(step, body);
    }
    runAll.disabled = false;
  });
}
