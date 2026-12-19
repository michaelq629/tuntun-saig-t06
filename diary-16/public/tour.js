import { $, L, writePref } from '/ui.js';

const STEPS = [
  { tab: 'chat', el: '#chat', zh: '① 这是你和豚豚的聊天。它用你选的性格和说话习惯跟你说话。', en: '① This is your chat with your Tuntun. It talks in the personality and habits you chose.' },
  { tab: 'chat', el: '#quick', zh: '② 点一个任务，或者直接打字“帮我带饭”。它会去找同学的豚豚谈价格、时间、地点，谈的过程收在一张可以展开的卡片里。', en: '② Tap an errand, or just type "get me food". It sorts out price, time and place with a classmate\'s Tuntun; the back-and-forth sits in a card you can expand.' },
  { tab: 'chat', el: '.composer', zh: '③ 付钱、见面、确认收货，它都会停下来问你。钱从豚豚钱包付，是演示余额，不扣真钱。办完它把日记发到聊天里。', en: '③ Before paying, meeting or releasing money it stops and asks you. Money comes from the Tuntun wallet, a demo balance with no real money. When it\'s done, the diary arrives in the chat.' },
  { tab: 'diary', el: '#journal', zh: '④ 日记：它帮你办的每件事都记在这里，最新的在最上面。点“看经过”看它是怎么谈的，点“分享成图片”发给朋友。', en: '④ Diary: everything it does for you is kept here, newest first. Tap "See how it went" for the details, or "Share as image" to send it to a friend.' },
  { tab: 'me', el: '#specCard', zh: '⑤ 在“我的豚豚”里可以改它的说话习惯：口头禅、句子长短、表情、结尾和从不说的话。改完它聊天、谈价、写日记都照这个来。', en: '⑤ In My Tuntun you can change how it talks: catchphrases, length, emoji, endings and words it never says. Chats, bargaining and diaries all follow your edits.' },
];
let i = -1, box, ring, app;
const visible = (el) => el && !el.hidden && el.getClientRects().length && el.getBoundingClientRect().width > 0;
function show() {
  const s = STEPS[i]; if (!s || !box) return;
  if (app.S.tab !== s.tab) app.go(s.tab);
  const ready = () => s.tab !== 'diary' || $('#journal .jr, #journal .jr-empty');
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
