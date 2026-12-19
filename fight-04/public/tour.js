import { $, toast } from '/ui.js';
import { L } from '/i18n.js';

const STEPS = [
  { el: '#picker', zh: '① 选一段示例。每段是同一摄像头的 16 张连续抓拍（AI 生成，不是真实监控）。上面的分组切换到打闹、拥抱、跳舞、表演，看系统怎样“不提示”。', en: '① Pick a sample. Each is 16 consecutive snapshots from one camera (AI-generated, not real surveillance). The tabs switch to horseplay, hugs, dancing and performances, to see the system stay quiet.', go: (app) => app.openSeq('a_f04') },
  { el: '#viewer', zh: '② 系统逐张识别：细框是挨在一起的人群，标签是冲突分。下面的小图条和折线是每一张的分数，橙色＝像冲突。', en: '② Each picture is scored: the thin box is a group of people close together, the label its conflict score. The strip and the line below show every picture\'s score; orange = looks like conflict.' },
  { el: '#promptCard', fallback: '#statusCard', zh: '③ 连续几张都像冲突才提示：提示卡带触发帧和前后各 5 张抓拍，点任意一张可放大。它只是“提示”，交值班民警复核。', en: '③ A prompt only fires when several pictures in a row look like conflict. The card shows the trigger picture with 5 snapshots before and after; click any to enlarge. It is only a prompt for the duty officer.' },
  { el: '#ctlCard', zh: '④ 拖动阈值、换确认方式，结果立即更新，不用重新识别。也可以点“上传图片”换自己的图测。', en: '④ Drag the threshold or change how many pictures confirm; results update at once without re-running. Or use “Upload pictures” to test your own.' },
];
let i = -1, box, ring, app;
function show() {
  const s = STEPS[i]; if (!s || !box) return;
  let el = $(s.el); if (!el || el.hidden) el = $(s.fallback || 'main');
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  setTimeout(() => {
    if (!box) return;
    const r = el.getBoundingClientRect();
    Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${Math.min(r.height, innerHeight - 40) + 12}px` });
    box.innerHTML = `<div class="n">${i + 1} / ${STEPS.length}</div><div>${L(s.zh, s.en)}</div><div class="b"><button class="pill" id="tSkip">${L('跳过', 'Skip')}</button><button class="primary" id="tNext">${i === STEPS.length - 1 ? L('完成', 'Done') : L('下一步', 'Next')}</button></div>`;
    const below = r.bottom + 190 < innerHeight;
    Object.assign(box.style, { left: `${Math.max(12, Math.min(innerWidth - 332, r.left))}px`, top: `${below ? r.bottom + 14 : Math.max(12, Math.min(innerHeight - box.offsetHeight - 12, r.top - box.offsetHeight - 14))}px` });
    $('#tSkip').onclick = end; $('#tNext').onclick = next;
  }, 320);
  s.go?.(app)?.catch?.((error) => toast(error.message));
}
let moving = false;
async function next() {
  if (moving || !box) return;
  moving = true;
  try {
    i++; if (i >= STEPS.length) return end();
    if (STEPS[i].el === '#promptCard') { $('#tNext')?.setAttribute('disabled', ''); await app.waitIdle(); }
    if (box) show();
  } finally { moving = false; }
}
const SEEN_KEY = 'tour04';
const FIRST_VISIT_DELAY_MS = 600;
let seenThisSession = false;
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { seenThisSession = true; } };
const wasSeen = () => { try { return seenThisSession || localStorage.getItem(SEEN_KEY) === '1'; } catch { return seenThisSession; } };
function end() { box?.remove(); ring?.remove(); box = ring = null; markSeen(); }
export function start() { end(); i = -1; box = document.createElement('div'); box.className = 'tour'; ring = document.createElement('div'); ring.className = 'tour-ring'; document.body.append(ring, box); next(); }
export function initTour(a) {
  app = a;
  $('#btnTour').onclick = start;
  if (!wasSeen() && !/[?&]notour/.test(location.search)) setTimeout(start, FIRST_VISIT_DELAY_MS);
}
