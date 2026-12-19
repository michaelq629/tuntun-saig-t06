import { $, L, storeGet, storeSet } from '/ui.js';

const STEPS = [
  { el: '#ph-c01 .ph-bot', zh: '① 在你的手机里说一句话，或点输入框下面的示例。你的豚豚会把它拆成任务卡：要什么、送到哪、几点前、多少跑腿费。', en: '① Say one sentence on your phone, or tap a sample under the box. Your Tuntun turns it into a task card: what, where, by when, and the fee.' },
  { el: '.phone:nth-child(2)', zh: '② 附近同学的豚豚收到任务卡，先按各自主人的规则筛（价格、路程、有没有空…），合适的才在主人手机上问“接不接”。标着“你来点”的手机等你替那位同学点。', en: '② Nearby Tuntuns get the card, screen it by their owners\' rules (fee, walk, free time…) and only then ask their owner. Phones marked "You tap" wait for you to answer as that classmate.' },
  { el: '#orderCard', zh: '③ 这一单：每个字段都标了来源（你说的 / 默认 / 豚豚建议），数字悬停（手机上点一下）能看到怎么算的。下面是发给了谁、谁被规则婉拒、为什么。', en: '③ This errand: every field shows where it came from (you said / default / suggested). Hover (or tap) a number to see how it was worked out. Below: who got it, who declined by rule, and why.' },
  { el: '#busCard', zh: '④ A2A 总线：豚豚之间、豚豚和主人之间的每条 JSON 消息都实时出现在这里。点一行看原文、签名和主人授权。', en: '④ The A2A bus: every JSON message between Tuntuns and owners shows up here live. Tap a row to see the raw message, signature and owner consent.' },
  { el: '#btnJudge', zh: '⑤ 评委请点“评审演示”：按验收标准一条一条现场证明，每条都给实测数字。也可以在“更多选项”里让它自动跑完一整单。', en: '⑤ Judges: open "Judge demo" to prove each rubric line live with measured numbers. "More options" can also play a whole errand for you.' },
];
let i = -1, box, ring;
const visible = (el) => el && el.getClientRects().length && el.getBoundingClientRect().width > 0;
function show() {
  const s = STEPS[i]; if (!s || !box) return;
  let el = $(s.el); if (!visible(el)) el = $('main');
  box.innerHTML = `<div class="n">${i + 1} / ${STEPS.length}</div><div>${L(s.zh, s.en)}</div><div class="b"><button class="btn" id="tSkip">${L('跳过', 'Skip')}</button><button class="btn pri" id="tNext">${i === STEPS.length - 1 ? L('开始用', 'Done') : L('下一步', 'Next')}</button></div>`;
  const ph = el.closest('.phone'); if (ph && innerWidth <= 640) ph.scrollIntoView({ behavior: 'instant', inline: 'center', block: 'nearest' });
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  const bh = box.offsetHeight, gap = 12;
  let r = el.getBoundingClientRect(); let top, h = r.height;
  if (r.bottom + gap + bh + 12 <= innerHeight) top = r.bottom + gap;
  else if (r.top - gap - bh - 12 >= 0) top = r.top - gap - bh;
  else { scrollBy(0, r.top - 72); r = el.getBoundingClientRect(); h = Math.max(40, Math.min(r.height, innerHeight - r.top - bh - gap - 24)); top = r.top + h + gap; }
  const left = Math.max(r.left, 4), width = Math.min(r.width, innerWidth - left - 4);
  Object.assign(ring.style, { left: `${left - 4}px`, top: `${r.top - 4}px`, width: `${width + 8}px`, height: `${h + 8}px` });
  Object.assign(box.style, { left: `${Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, r.left))}px`, top: `${Math.max(12, top)}px` });
  $('#tSkip').onclick = end; $('#tNext').onclick = next;
}
function next() { i++; if (i >= STEPS.length) return end(); show(); }
function removeTour() { box?.remove(); ring?.remove(); box = ring = null; }
function end() { removeTour(); storeSet('tour11', '1'); }
export function startTour() { removeTour(); i = -1; box = document.createElement('div'); box.className = 'tour'; box.setAttribute('role', 'dialog'); ring = document.createElement('div'); ring.className = 'tour-ring'; document.body.append(ring, box); next(); }
export function initTour() {
  $('#btnTour').onclick = startTour;
  if ($('#btnTour2')) $('#btnTour2').onclick = startTour;
  addEventListener('keydown', (e) => { if (box && e.key === 'Escape') end(); });
  addEventListener('resize', () => box && show());
  document.addEventListener('langchange', () => box && show());
  const seen = storeGet('tour11') === '1' || /[?&]notour/.test(location.search);
  if (!seen) setTimeout(startTour, 700);
}
