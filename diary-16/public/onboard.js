import { $, $$, esc, L, T, readPref, writePref } from '/ui.js';
import { mascotSvg } from '/mascot.js';

const NAME_KEY = 'buddyName16';
const SEEN_KEY = 'onboard16';
const NAME_MAX = 6;
const SWIPE_PX = 50;
const NAME_PATTERN = /^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z ·]{0,5}$/u;

const ICONS = {
  talk: '<svg viewBox="0 0 24 24"><path d="M4 5h12v8H9l-4 3v-3H4zM18 9h2v8h-1v3l-4-3h-4"/></svg>',
  ask: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17h.01"/></svg>',
  diary: '<svg viewBox="0 0 24 24"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3v18M9 8h6M9 12h6"/></svg>',
};

const GREETINGS = {
  yuanqi: [
    { zh: '耶！我是{n}，你的专属豚豚！带饭跑腿包在我身上，想吃啥尽管说！🎉✨', en: 'Yay! I\'m {n}, your very own Tuntun! Food runs? Leave it to me, just say what you want! 🎉✨' },
    { zh: '嘿嘿，饿了吗？说一声我就冲鸭帮你找人带饭！🏃', en: 'Hehe, hungry? Say the word and let\'s go find someone to bring you food! 🏃' },
  ],
  gaoleng: [
    { zh: '{n}。你的豚豚。要带饭就说，别磨叽。', en: '{n}. Your Tuntun. Want food? Say so. Don\'t dawdle.' },
    { zh: '呵，又饿了？说吃什么。', en: 'Heh. Hungry again? Say what.' },
  ],
  wenrou: [
    { zh: '嗯…你好呀，我是{n}，以后慢慢帮你跑腿呢 🌱', en: 'Mm… hello, I\'m {n}. I\'ll help with your errands, one step at a time 🌱' },
    { zh: '好呀…饿了就跟我说，我去问问同学，没关系的', en: 'Sure… tell me when you\'re hungry and I\'ll ask around. It\'s okay' },
  ],
};

export const DEFAULT_NAME = { zh: '团团', en: 'Tuantuan' };
export const buddyName = () => readPref(NAME_KEY) || '';
export const displayName = () => buddyName() || T(DEFAULT_NAME);
export function greetingFor(persona, index = 0) {
  const list = GREETINGS[persona] || GREETINGS.yuanqi;
  const g = list[index % list.length];
  const n = buddyName();
  return { zh: g.zh.replace('{n}', n || DEFAULT_NAME.zh), en: g.en.replace('{n}', n || DEFAULT_NAME.en) };
}
export function nameProblem(name, takenNames) {
  const v = name.trim();
  if (!v) return '';
  if (!NAME_PATTERN.test(v) || [...v].length > NAME_MAX) return L(`名字用 1–${NAME_MAX} 个汉字或字母`, `Use 1–${NAME_MAX} letters or Chinese characters`);
  if (takenNames.some((t) => t && (t.includes(v) || v.includes(t)))) return L('这个名字和故事里别的同学或豚豚重名了，换一个吧', 'That name clashes with someone in the story, try another');
  return '';
}
export const saveName = (name) => writePref(NAME_KEY, name.trim());
export const hasSeenIntro = () => readPref(SEEN_KEY) === '1';

export function openOnboarding({ personas, persona, takenNames, onDone }) {
  document.querySelector('.onboard')?.remove();
  let step = 0; let chosen = persona; let name = buddyName();
  const pig = (id, size) => mascotSvg(id, { size, label: T(personas[id]) });
  const root = document.createElement('div');
  root.className = 'onboard'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
  document.body.append(root); document.body.classList.add('noscroll');

  const screens = [
    () => `<div class="ob-art" style="background:${personas[chosen].tint}">${pig(chosen, 160)}</div>
      <h2>${L('这是你的豚豚', 'Meet your Tuntun')}</h2>
      <p>${L('一只住在手机里的小猪 AI。它替你去找同学的豚豚商量事情，办完再把经过讲给你听。', 'A little pig AI that lives in your phone. It sorts things out with your classmates\' Tuntuns, then tells you the story.')}</p>`,
    () => `<h2>${L('给它选个性格', 'Pick its personality')}</h2>
      <div class="ob-picks" role="radiogroup" aria-label="${esc(L('性格', 'Personality'))}">${Object.values(personas).map((p) => `<button class="ob-pick" role="radio" aria-checked="${p.id === chosen}" data-p="${p.id}"><span class="pig" style="background:${p.tint}">${pig(p.id, 64)}</span><span class="ob-pt"><b>${esc(T(p))}</b><span>${esc(T(p.tagline))}</span></span></button>`).join('')}</div>
      <label class="lbl" for="obName">${L('给它起个名字', 'Give it a name')}</label>
      <input id="obName" type="text" maxlength="${NAME_MAX}" autocomplete="off" value="${esc(name)}" placeholder="${esc(L(`比如：小糯（不填就叫${DEFAULT_NAME.zh}）`, `e.g. Mochi (blank keeps ${DEFAULT_NAME.en})`))}">
      <p class="help" id="obNameErr" aria-live="polite"></p>`,
    () => `<h2>${L('它会帮你做这些', 'What it does for you')}</h2>
      <ul class="ob-list">
        <li><span class="ob-ico" aria-hidden="true">${ICONS.talk}</span><span><b>${L('替你去谈', 'Talks for you')}</b>${L('找同学的豚豚商量价格、时间和地点。', 'Bargains price, time and place with classmates\' Tuntuns.')}</span></li>
        <li><span class="ob-ico" aria-hidden="true">${ICONS.ask}</span><span><b>${L('大事先问你', 'Asks before it acts')}</b>${L('花积分、跟人见面之前，一定先问你同不同意。', 'It always asks you before spending points or meeting anyone.')}</span></li>
        <li><span class="ob-ico" aria-hidden="true">${ICONS.diary}</span><span><b>${L('给你写日记', 'Writes you a diary')}</b>${L('办完用自己的口吻写成日记，每个数字都对得上。', 'Afterwards it writes it up in its own voice, with every number right.')}</span></li>
      </ul>`,
    () => `<div class="ob-art" style="background:${personas[chosen].tint}">${pig(chosen, 160)}</div>
      <h2>${esc(L(`${name || DEFAULT_NAME.zh}准备好了`, `${name || DEFAULT_NAME.en} is ready`))}</h2>
      <p>${esc(L(`${T(personas[chosen])}的${name || DEFAULT_NAME.zh}已经在聊天里等你，跟它打个招呼吧。`, `${name || DEFAULT_NAME.en}, your ${T(personas[chosen])} Tuntun, is waiting in the chat. Say hi.`))}</p>`,
  ];

  const readName = () => { const el = $('#obName', root); if (!el) return true; const problem = nameProblem(el.value, takenNames); $('#obNameErr', root).textContent = problem; if (problem) { el.focus(); return false; } name = el.value.trim(); return true; };
  const finish = (skipped) => {
    writePref(SEEN_KEY, '1');
    root.remove(); document.body.classList.remove('noscroll');
    if (!skipped) saveName(name);
    onDone({ persona: chosen, name: skipped ? buddyName() : name, skipped });
  };
  const go = (to) => { if (to > step && !readName()) return; step = Math.max(0, Math.min(screens.length - 1, to)); paint(); };
  function paint() {
    const last = step === screens.length - 1;
    root.innerHTML = `<div class="ob-card">
      <div class="ob-top"><div class="ob-dots" aria-label="${esc(L(`第 ${step + 1} 步，共 ${screens.length} 步`, `Step ${step + 1} of ${screens.length}`))}">${screens.map((_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div><button class="btn ghost small" id="obSkip">${L('跳过', 'Skip')}</button></div>
      <div class="ob-body">${screens[step]()}</div>
      <div class="ob-foot">${step ? `<button class="btn" id="obBack">${L('上一步', 'Back')}</button>` : '<span></span>'}<button class="btn pri" id="obNext">${last ? L('开始聊天', 'Start chatting') : L('下一步', 'Next')}</button></div>
    </div>`;
    $('#obSkip', root).onclick = () => finish(true);
    $('#obBack', root)?.addEventListener('click', () => go(step - 1));
    $('#obNext', root).onclick = () => (last ? finish(false) : go(step + 1));
    $$('.ob-pick', root).forEach((b) => (b.onclick = () => { const typed = $('#obName', root)?.value ?? name; chosen = b.dataset.p; paint(); $('#obName', root).value = typed; $(`.ob-pick[data-p="${chosen}"]`, root).focus(); }));
    $('#obName', root)?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) go(step + 1); });
    $('#obName', root)?.addEventListener('input', (e) => { name = e.target.value.trim(); $('#obNameErr', root).textContent = ''; });
    setTimeout(() => $('#obNext', root)?.focus({ preventScroll: true }), 30);
  }
  let startX = null;
  root.addEventListener('pointerdown', (e) => { if (!e.target.closest('input,button')) startX = e.clientX; });
  root.addEventListener('pointerup', (e) => { if (startX == null) return; const dx = e.clientX - startX; startX = null; if (Math.abs(dx) > SWIPE_PX) go(step + (dx < 0 ? 1 : -1)); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(true); } });
  paint();
}
