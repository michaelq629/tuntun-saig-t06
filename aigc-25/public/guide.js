'use strict';

const GUIDE_LANG_KEY = 'aigc-lang';

function readGuideLanguage() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'en' || fromUrl === 'zh') {
    return fromUrl;
  }
  try {
    return localStorage.getItem(GUIDE_LANG_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

function applyGuideLanguage(lang) {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.getElementById('guide-zh').hidden = lang !== 'zh';
  document.getElementById('guide-en').hidden = lang !== 'en';
  document.querySelectorAll('.lang-zh').forEach((node) => { node.hidden = lang !== 'zh'; });
  document.querySelectorAll('.lang-en').forEach((node) => { node.hidden = lang !== 'en'; });
  document.getElementById('guideLang').textContent = lang === 'zh' ? 'EN' : '中文';
  document.title = lang === 'zh' ? '使用说明 · AI 标识自查' : 'Guide · AI Label Check';
}

let guideLanguage = readGuideLanguage();
applyGuideLanguage(guideLanguage);
document.getElementById('guideLang').addEventListener('click', () => {
  guideLanguage = guideLanguage === 'zh' ? 'en' : 'zh';
  try {
    localStorage.setItem(GUIDE_LANG_KEY, guideLanguage);
  } catch (error) {
    document.body.dataset.storage = error.name;
  }
  applyGuideLanguage(guideLanguage);
});
