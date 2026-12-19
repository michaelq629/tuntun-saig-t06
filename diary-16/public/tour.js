import { $, L, writePref } from '/ui.js';

const STEPS = [
  { tab: 'chat', el: '#chat', zh: '① 这是你和豚豚的聊天。它用你选的性格说话，每句下面的小 ✓ 表示口吻和事实都检查过了。', en: '① This is your chat with your Tuntun. It talks in the personality you picked; the small ✓ under a line means its voice and facts were checked.' },
  { tab: 'chat', el: '#quick', zh: '② 点一个任务，或者直接打字“帮我带饭”。它会去找同学的豚豚谈价格、时间、地点，谈的过程收在一张可以展开的卡片里。', en: '② Tap an errand, or just type "get me food". It bargains with a classmate\'s Tuntun; the back-and-forth sits in a card you can expand.' },
  { tab: 'chat', el: '.composer', zh: '③ 花积分、见面、确认收货，它都会停下来问你，弹出大大的“同意 / 不同意”。办完它会把日记直接发到聊天里。', en: '③ Before spending, meeting or paying, it stops and asks you with big Yes / No buttons. When it\'s done, the diary arrives right in the chat.' },
  { tab: 'diary', el: '#diaryCard', zh: '④ 这是豚豚日记。这里先放了 3 篇样例，都是不同性格的豚豚写的。', en: '④ This is the Tuntun diary. Three samples are here already, each by a different personality.' },
  { tab: 'diary', el: '#truthLine', zh: '⑤ 日记里每个数字、时间、地点都对回原始对话。点“查看核对”看逐条结果，还能自己改错一个字试试。', en: '⑤ Every number, time and place is checked against the original conversation. Tap "See check" for the details, or plant an error yourself.' },
  { tab: 'diary', el: '#btnShare', zh: '⑥ 一键分享成图片，在你的设备上直接画出来，不上传。评委请点页面底部或右上角菜单里的“验收清单”。', en: '⑥ One tap turns it into an image, drawn on your device and never uploaded. Judges: open "Acceptance checklist" at the bottom of the page or in the top-right menu.' },
];
let i = -1, box, ring, app;
const visible = (el) => el && !el.hidden && el.getClientRects().length && el.getBoundingClientRect().width > 0;
function show() {
  const s = STEPS[i]; if (!s || !box) return;
  if (app.S.tab !== s.tab) app.go(s.tab);
  const ready = () => s.tab !== 'diary' || $('#diaryCard .dc-title');
  const t0 = Date.now();
  const wait = () => (ready() || Date.now() - t0 > 3000 ? place() : setTimeout(wait, 100));
  const place = () => {
    if (!box) return;
    let el = $(s.el); if (!visible(el)) el = $('main');
    box.innerHTML = `<div class="n">${i + 1} / ${STEPS.length}</div><div>${L(s.zh, s.en)}</div><div class="b"><button class="btn" id="tSkip">${L('跳过', 'Skip')}</button><button class="btn pri" id="tNext">${i === STEPS.length - 1 ? L('开始用', 'Done') : L('下一步', 'Next')}</button></div>`;
    const bh = box.offsetHeight, gap = 16;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    let r = el.getBoundingClientRect(); let top, h = r.height;
    if (r.bottom + gap + bh + 12 <= innerHeight) top = r.bottom + gap;
    else if (r.top - gap - bh - 12 >= 0) top = r.top - gap - bh;
    else { scrollBy(0, r.top - 72); r = el.getBoundingClientRect(); h = Math.max(40, Math.min(r.height, innerHeight - r.top - bh - gap - 24)); top = r.top + h + gap; }
    Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${h + 12}px` });
    Object.assign(box.style, { left: `${Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, r.left))}px`, top: `${Math.max(12, top)}px` });
    $('#tSkip').onclick = end; $('#tNext').onclick = next; $('#tNext').focus();
    const before = el.getBoundingClientRect().top;
    setTimeout(() => { if (box && STEPS[i] === s && Math.abs($(s.el)?.getBoundingClientRect().top - before) > 2) place(); }, 500);
  };
  setTimeout(wait, 120);
}
function next() { i++; if (i >= STEPS.length) return end(); show(); }
function end() { box?.remove(); ring?.remove(); box = ring = null; writePref('tour16', '1'); }
export function start() { end(); i = -1; box = document.createElement('div'); box.className = 'tour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', L('演示教程', 'Tour')); ring = document.createElement('div'); ring.className = 'tour-ring'; document.body.append(ring, box); next(); }
export function initTour(a) {
  app = a;
  $('#btnTour').onclick = start; $('#btnTourPhone').onclick = start;
  addEventListener('keydown', (e) => { if (box && e.key === 'Escape') end(); });
  addEventListener('resize', () => { if (box) show(); });
}
