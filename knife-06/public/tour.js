// 首次打开的引导（4 步，可跳过；“演示教程”随时重放）。每一步高亮一个要点的位置，并在内置样例上实际运行。
import { $ } from '/ui.js';
import { L } from '/i18n.js';
import { app } from '/app.js';

const STEPS = [
  { el: '#samples', zh: '① 点一张示例图（AI 生成的演员持道具刀街景）。上面的分组可切换到雨伞、自拍杆等“长条物”。', en: '① Tap a sample (AI-generated street scenes with an actor holding a prop blade). The tabs switch to umbrellas, selfie sticks and other look-alikes.', go: () => app.open('blade/b06.jpg') },
  { el: '#viewer', zh: '② 画面上细紫框＝疑似刀具的位置，数字是置信度。点画面可放大看。', en: '② The thin violet box marks the suspected blade; the number is its confidence. Tap the picture to enlarge.' },
  { el: '#zoomCard', zh: '③ 局部放大图和置信度给值班员复核；“更像…”说明它和雨伞、自拍杆等的区别。', en: '③ The zoomed crop and confidence are for the duty officer to review; “more like…” shows how it differs from umbrellas, selfie sticks, etc.' },
  { el: '#ctlCard', zh: '④ 拖动阈值调灵敏度，结果立即更新；超过阈值的提示进入右下“提示”和统一预警看板，系统不自动处置。', en: '④ Drag the threshold to change sensitivity; results update at once. Prompts above it go to the list below and the alert board; the system never acts on its own.' },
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
  }, 280);
  s.go?.().catch?.(() => {});
}
function next() { i++; if (i >= STEPS.length) return end(); show(); }
function end() { box?.remove(); ring?.remove(); box = ring = null; try { localStorage.setItem('tour06', '1'); } catch { /* */ } }
export function start() { end(); i = -1; box = document.createElement('div'); box.className = 'tour'; ring = document.createElement('div'); ring.className = 'tour-ring'; document.body.append(ring, box); next(); }
export function initTour() {
  $('#btnTour').onclick = start;
  let seen = false; try { seen = localStorage.getItem('tour06') === '1' || /[?&]notour/.test(location.search); } catch { /* */ }
  if (!seen) setTimeout(start, 600);
}
