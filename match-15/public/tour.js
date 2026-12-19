import { $, L, storeGet, storeSet } from '/ui.js';

const TOUR_KEY = 'tour15';
const STEPS = [
  { el: '#reqText', zh: '① 在这里写任何一条求助，中文英文都行；或者点下面的示例。AI 只负责把这句话拆成字段，派给谁由代码算。', en: '① Type any help request here, Chinese or English, or tap a sample below. AI only splits the sentence into fields; code decides who is asked.' },
  { el: '#presetSeg', zh: '② 两个最重要的选择：谁在求助、排序偏好（均衡 / 顺路优先 / 靠谱优先）。其他选项在“更多选项”里。', en: '② The two choices that matter: who is asking, and the ranking priority (balanced / nearby / reliable). Everything else is under "More options".' },
  { el: '#btnGo', zh: '③ 点这里派单。豚豚按匹配分排序，每轮最多问 3 人，没人接才扩大范围。', en: '③ Tap here to dispatch. Tuntun ranks by match score, asks at most 3 per round, and only widens if nobody says yes.', demo: true },
  { el: '#roundsCard', zh: '④ 一轮一轮问了谁、每人一句排序理由（距离 · 空闲 · 意愿 · 信用）。点分数看它是怎么算出来的。', en: '④ Who was asked each round, with a one-line reason (distance · free time · willingness · credit). Tap a score to see the maths.' },
  { el: '#outcomeCard', zh: '⑤ 打扰了多少人：和“群发给所有人”“随便问 3 个”对比。评委请点右上角“评审演示”，按验收标准逐条现场证明。', en: '⑤ How many people were bothered, compared with broadcasting and asking 3 at random. Judges: open "Judge demo" at the top right to prove each rubric line live.' },
];

let index = -1;
let box = null;
let ring = null;
let app = null;

const isVisible = (el) => el && !el.closest('[hidden]') && el.getClientRects().length > 0;

async function ensureDemoResult() {
  if (app?.lastResult()) return;
  const sample = $('#sampleChips [data-sample]');
  if (sample) { $('#reqText').value = sample.dataset.sample; await app.runText(sample.dataset.sample, { scroll: false }).catch(() => null); }
}

function place() {
  const step = STEPS[index];
  if (!step || !box) return;
  const target = isVisible($(step.el)) ? $(step.el) : $('main');
  box.innerHTML = `<div class="n">${index + 1} / ${STEPS.length}</div><div>${L(step.zh, step.en)}</div><div class="b"><button class="btn" id="tSkip">${L('跳过', 'Skip')}</button><button class="btn pri" id="tNext">${index === STEPS.length - 1 ? L('开始用', 'Done') : L('下一步', 'Next')}</button></div>`;
  target.scrollIntoView({ block: 'center', behavior: 'instant' });
  const gap = 12;
  const boxHeight = box.offsetHeight;
  let rect = target.getBoundingClientRect();
  let height = rect.height;
  let top;
  if (rect.bottom + gap + boxHeight + 12 <= innerHeight) top = rect.bottom + gap;
  else if (rect.top - gap - boxHeight - 12 >= 0) top = rect.top - gap - boxHeight;
  else {
    scrollBy(0, rect.top - 72);
    rect = target.getBoundingClientRect();
    height = Math.max(40, Math.min(rect.height, innerHeight - rect.top - boxHeight - gap - 24));
    top = rect.top + height + gap;
  }
  const left = Math.max(rect.left, 4);
  Object.assign(ring.style, { left: `${left - 4}px`, top: `${rect.top - 4}px`, width: `${Math.min(rect.width, innerWidth - left - 4) + 8}px`, height: `${height + 8}px` });
  Object.assign(box.style, { left: `${Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, rect.left))}px`, top: `${Math.max(12, top)}px` });
  $('#tSkip').onclick = end;
  $('#tNext').onclick = next;
}

async function next() {
  if (STEPS[index]?.demo) {
    $('#tNext').disabled = true;
    await ensureDemoResult();
  }
  index++;
  if (index >= STEPS.length) return end();
  place();
}

function remove() { box?.remove(); ring?.remove(); box = null; ring = null; }
function end() { remove(); storeSet(TOUR_KEY, '1'); }

export function startTour() {
  remove();
  index = -1;
  box = Object.assign(document.createElement('div'), { className: 'tour' });
  box.setAttribute('role', 'dialog');
  ring = Object.assign(document.createElement('div'), { className: 'tour-ring' });
  document.body.append(ring, box);
  next();
}

export function initTour(appApi) {
  app = appApi;
  $('#btnTour').onclick = startTour;
  $('#btnTour2').onclick = startTour;
  addEventListener('keydown', (e) => { if (box && e.key === 'Escape') end(); });
  addEventListener('resize', () => box && place());
  document.addEventListener('langchange', () => box && place());
  const seen = storeGet(TOUR_KEY) === '1' || /[?&]notour/.test(location.search);
  if (!seen) setTimeout(startTour, 600);
}
