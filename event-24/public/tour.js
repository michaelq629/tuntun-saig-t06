import { t } from '/i18n.js';
import { $ } from '/ui.js';
import { state, route } from '/app.js';

const TOUR_KEY = 'event24-tour-seen';
const STEPS = [
  { hash: '#home', selector: '#f-theme', key: 'tour1' },
  { hash: '#home', selector: '#btn-generate', key: 'tour2' },
  { sampleTab: 'plan', selector: '#plan-checks', key: 'tour3' },
  { sampleTab: 'plan', selector: '#seg', key: 'tour4' },
  { sampleTab: 'signup', selector: '#clock-card', key: 'tour5' },
  { sampleTab: 'signup', selector: '#btn-judge', key: 'tour6' },
];

let index = 0;
let current = null;

function remember() {
  try {
    localStorage.setItem(TOUR_KEY, '1');
  } catch {
    return;
  }
}

function hasSeen() {
  try {
    return localStorage.getItem(TOUR_KEY) === '1';
  } catch {
    return false;
  }
}

function place() {
  if (!current) return;
  const rect = current.getBoundingClientRect();
  const pad = 8;
  const hole = $('#tour-hole');
  const height = Math.min(rect.height, innerHeight * 0.45);
  hole.style.left = `${rect.left - pad}px`;
  hole.style.top = `${rect.top - pad}px`;
  hole.style.width = `${rect.width + pad * 2}px`;
  hole.style.height = `${height + pad * 2}px`;
  const pop = $('#tour-pop');
  const below = rect.top + height + pad + 12;
  const top = below + pop.offsetHeight < innerHeight - 8 ? below : Math.max(8, rect.top - pad - 12 - pop.offsetHeight);
  pop.style.top = `${top}px`;
  pop.style.left = `${Math.min(Math.max(16, rect.left), innerWidth - pop.offsetWidth - 16)}px`;
}

async function navigateFor(step) {
  const target = step.sampleTab ? `#e/${state.info.sampleId}/${step.sampleTab}` : step.hash;
  if (location.hash !== target && !(target === '#home' && location.hash === '')) {
    history.replaceState(null, '', target);
    await route();
  }
}

async function show() {
  const step = STEPS[index];
  $('#tour-text').textContent = t('loading');
  await navigateFor(step);
  current = $(step.selector);
  if (!current) return next();
  current.scrollIntoView({ block: 'center', behavior: 'instant' });
  $('#tour-text').textContent = t(step.key);
  $('#tour-n').textContent = `${index + 1} / ${STEPS.length}`;
  $('#tour-next').textContent = index === STEPS.length - 1 ? t('tourDone') : t('tourNext');
  $('#tour-skip').textContent = t('tourSkip');
  requestAnimationFrame(place);
}

function end() {
  $('#tour').hidden = true;
  current = null;
  remember();
}

function next() {
  index += 1;
  if (index >= STEPS.length) return end();
  return show();
}

export function startTour() {
  index = 0;
  $('#tour').hidden = false;
  show();
}

export function maybeAutoTour() {
  const params = new URLSearchParams(location.search);
  if (!hasSeen() && !params.has('notour') && (location.hash === '' || location.hash === '#home')) setTimeout(startTour, 600);
}

$('#tour-next').addEventListener('click', next);
$('#tour-skip').addEventListener('click', end);
addEventListener('resize', place);
addEventListener('scroll', place, { passive: true, capture: true });
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('#tour').hidden) end();
});
