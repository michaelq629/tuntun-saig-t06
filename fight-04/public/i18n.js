let langWithoutStorage = 'zh';
const saveLang = (value) => { try { sessionStorage.setItem('lang', value); return true; } catch { return false; } };
export const lang = () => { try { return sessionStorage.getItem('lang') || langWithoutStorage; } catch { return langWithoutStorage; } };
export const L = (zh, en) => (lang() === 'en' ? en : zh);

function applyLang(root = document) {
  const en = lang() === 'en';
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  for (const el of root.querySelectorAll('[data-en]')) {
    if (el.dataset.zh == null) el.dataset.zh = el.innerHTML;
    el.innerHTML = en ? el.dataset.en : el.dataset.zh;
  }
  for (const el of root.querySelectorAll('[data-tip-en]')) {
    if (el.dataset.tipZh == null) el.dataset.tipZh = el.dataset.tip;
    el.dataset.tip = en ? el.dataset.tipEn : el.dataset.tipZh;
  }
  const t = document.querySelector('title');
  if (t?.dataset.en) { t.dataset.zh ??= t.textContent; t.textContent = en ? t.dataset.en : t.dataset.zh; }
  const b = document.getElementById('btnLang');
  if (b) b.textContent = en ? '中文' : 'EN';
}

export function initLang() {
  const b = document.getElementById('btnLang');
  b?.addEventListener('click', () => {
    const next = lang() === 'en' ? 'zh' : 'en';
    if (!saveLang(next)) langWithoutStorage = next;
    applyLang();
    document.dispatchEvent(new Event('langchange'));
  });
  applyLang();
}
