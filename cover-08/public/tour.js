import { $, safeStorage } from '/ui.js';
import { L } from '/i18n.js';
import { app } from '/app.js';

const STEPS = [
  { el: '#switchBox', zh: '① 提示开关：默认关闭。值班人员在需要的时段手动打开，打开后会保存。', en: '① The prompt switch is OFF by default. The duty officer switches it on when needed; the choice is saved.' },
  { el: '#periodBox', zh: '② 当前时段：开关打开、并且北京时间在设定时段内（默认 22:00–06:00）才显示“开启”。点右边“设置”可改。', en: '② Current period: “Active” only when the switch is on AND the Beijing time is inside a set period (default 22:00–06:00). Change it in “Settings”.' },
  { el: '#sceneCard', zh: '③ 场景序列：同一摄像头每 15 秒一张画面。全脸遮挡要连续出现满 30 秒才提示；汉服、cosplay、口罩帽子不提示。', en: '③ Scenes: one camera, a frame every 15 s. A full-face covering must stay 30 s before a prompt; hanfu, cosplay, masks and hats never prompt.', go: () => app.open('cosplay/p01.jpg') },
  { el: '#resultCard', zh: '④ 右侧是决定：提示了什么，或者为什么没提示（如“未开启时段，不提示”）。两条概率条悬停可看说明。', en: '④ The decision: what was prompted, or why not (e.g. “outside the active period”). Hover the two bars for an explanation.' },
  { el: '#btnJudge', zh: '⑤ 评审演示：按验收标准逐条运行并给出实测数字。', en: '⑤ Judge demo: runs each acceptance line and shows the measured numbers.' },
];
let i = -1, box, ring;
function show() {
  const s = STEPS[i]; const el = $(s.el); el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  setTimeout(() => {
    const r = el.getBoundingClientRect();
    Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
    box.innerHTML = `<div class="n">${i + 1} / ${STEPS.length}</div><div>${L(s.zh, s.en)}</div><div class="b"><button class="pill" id="tSkip">${L('跳过', 'Skip')}</button><button class="primary" id="tNext">${i === STEPS.length - 1 ? L('完成', 'Done') : L('下一步', 'Next')}</button></div>`;
    const below = r.bottom + 180 < innerHeight;
    Object.assign(box.style, { left: `${Math.max(12, Math.min(innerWidth - 332, r.left))}px`, top: `${below ? r.bottom + 14 : Math.max(12, r.top - box.offsetHeight - 14)}px` });
    $('#tSkip').onclick = end; $('#tNext').onclick = next;
  }, 320);
  s.go?.()?.catch?.(() => {});
}
function next() { i++; if (i >= STEPS.length) return end(); show(); }
const cleanup = () => { box?.remove(); ring?.remove(); box = ring = null; };
function end() { cleanup(); safeStorage.set('tour08', '1'); }
export function start() { cleanup(); i = -1; box = document.createElement('div'); box.className = 'tour'; ring = document.createElement('div'); ring.className = 'tour-ring'; document.body.append(ring, box); next(); }
export function initTour() {
  $('#btnTour').onclick = start;
  const seen = safeStorage.get('tour08') === '1' || /[?&]notour/.test(location.search);
  if (!seen) setTimeout(start, 700);
}
