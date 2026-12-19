'use strict';

const DEMO_DIR = '/samples/demo/';
const HOLDOUT_DIR = '/samples/holdout/';
const MAX_FILES = 40;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const PASS_MARK = 18;
const PLATFORM_NAMES = ['豆包', '即梦', '通义万相', '可灵', '腾讯混元', '混元', '文心一格', '海螺', 'Midjourney', 'DALL-E', 'Firefly', 'Gemini'];
const TOUR_DONE_KEY = 'aigc-tour-done';
const LANG_KEY = 'aigc-lang';

const state = {
  lang: 'zh',
  checks: [],
  labelFile: null,
  labelUrl: null,
  works: [],
  summary: null,
  statusFilter: 'all',
  shareFilter: 'all',
  search: '',
  tourIndex: -1,
  sheetOnClose: null
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function lookup(path, lang = state.lang) {
  return path.split('.').reduce((node, key) => (node == null ? undefined : node[key]), window.I18N[lang]);
}

function t(path, vars = {}) {
  const template = lookup(path) ?? lookup(path, 'zh') ?? path;
  return typeof template === 'string' ? template.replace(/\{(\w+)\}/g, (match, name) => (vars[name] ?? match)) : template;
}

function el(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value == null) {
      continue;
    }
    if (name === 'text') {
      node.textContent = value;
    } else if (name.startsWith('on')) {
      node.addEventListener(name.slice(2), value);
    } else {
      node.setAttribute(name, value === true ? '' : value);
    }
  }
  for (const child of [].concat(children)) {
    if (child != null && child !== false) {
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
  }
  return node;
}

function numberWithTip(value, tip, className = '') {
  return el('span', { class: className, 'data-tip': tip, tabindex: '0', 'data-num': '' }, [String(value)]);
}

function applyStaticText() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  $$('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  $$('[data-i18n-title]').forEach((node) => { node.title = t(node.dataset.i18nTitle); });
  $$('[data-i18n-placeholder]').forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
  $('#cornerSelect').replaceChildren(el('option', { value: 'auto', text: t('cornerAuto') }), ...Object.entries(t('corners')).map(([value, name]) => el('option', { value, text: name })));
  $('#labelKindSelect').replaceChildren(...Object.entries(t('labelValues')).map(([value, name]) => el('option', { value, text: name })));
  $('#shareFilter').replaceChildren(el('option', { value: 'all', text: `${t('filterShare')} · ${t('filterAll')}` }), ...Object.entries(t('share')).map(([value, name]) => el('option', { value, text: name })));
  $('#shareFilter').value = state.shareFilter;
}

function setLanguage(lang) {
  state.lang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch (error) {
    state.storageError = error.message;
  }
  applyStaticText();
  renderChecks();
  renderLabelResult(state.lastLabelResult);
  renderRegister();
  if (state.sheetRender) {
    state.sheetRender();
  }
  if (state.tourIndex >= 0) {
    showTourStep(state.tourIndex);
  }
}

function showTab(name, { push = true } = {}) {
  const tab = ['check', 'label', 'register'].includes(name) ? name : 'check';
  $$('.tab').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
  $$('.view').forEach((view) => { view.hidden = view.dataset.view !== tab; });
  if (push && location.hash !== `#${tab}`) {
    history.replaceState(null, '', `#${tab}`);
  }
  if (tab === 'register') {
    loadWorks();
  }
}

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { node.hidden = true; }, 3200);
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error(t('networkError'));
  }
  const isJson = (response.headers.get('content-type') ?? '').includes('application/json');
  const body = isJson ? await response.json() : await response.text();
  if (!response.ok) {
    const error = new Error(isJson ? body.error : String(body).slice(0, 200));
    error.status = response.status;
    throw error;
  }
  return body;
}

function positionName(position) {
  return t(`position.${position}`) || position;
}

function implicitState(result) {
  if (result.implicit.hasStandardLabel || result.implicit.hasImplicitLabel) {
    return 'yes';
  }
  return result.implicit.signals.length > 0 ? 'hint' : 'no';
}

function implicitReason(result) {
  if (result.implicit.hasStandardLabel) {
    return t('implicitStandard', { producer: result.implicit.standardLabel.ContentProducer || '—' });
  }
  if (result.implicit.signals.length > 0) {
    return result.implicit.signals.map((signal) => `${t(`signal.${signal.key}`)}${signal.detail && signal.key !== 'standard-label' ? `（${signal.detail}）` : ''}`).join('；');
  }
  return t('implicitNone');
}

function thumbWithBox(url, best, alt) {
  const frame = el('span', { class: 'thumb-frame' }, [el('img', { src: url, alt, loading: 'lazy' })]);
  if (best) {
    const { x, y, width, height } = best.box;
    frame.append(el('span', { class: 'label-box', style: `left:${x * 100}%;top:${y * 100}%;width:${width * 100}%;height:${height * 100}%` }));
  }
  return frame;
}

function explicitLine(result) {
  const best = result.explicit.best;
  if (best) {
    return el('div', { class: 'verdict' }, [
      el('span', { class: 'chip yes', text: t('explicitYes') }),
      el('span', { class: 'why' }, [`${t('foundText', { text: best.text })} · ${positionName(best.position)} · `, numberWithTip(t('confidence', { value: best.confidence.toFixed(2) }), t('confidence_tip'))])
    ]);
  }
  const otherText = result.explicit.textLines.slice(0, 3).map((line) => line.text).join('、');
  return el('div', { class: 'verdict' }, [
    el('span', { class: 'chip no', text: t('explicitNo') }),
    el('span', { class: 'why', text: otherText ? t('noExplicitWhyText', { text: otherText }) : t('noExplicitWhy') })
  ]);
}

function implicitLine(result) {
  const stateName = implicitState(result);
  const chipText = { yes: t('implicitYes'), no: t('implicitNo'), hint: t('implicitHint') }[stateName];
  return el('div', { class: 'verdict' }, [el('span', { class: `chip ${stateName}`, text: chipText }), el('span', { class: 'why', text: implicitReason(result) })]);
}

function renderResultCard(entry) {
  if (entry.error) {
    return el('article', { class: 'card result' }, [el('div', { class: 'error-card' }, [el('strong', { text: entry.file.name }), el('p', { text: t('checkFailed', { error: entry.error }) })])]);
  }
  const result = entry.result;
  if (!result) {
    return el('article', { class: 'card result' }, [el('div', { class: 'thumb' }, [thumbWithBox(entry.url, null, entry.file.name)]), el('div', { class: 'result-body' }, [el('div', { class: 'file-line', text: entry.file.name }), el('div', { class: 'progress' }, [el('span', { class: 'spinner' }), el('span', { text: '…' })])])]);
  }
  const format = result.format.toUpperCase().replace('JPEG', 'JPG');
  return el('article', { class: 'card result', 'data-file': entry.file.name }, [
    el('button', { class: 'thumb', 'aria-label': `${t('actionDetails')} ${entry.file.name}`, onclick: () => openDetails(entry) }, [thumbWithBox(entry.url, result.explicit.best, entry.file.name)]),
    el('div', { class: 'result-body' }, [
      el('div', { class: 'file-line' }, [`${entry.file.name} · ${result.width}×${result.height} · ${format} · `, numberWithTip(t('elapsed', { value: (result.explicit.elapsedMs / 1000).toFixed(1) }), t('elapsed_tip'))]),
      explicitLine(result),
      implicitLine(result),
      el('div', { class: 'card-actions' }, [
        el('button', { class: 'btn-secondary', text: t('actionLabel'), onclick: () => startLabelWith(entry.file) }),
        el('button', { class: 'btn-secondary', text: t('actionRegister'), onclick: () => openWorkEditor(null, prefillFromCheck(result, entry.file.name)) }),
        el('button', { class: 'btn-text', text: t('actionDetails'), onclick: () => openDetails(entry) })
      ])
    ])
  ]);
}

function renderCheckTiles() {
  const done = state.checks.filter((entry) => entry.result);
  const tiles = $('#checkTiles');
  tiles.hidden = state.checks.length === 0;
  const counts = [
    ['tileChecked', state.checks.length],
    ['tileExplicit', done.filter((entry) => entry.result.explicit.hasExplicitLabel).length],
    ['tileImplicit', done.filter((entry) => implicitState(entry.result) === 'yes').length],
    ['tileNone', done.filter((entry) => !entry.result.explicit.hasExplicitLabel && implicitState(entry.result) !== 'yes').length]
  ];
  tiles.replaceChildren(...counts.map(([key, value]) => el('div', { class: 'tile', 'data-tip': t(`${key}_tip`), tabindex: '0' }, [el('div', { class: 'tile-number', 'data-num': '', 'data-tip': t(`${key}_tip`), text: String(value) }), el('div', { class: 'tile-label', text: t(key) })])));
}

function renderChecks() {
  renderCheckTiles();
  $('#checkResults').replaceChildren(...state.checks.map(renderResultCard));
  $('#checkActions').hidden = !state.checks.some((entry) => entry.result);
}

async function checkFiles(fileList) {
  const files = [...fileList].filter((file) => /image\/(png|jpeg|webp)/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name)).slice(0, MAX_FILES);
  if (files.length === 0) {
    return;
  }
  const entries = files.map((file) => ({ file, url: URL.createObjectURL(file), result: null, error: null }));
  state.checks = [...entries, ...state.checks];
  renderChecks();
  const progress = $('#checkProgress');
  progress.hidden = false;
  for (const [index, entry] of entries.entries()) {
    $('#checkProgressText').textContent = t('checking', { done: index + 1, total: entries.length });
    if (entry.file.size > MAX_FILE_BYTES) {
      entry.error = t('errorGeneric', { error: '> 20 MB' });
    } else {
      try {
        entry.result = await api(`/api/check?name=${encodeURIComponent(entry.file.name)}`, { method: 'POST', body: entry.file, headers: { 'content-type': entry.file.type || 'application/octet-stream' } });
      } catch (error) {
        entry.error = error.message;
      }
    }
    renderChecks();
  }
  progress.hidden = true;
}

async function fetchAsFile(url, name) {
  const response = await fetch(url);
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type });
}

async function runSamples() {
  const truth = await api(`${DEMO_DIR}truth.json`);
  const files = await Promise.all(truth.map((entry) => fetchAsFile(`${DEMO_DIR}${entry.fileName}`, entry.fileName)));
  await checkFiles(files);
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadBlob(blob, name) {
  const link = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
}

function exportChecks() {
  const header = ['文件 File', '显式标识 Visible label', '读到的文字 Text read', '位置 Position', '把握 Certainty', '隐式标识 Metadata label', '制作者 Producer', '内容编号 ProduceID', '其他线索 Other hints'];
  const rows = state.checks.filter((entry) => entry.result).map(({ file, result }) => [
    file.name,
    result.explicit.hasExplicitLabel ? '有 Yes' : '无 No',
    result.explicit.best?.text ?? '',
    result.explicit.best ? positionName(result.explicit.best.position) : '',
    result.explicit.best?.confidence ?? '',
    { yes: '有 Yes', no: '无 No', hint: '线索 Hints' }[implicitState(result)],
    result.implicit.standardLabel?.ContentProducer ?? '',
    result.implicit.standardLabel?.ProduceID ?? '',
    result.implicit.signals.filter((signal) => signal.key !== 'standard-label').map((signal) => `${signal.key}:${signal.detail}`).join('; ')
  ]);
  const csv = `﻿${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
  downloadBlob(new Blob([csv], { type: 'text/csv' }), `检查结果-AIGC-${new Date().toISOString().slice(0, 10)}.csv`);
}

function fieldTable(label, extraRows = []) {
  const rows = ['Label', 'ContentProducer', 'ProduceID', 'ReservedCode1', 'ContentPropagator', 'PropagateID', 'ReservedCode2'].map((field) => {
    const value = field === 'Label' && label[field] ? t(`labelValues.${label[field]}`) : label[field];
    return el('tr', {}, [el('th', { text: t(`fieldNames.${field}`) }), el('td', {}, [el('code', { text: value || '—' })])]);
  });
  return el('table', { class: 'mini-table' }, [el('tbody', {}, [...rows, ...extraRows])]);
}

function openSheet({ title, wide = false, render, onClose = null }) {
  state.sheetRender = () => {
    $('#sheetTitle').textContent = typeof title === 'function' ? title() : title;
    $('#sheetBody').replaceChildren(...[].concat(render()));
  };
  state.sheetOnClose = onClose;
  $('#sheet').classList.toggle('is-wide', wide);
  state.sheetRender();
  $('#overlay').hidden = false;
  state.lastFocus = document.activeElement;
  $('#sheetClose').focus();
}

function closeSheet() {
  $('#overlay').hidden = true;
  state.sheetRender = null;
  if (state.sheetOnClose) {
    state.sheetOnClose();
  }
  if (state.lastFocus) {
    state.lastFocus.focus();
  }
}

function openDetails(entry) {
  openSheet({
    title: () => `${t('detailsTitle')} · ${entry.file.name}`,
    wide: true,
    render: () => {
      const result = entry.result;
      const lines = result.explicit.textLines;
      return [
        el('div', { class: 'zoom-frame' }, [thumbWithBox(entry.url, result.explicit.best, entry.file.name)]),
        result.explicit.best ? el('p', { class: 'note', text: t('detailsBox') }) : null,
        el('h3', { text: t('detailsExplicit') }),
        explicitLine(result),
        el('h3', { text: t('detailsAllText') }),
        lines.length === 0 ? el('p', { class: 'note', text: t('detailsNoText') }) : el('table', { class: 'mini-table' }, [el('tbody', {}, lines.map((line) => el('tr', {}, [el('td', { text: line.text }), el('td', { class: 'num' }, [numberWithTip(line.confidence.toFixed(2), t('confidence_tip'))])])))]),
        el('h3', { text: t('detailsImplicit') }),
        implicitLine(result),
        result.implicit.standardLabel ? fieldTable(result.implicit.standardLabel) : null,
        el('h3', { text: t('detailsSignals') }),
        result.implicit.signals.filter((signal) => signal.key !== 'standard-label').length === 0
          ? el('p', { class: 'note', text: t('detailsNoSignals') })
          : el('ul', {}, result.implicit.signals.filter((signal) => signal.key !== 'standard-label').map((signal) => el('li', { text: `${t(`signal.${signal.key}`)}：${signal.detail}` })))
      ];
    }
  });
}

function setLabelFile(file) {
  if (!file) {
    return;
  }
  if (state.labelUrl) {
    URL.revokeObjectURL(state.labelUrl);
  }
  state.labelFile = file;
  state.labelUrl = URL.createObjectURL(file);
  state.lastLabelResult = null;
  $('#labelEmpty').hidden = true;
  $('#labelPreview').hidden = false;
  $('#labelPreviewImage').src = state.labelUrl;
  $('#labelPreviewImage').alt = file.name;
  $('#labelPreviewName').textContent = file.name;
  $('#labelRunButton').disabled = false;
  renderLabelResult(null);
}

function startLabelWith(file) {
  showTab('label');
  setLabelFile(file);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64, type) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type });
}

async function runLabel(event) {
  event.preventDefault();
  if (!state.labelFile) {
    return;
  }
  const button = $('#labelRunButton');
  button.disabled = true;
  $('#labelProgress').hidden = false;
  try {
    const result = await api('/api/label', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        imageBase64: await fileToBase64(state.labelFile),
        explicit: { enabled: $('#optExplicit').checked, text: $('#labelTextSelect').value, corner: $('#cornerSelect').value === 'auto' ? 'bottom-right' : $('#cornerSelect').value },
        implicit: { enabled: $('#optImplicit').checked, contentProducer: $('#producerInput').value, produceId: $('#produceIdInput').value, contentPropagator: $('#propagatorInput').value, propagateId: $('#propagateIdInput').value, label: $('#labelKindSelect').value }
      })
    });
    const type = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }[result.format];
    const blob = base64ToBlob(result.imageBase64, type);
    const extension = { png: 'png', jpeg: 'jpg', webp: 'webp' }[result.format];
    const baseName = state.labelFile.name.replace(/\.[^.]+$/, '');
    state.lastLabelResult = { ...result, afterUrl: URL.createObjectURL(blob), blob, beforeUrl: state.labelUrl, downloadName: `${baseName}-已标识.${extension}`, fileName: state.labelFile.name };
    renderLabelResult(state.lastLabelResult);
    $('#labelResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    renderLabelResult(null);
    $('#labelResult').replaceChildren(el('div', { class: 'card label-result' }, [el('p', { class: 'form-error', text: t('errorGeneric', { error: error.message }) })]));
  } finally {
    button.disabled = false;
    $('#labelProgress').hidden = true;
  }
}

function explicitReadBack(result) {
  const step = result.explicitStep;
  if (!step.requested) {
    return el('p', { class: 'note', text: t('readBackExplicitOff') });
  }
  if (step.reason === 'already-labelled') {
    return el('p', { class: 'note ok', text: t('readBackExplicitSkipped', { text: step.existing.text }) });
  }
  if (!step.stamped) {
    return el('p', { class: 'note', text: t('readBackExplicitNoCorner') });
  }
  const best = result.after.explicit.best;
  return el('div', { class: 'status-line' }, [
    el('span', { class: `chip ${best ? 'yes' : 'bad'}`, text: best ? t('explicitYes') : t('explicitNo') }),
    best ? el('span', { class: 'why' }, [t('readBackExplicitOk', { text: best.text, position: positionName(best.position) }), ' · ', numberWithTip(t('confidence', { value: best.confidence.toFixed(2) }), t('confidence_tip'))]) : null
  ]);
}

function implicitReadBack(result) {
  const step = result.implicitStep;
  if (!step.requested) {
    return null;
  }
  const readBack = result.after.implicit.standardLabel ?? {};
  const fields = ['Label', 'ContentProducer', 'ProduceID', 'ReservedCode1', 'ContentPropagator', 'PropagateID', 'ReservedCode2'];
  const rows = fields.map((field) => {
    const written = step.label?.[field] ?? '';
    const read = readBack[field] ?? '';
    const same = written === read;
    return el('tr', {}, [el('th', { text: t(`fieldNames.${field}`) }), el('td', {}, [el('code', { text: written || '—' })]), el('td', {}, [el('code', { text: read || '—' })]), el('td', { text: same ? '✓' : '✗' })]);
  });
  const matched = fields.filter((field) => (step.label?.[field] ?? '') === (readBack[field] ?? '')).length;
  return el('div', { class: 'judge-output' }, [
    el('div', { class: 'status-line' }, [
      el('span', { class: `chip ${matched === fields.length ? 'yes' : 'bad'}` }, [numberWithTip(t('matchCount', { matched, total: fields.length }), t('matchCount_tip'))]),
      step.pixelsUnchanged ? el('span', { class: 'chip yes' }, [el('span', { 'data-tip': t('pixelsSame_tip'), tabindex: '0', text: t('pixelsSame') })]) : null
    ]),
    step.unchanged ? el('p', { class: 'note ok', text: t('alreadyLabelled') }) : null,
    step.preserved.length > 0 && !step.unchanged ? el('p', { class: 'note ok', text: t('preservedNote', { fields: step.preserved.join(', ') }) }) : null,
    el('div', { class: 'table-wrap' }, [el('table', { class: 'mini-table' }, [el('thead', {}, [el('tr', {}, [el('th', { text: t('detailsField') }), el('th', { text: t('fieldWritten') }), el('th', { text: t('fieldRead') }), el('th', { text: t('fieldMatch') })])]), el('tbody', {}, rows)])])
  ]);
}

function renderLabelResult(result) {
  const container = $('#labelResult');
  if (!result) {
    container.replaceChildren();
    return;
  }
  container.replaceChildren(el('div', { class: 'card label-result' }, [
    el('h2', { text: t('resultTitle') }),
    el('div', { class: 'compare' }, [
      el('figure', {}, [el('figcaption', { text: t('before') }), el('img', { src: result.beforeUrl, alt: t('before') })]),
      el('figure', {}, [el('figcaption', { text: t('after') }), el('img', { src: result.afterUrl, alt: t('after') })])
    ]),
    el('h3', { text: t('readBackExplicit') }),
    explicitReadBack(result),
    result.implicitStep.requested ? el('h3', { text: t('readBackImplicit') }) : null,
    implicitReadBack(result),
    el('div', { class: 'row-actions' }, [
      el('button', { class: 'btn-secondary', id: 'downloadLabelled', text: t('download'), onclick: () => downloadBlob(result.blob, result.downloadName) }),
      el('button', { class: 'btn-text', text: t('registerThis'), onclick: () => openWorkEditor(null, prefillFromCheck(result.after, result.downloadName)) })
    ])
  ]));
}

function guessTool(result) {
  const text = `${result.explicit.best?.text ?? ''} ${result.implicit.standardLabel?.ContentProducer ?? ''}`;
  return PLATFORM_NAMES.find((name) => text.includes(name)) ?? '';
}

function prefillFromCheck(result, fileName) {
  const hasLabel = result.explicit.hasExplicitLabel || implicitState(result) === 'yes';
  const tool = guessTool(result);
  return {
    title: fileName.replace(/\.[^.]+$/, ''),
    fileName,
    aiTool: tool,
    aiShare: hasLabel ? 'generated' : 'none',
    explicitLabel: result.explicit.hasExplicitLabel ? 'yes' : 'no',
    implicitLabel: implicitState(result) === 'yes' ? 'yes' : 'no',
    materials: [{ name: state.lang === 'zh' ? '主图' : 'Main image', source: tool, licence: tool ? 'ai-generated' : 'unknown', url: '' }]
  };
}

async function loadWorks() {
  try {
    const { works, summary } = await api('/api/works');
    state.works = works;
    state.summary = summary;
    renderRegister();
  } catch (error) {
    toast(t('errorGeneric', { error: error.message }));
  }
}

function filteredWorks() {
  const query = state.search.trim().toLowerCase();
  return state.works.filter((work) => {
    if (state.statusFilter === 'todo' && work.isReady) {
      return false;
    }
    if (state.statusFilter === 'ready' && !work.isReady) {
      return false;
    }
    if (state.shareFilter !== 'all' && work.aiShare !== state.shareFilter) {
      return false;
    }
    const haystack = [work.workId, work.title, work.author, work.aiTool, ...work.materials.flatMap((material) => [material.name, material.source])].join(' ').toLowerCase();
    return query === '' || haystack.includes(query);
  });
}

function labelChip(value) {
  return el('span', { class: `chip ${value === 'yes' ? 'yes' : value === 'no' ? 'bad' : 'no'}`, text: t(`labelState.${value}`) });
}

function renderRegister() {
  const summary = state.summary;
  if (!summary) {
    return;
  }
  const tiles = [['tileWorks', summary.works], ['tileFull', summary.fullyLabelled], ['tileMissing', summary.missingLabels], ['tileUnknown', summary.unknownLicence]];
  $('#registerTiles').replaceChildren(...tiles.map(([key, value]) => el('div', { class: 'tile', 'data-tip': t(`${key}_tip`), tabindex: '0' }, [el('div', { class: 'tile-number', 'data-num': '', 'data-tip': t(`${key}_tip`), text: String(value) }), el('div', { class: 'tile-label', text: t(key) })])));
  $$('#statusFilter button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.status === state.statusFilter)));
  const works = filteredWorks();
  const body = $('#worksBody');
  if (works.length === 0) {
    body.replaceChildren(el('tr', {}, [el('td', { colspan: '8', class: 'note', text: t('noMatches') })]));
    return;
  }
  body.replaceChildren(...works.map((work) => el('tr', { tabindex: '0', 'data-work': work.workId, onclick: () => openWorkEditor(work), onkeydown: (event) => { if (event.key === 'Enter') { openWorkEditor(work); } } }, [
    el('td', { text: work.workId }),
    el('td', {}, [el('div', { class: 'work-title', text: work.title }), el('div', { class: 'note', text: work.aiTool || '' })]),
    el('td', { text: work.author }),
    el('td', { text: t(`share.${work.aiShare}`) }),
    el('td', {}, [labelChip(work.explicitLabel)]),
    el('td', {}, [labelChip(work.implicitLabel)]),
    el('td', { class: 'num' }, [numberWithTip(t('materialsCount', { count: work.materials.length }), work.materials.map((material) => `${material.name}（${t(`licences.${material.licence}`)}）`).join('；') || t('issues.no-materials'))]),
    el('td', {}, work.isReady ? [el('span', { class: 'chip yes', text: t('ready') })] : work.issues.map((issue) => el('div', {}, [el('span', { class: 'chip hint', text: t(`issues.${issue}`) })])))
  ])));
}

function selectField(id, labelKey, options, value) {
  return el('div', { class: 'field' }, [el('label', { for: id, text: t(labelKey) }), el('select', { id }, Object.entries(options).map(([optionValue, name]) => el('option', { value: optionValue, text: name, selected: optionValue === value })))]);
}

function textField(id, labelKey, value, helpKey) {
  return el('div', { class: 'field' }, [el('label', { for: id, text: t(labelKey) }), el('input', { id, type: 'text', value: value ?? '', maxlength: '300' }), helpKey ? el('small', { text: t(helpKey) }) : null]);
}

function materialRow(material) {
  const row = el('div', { class: 'material-row' }, [
    el('input', { type: 'text', 'data-key': 'name', value: material.name ?? '', placeholder: t('mName'), 'aria-label': t('mName'), maxlength: '300' }),
    el('input', { type: 'text', 'data-key': 'source', value: material.source ?? '', placeholder: t('mSource'), 'aria-label': t('mSource'), maxlength: '300' }),
    el('select', { 'data-key': 'licence', 'aria-label': t('mLicence') }, Object.entries(t('licences')).map(([value, name]) => el('option', { value, text: name, selected: value === (material.licence ?? 'unknown') }))),
    el('input', { type: 'url', 'data-key': 'url', value: material.url ?? '', placeholder: t('mUrl'), 'aria-label': t('mUrl'), maxlength: '300', inputmode: 'url' })
  ]);
  row.append(el('button', { type: 'button', class: 'btn-text', text: t('removeMaterialRow'), onclick: () => row.remove() }));
  return row;
}

function readWorkForm(form) {
  const value = (id) => $(`#${id}`, form).value;
  return {
    title: value('wTitle'),
    author: value('wAuthor'),
    workType: value('wType'),
    aiTool: value('wTool'),
    aiShare: value('wShare'),
    promptSummary: value('wPrompt'),
    explicitLabel: value('wExplicit'),
    implicitLabel: value('wImplicit'),
    fileName: value('wFile'),
    materials: $$('.material-row', form).map((row) => Object.fromEntries($$('[data-key]', row).map((input) => [input.dataset.key, input.value])))
  };
}

function openWorkEditor(work, prefill = {}) {
  const source = work ?? { aiShare: 'generated', explicitLabel: 'unchecked', implicitLabel: 'unchecked', materials: [{}], ...prefill };
  let draft = source;
  openSheet({
    title: () => (work ? t('editTitle', { id: work.workId }) : t('editTitleNew')),
    wide: true,
    render: () => {
      const materials = el('div', { class: 'materials', id: 'materialsList' }, (draft.materials.length ? draft.materials : [{}]).map(materialRow));
      const form = el('form', { id: 'workForm', class: 'judge-output', novalidate: true }, [
        el('div', { class: 'form-grid' }, [
          textField('wTitle', 'fTitle', draft.title),
          textField('wAuthor', 'fAuthor', draft.author),
          textField('wType', 'fType', draft.workType, 'fTypeHelp'),
          textField('wTool', 'fTool', draft.aiTool, 'fToolHelp'),
          selectField('wShare', 'fShare', t('share'), draft.aiShare),
          textField('wFile', 'fFile', draft.fileName),
          selectField('wExplicit', 'fExplicit', t('labelState'), draft.explicitLabel),
          selectField('wImplicit', 'fImplicit', t('labelState'), draft.implicitLabel)
        ]),
        textField('wPrompt', 'fPrompt', draft.promptSummary),
        el('div', { class: 'field' }, [el('label', { text: t('fMaterials') }), el('small', { text: t('fMaterialsHelp') })]),
        materials,
        el('button', { type: 'button', class: 'btn-secondary', id: 'addMaterialButton', text: t('addMaterial'), onclick: () => materials.append(materialRow({})) }),
        el('p', { class: 'form-error', id: 'workError', hidden: true }),
        el('button', { type: 'submit', class: 'btn-primary', id: 'saveWorkButton', text: t('save') })
      ]);
      form.addEventListener('input', () => { draft = { ...draft, ...readWorkForm(form) }; });
      form.addEventListener('submit', (event) => saveWork(event, form, work));
      return form;
    }
  });
}

async function saveWork(event, form, work) {
  event.preventDefault();
  const payload = readWorkForm(form);
  const errorNode = $('#workError', form);
  if (payload.title.trim() === '') {
    errorNode.textContent = t('titleRequired');
    errorNode.hidden = false;
    $('#wTitle', form).focus();
    return;
  }
  try {
    const response = work
      ? await api(`/api/works/${encodeURIComponent(work.workId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      : await api('/api/works', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    showTab('register');
    await loadWorks();
    closeSheet();
    toast(t('saved', { id: response.work.workId }));
  } catch (error) {
    errorNode.textContent = t('errorGeneric', { error: error.message });
    errorNode.hidden = false;
  }
}

function judgeStep({ id, titleKey, pointsKey, bodyKey, run, extra = [] }) {
  const output = el('div', { class: 'judge-output', id: `${id}Output` });
  const button = el('button', { class: 'btn-secondary', id: `${id}Run`, text: t('judgeRun') });
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = t('judgeRunning');
    try {
      await run(output);
    } catch (error) {
      output.replaceChildren(el('p', { class: 'form-error', text: t('errorGeneric', { error: error.message }) }));
    } finally {
      button.disabled = false;
      button.textContent = t('judgeRun');
    }
  });
  return el('section', { class: 'judge-step', id }, [
    el('div', { class: 'judge-head' }, [el('h3', { text: t(titleKey) }), el('span', { class: 'judge-points', text: t(pointsKey) })]),
    el('p', { class: 'judge-body', text: t(bodyKey) }),
    el('div', { class: 'row-actions' }, [button, ...extra]),
    output
  ]);
}

async function runJudgeDetection(output) {
  const truth = await api(`${HOLDOUT_DIR}truth.json`);
  const grid = el('div', { class: 'judge-grid' });
  const score = el('p', { class: 'score' });
  const progress = el('p', { class: 'note' });
  output.replaceChildren(score, progress, grid);
  let correct = 0;
  for (const [index, expected] of truth.entries()) {
    progress.textContent = t('checking', { done: index + 1, total: truth.length });
    const file = await fetchAsFile(`${HOLDOUT_DIR}${expected.fileName}`, expected.fileName);
    const result = await api(`/api/check?name=${encodeURIComponent(expected.fileName)}`, { method: 'POST', body: file });
    const isCorrect = result.explicit.hasExplicitLabel === expected.hasExplicitLabel;
    correct += isCorrect ? 1 : 0;
    const verdict = result.explicit.hasExplicitLabel ? t('labelState.yes') : t('labelState.no');
    grid.append(el('div', { class: `judge-cell ${isCorrect ? 'ok' : 'bad'}`, title: `${expected.fileName} · ${t('judge1Expected', { expected: expected.hasExplicitLabel ? t('labelState.yes') : t('labelState.no') })}${expected.labelText ? ` · “${expected.labelText}”` : ''}` }, [el('img', { src: URL.createObjectURL(file), alt: expected.fileName }), el('span', { text: `${isCorrect ? '✓' : '✗'} ${verdict}` })]));
    score.replaceChildren(numberWithTip(t('judge1Result', { correct, total: index + 1 }), t('judge1Result_tip')));
  }
  progress.replaceChildren(el('span', { class: `chip ${correct >= PASS_MARK ? 'yes' : 'bad'}`, text: correct >= PASS_MARK ? t('pass') : t('fail') }));
}

async function runJudgeRoundTrip(output) {
  const proof = await api('/api/judge/round-trip');
  output.replaceChildren(
    ...proof.rows.map((row) => el('div', { class: 'status-line' }, [
      el('span', { class: `chip ${row.fieldsMatched === row.fieldsTotal ? 'yes' : 'bad'}` }, [numberWithTip(t('judge2Row', { format: row.format.toUpperCase().replace('JPEG', 'JPG'), matched: row.fieldsMatched, total: row.fieldsTotal }), t('matchCount_tip'))]),
      el('span', { class: `chip ${row.independentReaderSeesLabel ? 'yes' : 'bad'}`, text: `${row.independentReaderSeesLabel ? '✓' : '✗'} ${t('judge2Independent')}` }),
      el('span', { class: `chip ${row.pixelsUnchanged ? 'yes' : 'bad'}` }, [el('span', { 'data-tip': t('pixelsSame_tip'), tabindex: '0', text: `${row.pixelsUnchanged ? '✓' : '✗'} ${t('judge2Pixels')}` })])
    ])),
    fieldTable(proof.rows[0].fields.reduce((label, entry) => ({ ...label, [entry.field]: entry.readBack }), {})),
    el('span', { class: `chip ${proof.allPassed ? 'yes' : 'bad'}`, text: proof.allPassed ? t('pass') : t('fail') })
  );
}

async function runJudgeExport(output) {
  const proof = await api('/api/judge/export');
  const sheets = proof.sheets.map((sheet) => `${sheet.name} ${sheet.rows}`).join(' / ');
  output.replaceChildren(
    el('p', {}, [numberWithTip(t('judge3Result', { sheets, csv: proof.csvRows, formulas: proof.formulaCells }), t('judge3Result_tip'))]),
    el('span', { class: `chip ${proof.allPassed ? 'yes' : 'bad'}`, text: proof.allPassed ? t('pass') : t('fail') })
  );
}

async function runJudgeRedLine(output) {
  const response = await fetch('/api/labels/remove', { method: 'POST', body: '{}' });
  const body = await response.json();
  output.replaceChildren(el('p', { class: 'note ok', text: t('judgeRedResult', { status: response.status, message: body.error }) }), el('p', { class: 'note', text: body.basis }));
}

function openJudgePanel() {
  openSheet({
    title: () => t('judgeTitle'),
    wide: true,
    render: () => [
      el('p', { class: 'judge-body', text: t('judgeLead') }),
      judgeStep({ id: 'judge1', titleKey: 'judge1', pointsKey: 'judge1Points', bodyKey: 'judge1Body', run: runJudgeDetection }),
      judgeStep({ id: 'judge2', titleKey: 'judge2', pointsKey: 'judge2Points', bodyKey: 'judge2Body', run: runJudgeRoundTrip }),
      judgeStep({ id: 'judge3', titleKey: 'judge3', pointsKey: 'judge3Points', bodyKey: 'judge3Body', run: runJudgeExport, extra: [el('a', { class: 'btn-text', href: '/api/export.xlsx', text: t('judge3Download') })] }),
      judgeStep({ id: 'judge4', titleKey: 'judge4', pointsKey: 'judge4Points', bodyKey: 'judge4Body', run: async (output) => { window.open('/guide', '_blank'); output.replaceChildren(el('a', { href: '/guide', target: '_blank', text: t('judge4Open') })); } }),
      judgeStep({ id: 'judgeRed', titleKey: 'judgeRed', pointsKey: 'redLinePoints', bodyKey: 'judgeRedBody', run: runJudgeRedLine })
    ]
  });
}

function tourSteps() {
  return t('tourSteps');
}

function placeTour(target) {
  const ring = $('#tourRing');
  const bubble = $('#tourBubble');
  const rect = target.getBoundingClientRect();
  const visibleTop = Math.max(rect.top, 8);
  const visibleBottom = Math.min(rect.bottom, innerHeight - 8);
  ring.style.left = `${rect.left - 6}px`;
  ring.style.top = `${visibleTop - 6}px`;
  ring.style.width = `${rect.width + 12}px`;
  ring.style.height = `${Math.max(24, visibleBottom - visibleTop) + 12}px`;
  const bubbleHeight = bubble.offsetHeight;
  const bubbleWidth = bubble.offsetWidth;
  const left = Math.min(Math.max(16, rect.left + rect.width / 2 - bubbleWidth / 2), innerWidth - bubbleWidth - 16);
  let top = visibleBottom + 16;
  if (top + bubbleHeight > innerHeight - 16) {
    top = visibleTop - bubbleHeight - 16;
  }
  if (top < 16) {
    top = innerHeight - bubbleHeight - 16;
  }
  bubble.style.left = `${left}px`;
  bubble.style.top = `${top}px`;
}

function showTourStep(index) {
  const steps = tourSteps();
  const step = steps[index];
  state.tourIndex = index;
  const target = $(step.target);
  $('#tour').hidden = false;
  $('#tourTitle').textContent = step.title;
  $('#tourBody').textContent = step.body;
  $('#tourSkip').textContent = t('tourSkip');
  $('#tourPrev').textContent = t('tourPrev');
  $('#tourPrev').disabled = index === 0;
  $('#tourNext').textContent = index === steps.length - 1 ? t('tourDone') : t('tourNext');
  if (target) {
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    placeTour(target);
  }
}

function startTour() {
  closeSheet();
  showTab('check');
  showTourStep(0);
}

function endTour() {
  state.tourIndex = -1;
  $('#tour').hidden = true;
  try {
    localStorage.setItem(TOUR_DONE_KEY, '1');
  } catch (error) {
    state.storageError = error.message;
  }
}

async function nextTourStep() {
  const steps = tourSteps();
  const step = steps[state.tourIndex];
  if (step.action === 'samples' && state.checks.length === 0) {
    $('#tourNext').disabled = true;
    await runSamples();
    $('#tourNext').disabled = false;
  }
  if (state.tourIndex >= steps.length - 1) {
    endTour();
    return;
  }
  showTourStep(state.tourIndex + 1);
}

function showTip(target) {
  const tip = $('#tip');
  tip.textContent = target.dataset.tip;
  tip.hidden = false;
  const rect = target.getBoundingClientRect();
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8);
  const top = rect.top - tip.offsetHeight - 8 < 8 ? rect.bottom + 8 : rect.top - tip.offsetHeight - 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function hideTip() {
  $('#tip').hidden = true;
}

function bindTips() {
  document.addEventListener('mouseover', (event) => {
    const target = event.target.closest('[data-tip]');
    if (target) {
      showTip(target);
    } else {
      hideTip();
    }
  });
  document.addEventListener('focusin', (event) => {
    const target = event.target.closest('[data-tip]');
    if (target) {
      showTip(target);
    }
  });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('scroll', hideTip, { passive: true });
}

function bindDropZone() {
  const zone = $('#dropZone');
  ['dragenter', 'dragover'].forEach((type) => zone.addEventListener(type, (event) => { event.preventDefault(); zone.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((type) => zone.addEventListener(type, (event) => { event.preventDefault(); zone.classList.remove('is-over'); }));
  zone.addEventListener('drop', (event) => checkFiles(event.dataTransfer.files));
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());
}

function bindEvents() {
  $$('.tab').forEach((button) => button.addEventListener('click', () => showTab(button.dataset.tab)));
  $('#langButton').addEventListener('click', () => setLanguage(state.lang === 'zh' ? 'en' : 'zh'));
  $('#tourButton').addEventListener('click', startTour);
  $('#judgeButton').addEventListener('click', openJudgePanel);
  $('#chooseButton').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', (event) => { checkFiles(event.target.files); event.target.value = ''; });
  $('#sampleButton').addEventListener('click', runSamples);
  $('#exportChecksButton').addEventListener('click', exportChecks);
  $('#clearButton').addEventListener('click', () => { state.checks = []; renderChecks(); });
  $('#labelChooseButton').addEventListener('click', () => $('#labelFileInput').click());
  $('#labelChangeButton').addEventListener('click', () => $('#labelFileInput').click());
  $('#labelFileInput').addEventListener('change', (event) => { setLabelFile(event.target.files[0]); event.target.value = ''; });
  $('#labelForm').addEventListener('submit', runLabel);
  $('#newWorkButton').addEventListener('click', () => openWorkEditor(null));
  $('#resetButton').addEventListener('click', async () => { await api('/api/works/reset', { method: 'POST' }); await loadWorks(); toast(t('resetDone')); });
  $$('#statusFilter button').forEach((button) => button.addEventListener('click', () => { state.statusFilter = button.dataset.status; renderRegister(); }));
  $('#shareFilter').addEventListener('change', (event) => { state.shareFilter = event.target.value; renderRegister(); });
  $('#searchInput').addEventListener('input', (event) => { state.search = event.target.value; renderRegister(); });
  $('#sheetClose').addEventListener('click', closeSheet);
  $('#overlay').addEventListener('click', (event) => { if (event.target.id === 'overlay') { closeSheet(); } });
  $('#tourNext').addEventListener('click', nextTourStep);
  $('#tourPrev').addEventListener('click', () => showTourStep(Math.max(0, state.tourIndex - 1)));
  $('#tourSkip').addEventListener('click', endTour);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }
    if (state.tourIndex >= 0) {
      endTour();
    } else if (!$('#overlay').hidden) {
      closeSheet();
    }
  });
  window.addEventListener('resize', () => { if (state.tourIndex >= 0) { showTourStep(state.tourIndex); } });
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1), { push: false }));
  bindTips();
  bindDropZone();
}

function readSavedLanguage() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'en' || fromUrl === 'zh') {
    return fromUrl;
  }
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

function tourAlreadySeen() {
  try {
    return localStorage.getItem(TOUR_DONE_KEY) === '1' || new URLSearchParams(location.search).has('notour');
  } catch {
    return true;
  }
}

function init() {
  state.lang = readSavedLanguage();
  applyStaticText();
  bindEvents();
  showTab(location.hash.slice(1) || 'check', { push: false });
  loadWorks();
  if (!tourAlreadySeen()) {
    startTour();
  }
}

init();
