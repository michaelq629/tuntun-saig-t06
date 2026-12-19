import { $, toast } from '/ui.js';
import { L } from '/i18n.js';

const SEEN_KEY = 'tour03';
const BUBBLE_PLACE_DELAY_MS = 350;
let seenThisSession = false;
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { seenThisSession = true; } };
const wasSeen = () => { try { return seenThisSession || !!localStorage.getItem(SEEN_KEY); } catch { return seenThisSession; } };

const STEPS = [
  { el: '#samples', zh: '① 这里是示例画面：标“倒地”的是有人摔倒、晕倒；标“正常”的是坐、蹲、系鞋带、拍照等。点任意一个就开始播放。', en: '① Sample sequences: “Fall” ones show someone falling or fainting; “Normal” ones show sitting, squatting, tying shoelaces, taking photos. Tap any to play.', go: (app) => app.open('f01_elder_faint') },
  { el: '#player', zh: '② 画面按时间播放（可拖动、可 4× 加速）。左上角大字是当前状态：正常 → 倒地计时 → 疑似倒地。', en: '② The sequence plays in time (drag or speed up 4×). The big status top-left goes Normal → Down timer → Possible fall.', go: (app) => app.play(8) },
  { el: '.setting', zh: '③ 倒地持续多久才提示，在这里调（默认 10 秒）。改动后立即对当前画面重新判断。', en: '③ Set how long someone must stay down before a prompt (10 s by default). Changing it re-checks the current sequence at once.' },
  { el: '.feed', zh: '④ 提示出现在这里：截图、时间、摄像头位置、倒地多久后提示。只是提示，由人工复核，同时推送到统一预警看板。', en: '④ Prompts appear here with screenshot, time, camera location and how long after the fall. Only a prompt for human review; also sent to the unified alert board.' },
];

export function initTour(app) {
  let i = -1;
  const box = $('#tour');
  const clear = () => document.querySelectorAll('.tourhi').forEach((e) => e.classList.remove('tourhi'));
  const end = () => { clear(); box.hidden = true; i = -1; markSeen(); };
  const show = async () => {
    clear();
    if (i >= STEPS.length) return end();
    const s = STEPS[i], el = $(s.el);
    box.hidden = false;
    $('#tourText').textContent = L(s.zh, s.en);
    $('#tourStep').textContent = `${i + 1} / ${STEPS.length}`;
    $('#tourNext').textContent = i === STEPS.length - 1 ? L('完成', 'Done') : L('下一步', 'Next');
    if (el) {
      el.classList.add('tourhi'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      setTimeout(() => { const r = el.getBoundingClientRect(), low = r.top + r.height / 2 > innerHeight / 2; box.style.top = low ? '16px' : 'auto'; box.style.bottom = low ? 'auto' : '24px'; }, BUBBLE_PLACE_DELAY_MS);
    }
    if (s.go) { try { await s.go(app); } catch (error) { toast(error.message); } }
  };
  $('#tourNext').addEventListener('click', () => { i++; show(); });
  $('#tourSkip').addEventListener('click', end);
  $('#btnTour').addEventListener('click', () => { i = 0; show(); });
  document.addEventListener('langchange', () => { if (i >= 0) { $('#tourText').textContent = L(STEPS[i].zh, STEPS[i].en); } });
  if (!wasSeen() && !/[?&]notour\b/.test(location.search)) { i = 0; show(); }
}
