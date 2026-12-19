import { $, $$, esc, toast, initTips, lightbox, analyze, api, fileToJpeg } from '/ui.js';
import { L, initLang } from '/i18n.js';
import { DEFAULTS, frameScore, groupScore, bestGroup, runEvents, contextFrames } from '/rules.js';
import { initJudge } from '/judge.js';
import { initTour } from '/tour.js';

const KZ = { fight: '冲突', play: '打闹', hug: '拥抱', dance: '跳舞', perform: '表演', sport: '体育对练', normal: '正常' };
const KE = { fight: 'Conflict', play: 'Horseplay', hug: 'Hug', dance: 'Dance', perform: 'Performance', sport: 'Sports sparring', normal: 'Normal' };
const TABS = [['fight', '冲突', 'Conflict'], ['play', '打闹', 'Horseplay'], ['hug', '拥抱', 'Hug'], ['dance', '跳舞', 'Dance'], ['perform', '表演', 'Performance'], ['normal', '正常', 'Normal'], ['edge', '边界条件', 'Edge cases']];
const MAX_UPLOAD_FILES = 60;
const pct = (x) => `${Math.round(x * 100)}%`;
const fmtTime = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const app = {
  boot: null,
  state: { tab: 'fight', seq: null, res: [], cur: -1, opts: { threshold: DEFAULTS.threshold, k: DEFAULTS.k, m: DEFAULTS.m }, playing: false, run: 0, prompts: [], sent: new Set() },
  kind: (x) => L(KZ[x] || x, KE[x] || x),
};
const S = app.state;

const inTab = (s, k) => (k === 'edge' ? !!s.aug || !['day', 'crowd'].includes(s.cond) : !s.aug && s.label === k);
const tabOf = (s) => (s.aug ? 'edge' : s.label);
function renderTabs() {
  const seqs = Object.values(app.boot.seqs);
  $('#tabs').innerHTML = TABS.map(([k, zh, en]) => `<button data-k="${k}" class="${S.tab === k ? 'cur' : ''}">${L(zh, en)}<span class="n">${seqs.filter((s) => inTab(s, k)).length}</span></button>`).join('');
}
function renderSeqs() {
  const list = Object.entries(app.boot.seqs).filter(([, s]) => inTab(s, S.tab));
  $('#seqs').innerHTML = list.map(([name, s]) => `<button class="seq ${S.seq?.name === name ? 'cur' : ''}" data-name="${name}" data-tip="${esc(L(`${s.frames.length} 张连续抓拍 · ${s.label === 'fight' ? '应提示' : '不应提示'} · ${s.split === 'holdout' ? '留出测试集（从未用于调整）' : s.split === 'tune' ? '调整集' : '边界测试'} · ${s.source?.zh || ''}`, `${s.frames.length} consecutive snapshots · ${s.label === 'fight' ? 'should prompt' : 'should not prompt'} · ${s.split === 'holdout' ? 'held-out test set (never used for tuning)' : s.split === 'tune' ? 'tuning set' : 'edge test'} · ${s.source?.en || ''}`))}">
    <img loading="lazy" src="/samples/${name}/${s.thumb}" alt="">
    <div class="t"><span class="tag ${s.label === 'fight' ? 'pos' : ''}">${esc(app.kind(s.label))}</span>${s.split === 'holdout' ? `<span class="tag">${L('留出', 'held-out')}</span>` : ''}${esc(L(s.title.zh, s.title.en))}</div></button>`).join('');
}
app.showTab = (k) => { S.tab = k; renderTabs(); renderSeqs(); };

app.openSeq = async (name, { fast = false } = {}) => {
  const s = app.boot.seqs[name]; if (!s) throw new Error(`unknown ${name}`);
  if (!inTab(s, S.tab)) app.showTab(tabOf(s));
  S.seq = { name, kind: 'sample', title: s.title, label: s.label, camera: s.camera, interval: s.interval || 0.5, frames: s.frames.map((f) => ({ src: `/samples/${name}/${f}`, sample: `${name}/${f}` })) };
  renderSeqs();
  return play({ fast });
};
async function play({ fast = false } = {}) {
  const run = ++S.run; S.res = []; S.cur = -1; S.playing = true; S.firedAt = new Set();
  $('#promptCard').hidden = true; $('#empty').hidden = true; $('#frame').hidden = false; $('#vbar').hidden = false; $('#transport').hidden = false; $('#chartCard').hidden = false;
  renderStrip(); setPlayBtn();
  for (let i = 0; i < S.seq.frames.length; i++) {
    if (run !== S.run) return;
    const f = S.seq.frames[i], t0 = performance.now();
    busy(L(`识别第 ${i + 1}/${S.seq.frames.length} 张…`, `Analysing ${i + 1}/${S.seq.frames.length}…`));
    try { S.res[i] = await analyze(f.sample ? { sample: f.sample } : { blob: f.blob }); } catch (e) { busy(); toast(e.message); S.playing = false; setPlayBtn(); return; }
    if (run !== S.run) return;
    show(i); await maybePrompt();
    const left = (fast ? 120 : S.seq.interval * 1000) - (performance.now() - t0);
    if (left > 0) await wait(left);
    if (!S.playing) { busy(); setPlayBtn(); S.pausedAt = i + 1; return; }
  }
  busy(); S.playing = false; S.pausedAt = null; setPlayBtn(); await maybePrompt(true); status();
}
async function resume() {
  if (!S.seq) return;
  if (S.pausedAt == null || S.pausedAt >= S.seq.frames.length) return play();
  const run = ++S.run; S.playing = true; setPlayBtn();
  for (let i = S.pausedAt; i < S.seq.frames.length; i++) {
    if (run !== S.run) return;
    const f = S.seq.frames[i], t0 = performance.now();
    try { S.res[i] = await analyze(f.sample ? { sample: f.sample } : { blob: f.blob }); } catch (e) { toast(e.message); break; }
    show(i); await maybePrompt();
    const left = S.seq.interval * 1000 - (performance.now() - t0); if (left > 0) await wait(left);
    if (!S.playing) { S.pausedAt = i + 1; setPlayBtn(); return; }
  }
  S.playing = false; S.pausedAt = null; setPlayBtn(); await maybePrompt(true); status();
}
function busy(text) { $('#busy').hidden = !text; if (text) $('#busyText').textContent = text; }
function setPlayBtn() { $('#btnPlay').textContent = S.playing ? '❚❚' : '▶'; }

async function upload(files) {
  const list = [...files].filter((f) => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!list.length) return toast(L('请选择图片文件', 'Please pick picture files'));
  if (list.length > MAX_UPLOAD_FILES) toast(L('一次最多 60 张，已取前 60 张', 'At most 60 pictures at a time; using the first 60'));
  busy(L('读取图片…', 'Reading pictures…'));
  const frames = [];
  let unreadable = 0;
  for (const f of list.slice(0, MAX_UPLOAD_FILES)) { try { const j = await fileToJpeg(f); frames.push({ src: j.url, blob: j.blob, name: f.name }); } catch { unreadable++; } }
  busy();
  if (unreadable && frames.length) toast(L(`${unreadable} 张图片无法读取，已跳过`, `${unreadable} picture(s) could not be read and were skipped`));
  if (!frames.length) return toast(L('图片无法读取', 'Cannot read the pictures'));
  S.seq = { name: `upload-${Date.now().toString(36)}`, kind: 'upload', title: { zh: `上传的 ${frames.length} 张图片`, en: `${frames.length} uploaded picture(s)` }, camera: 'C01', interval: 0.5, frames };
  renderSeqs();
  return play();
}

const scores = () => S.res.map((r) => frameScore(r));
const total = () => (S.seq ? S.seq.frames.length : 0);
const events = () => runEvents(scores(), { ...S.opts, total: S.playing ? undefined : total() });
app.hits = () => events();
function show(i) {
  S.cur = i;
  const r = S.res[i], f = S.seq.frames[i];
  const img = $('#frame'); if (img.getAttribute('src') !== f.src) img.src = f.src;
  drawBoxes(r); renderStrip(); drawChart(); status();
}
function drawBoxes(r) {
  const box = $('#boxes'); box.innerHTML = '';
  if (!r) return;
  const v = $('#viewer').getBoundingClientRect(), sc = Math.min(v.width / r.w, v.height / r.h), ox = (v.width - r.w * sc) / 2, oy = (v.height - r.h * sc) / 2;
  const thr = S.opts.threshold;
  (r.groups || []).slice(0, 1).forEach((g, gi) => {
    const [x, y, w, h] = g.box, d = document.createElement('div');
    const gs = groupScore(r, g), hot = gs >= thr;
    d.className = `gbox${hot ? ' hot' : ''}${y * sc < 26 || gi ? ' inside' : ''}`;
    Object.assign(d.style, { left: `${ox + x * sc}px`, top: `${oy + y * sc}px`, width: `${w * sc}px`, height: `${h * sc}px` });
    d.innerHTML = `<span class="lab" data-tip="${esc(L(`这组 ${g.n} 人的冲突分 ${pct(gs)}（阈值 ${pct(thr)}）：以这组人为中心、1.8 倍大小的局部图（动作 + 周围场合）与“打架”类描述的匹配概率。其次像“${KZ[g.alt]}” ${pct(g.altP)}。`, `Conflict score of this group of ${g.n}: ${pct(gs)} (threshold ${pct(thr)}): how well a crop 1.8× the group (action + surroundings) matches the 'fight' descriptions. Next most like “${KE[g.alt]}” ${pct(g.altP)}.`))}">${L('冲突', 'Conflict')} ${pct(gs)}</span>`;
    if (!hot) d.innerHTML = '';
    box.append(d);
  });
}
function renderStrip() {
  const n = total(), sc = scores(), ev = events(), thr = S.opts.threshold;
  const trig = new Set(ev.map((e) => e.key)), ctx = new Set(ev.flatMap((e) => { const c = contextFrames(e.key, n); return [...c.before, ...c.after]; }));
  $('#strip').innerHTML = S.seq.frames.map((f, i) => {
    const done = S.res[i] != null, s = sc[i] || 0;
    const tip = done ? L(`第 ${i + 1} 张 · 冲突分 ${pct(s)}${trig.has(i) ? ' · 触发提示' : ctx.has(i) ? ' · 提示卡里的前后抓拍' : ''}`, `Picture ${i + 1} · score ${pct(s)}${trig.has(i) ? ' · prompt fired' : ctx.has(i) ? ' · in the prompt card' : ''}`) : L(`第 ${i + 1} 张 · 未识别`, `Picture ${i + 1} · not analysed yet`);
    return `<button class="th${done ? ' done' : ''}${s >= thr ? ' hot' : ''}${i === S.cur ? ' cur' : ''}${trig.has(i) ? ' trig' : ''}${ctx.has(i) ? ' ctx' : ''}" data-i="${i}" data-tip="${esc(tip)}"><img src="${f.src}" alt="" loading="lazy"><span class="bar"><i style="width:${Math.round(s * 100)}%"></i></span></button>`;
  }).join('');
}
function drawChart() {
  const svg = $('#chart'), n = total(), sc = scores(), thr = S.opts.threshold, W = 640, H = 120, P = 8;
  if (!n) { svg.innerHTML = ''; return; }
  const x = (i) => P + (n === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (n - 1)), y = (v) => H - P - v * (H - 2 * P);
  const pts = sc.map((v, i) => (S.res[i] ? [x(i), y(v)] : null)).filter(Boolean);
  const ev = events();
  svg.innerHTML = `
    ${ev.map((e) => { const c = contextFrames(e.key, n); const a = c.before[0] ?? e.key, b = c.after[c.after.length - 1] ?? e.key; return `<rect x="${x(a) - 4}" y="2" width="${x(b) - x(a) + 8}" height="${H - 4}" rx="8" fill="#d9480f" opacity=".07"></rect><line x1="${x(e.key)}" x2="${x(e.key)}" y1="2" y2="${H - 2}" stroke="#d9480f" stroke-width="1.5"></line>`; }).join('')}
    <line x1="${P}" x2="${W - P}" y1="${y(thr)}" y2="${y(thr)}" stroke="#a1a1a6" stroke-dasharray="4 4" stroke-width="1"></line>
    <polyline fill="none" stroke="#1d1d1f" stroke-width="1.6" stroke-linejoin="round" points="${pts.map((p) => p.join(',')).join(' ')}"></polyline>
    ${sc.map((v, i) => (S.res[i] ? `<circle cx="${x(i)}" cy="${y(v)}" r="${i === S.cur ? 5 : 3.2}" fill="${v >= thr ? '#d9480f' : '#fff'}" stroke="${v >= thr ? '#d9480f' : '#1d1d1f'}" stroke-width="1.4"><title>${L(`第 ${i + 1} 张：${pct(v)}`, `Picture ${i + 1}: ${pct(v)}`)}</title></circle>` : '')).join('')}`;
}
function status() {
  const r = S.res[S.cur], ev = events(), thr = S.opts.threshold;
  const big = $('#stBig'), sub = $('#stSub');
  if (!S.seq) return;
  const s = frameScore(r), g = bestGroup(r);
  $('#kScore').textContent = r ? pct(s) : '—';
  $('#kPeople').textContent = r ? `${r.persons ? r.persons.length : (r.groups[0]?.n ?? 0)} · ${r.groups.length}` : '—';
  $('#kMs').textContent = r ? `${(r.ms.total / 1000).toFixed(2)} s` : '—'; $('#kMs').className = r?.cached ? 'dim' : '';
  $('#kAlt').textContent = r ? (g ? `${app.kind(g.alt)} ${pct(g.altP)}` : L('无人群', 'no group')) : '—';
  $('#fno').textContent = L(`第 ${S.cur + 1} / ${total()} 张 · ${S.seq.camera || 'C01'} · 每 ${S.seq.interval} 秒一张`, `Picture ${S.cur + 1} / ${total()} · ${S.seq.camera || 'C01'} · every ${S.seq.interval} s`);
  const chip = $('#stateChip');
  if (ev.length) {
    big.textContent = L('疑似激烈肢体冲突', 'Possible violent conflict'); big.className = 'stbig hot';
    sub.textContent = L(`冲突从第 ${ev[0].key + 1} 张开始，第 ${ev[0].at + 1} 张确认（${S.opts.m} 张中 ${S.opts.k} 张像冲突），已交人工复核`, `Conflict starts at picture ${ev[0].key + 1}, confirmed at ${ev[0].at + 1} (${S.opts.k} of ${S.opts.m} looked like conflict); sent for human review`);
    chip.textContent = L('已提示 · 待复核', 'Prompted · awaiting review'); chip.className = 'state hot';
  } else if (r && s >= thr) {
    big.textContent = L('观察中', 'Watching'); big.className = 'stbig';
    sub.textContent = L(`这张像冲突（${pct(s)}），等下一张确认，避免一张图误报`, `This picture looks like conflict (${pct(s)}); waiting for the next one to confirm, so one picture alone can\'t cause a false alarm`);
    chip.textContent = L('观察中', 'Watching'); chip.className = 'state';
  } else {
    big.textContent = S.playing ? L('正常', 'Normal') : L(r ? '未发现冲突' : '等待画面', r ? 'No conflict found' : 'Waiting'); big.className = `stbig${r ? ' ok' : ''}`;
    sub.textContent = r && g ? L(`更像“${KZ[g.alt]}”（${pct(g.altP)}），不提示`, `More like “${KE[g.alt]}” (${pct(g.altP)}); no prompt`) : r ? L('没有两人以上挨在一起的人群', 'No group of two or more people close together') : '';
    chip.textContent = L('正常', 'Normal'); chip.className = 'state';
  }
}

async function maybePrompt(final = false) {
  const ev = events(); if (!ev.length) { $('#promptCard').hidden = true; return; }
  const e = ev[0], n = total(), c = contextFrames(e.key, n);
  const ready = final || c.after.length >= DEFAULTS.around || S.res.length >= n;
  renderPrompt(e, c, ready);
  const key = `${S.seq.name}#${e.at}`;
  if (ready && !S.sent.has(key) && !S.noSend) { S.sent.add(key); await sendPrompt(e, c); renderPrompt(e, c, true); }
}
function renderPrompt(e, c, ready) {
  const card = $('#promptCard'); card.hidden = false;
  const n = total(), interval = S.seq.interval, r = S.res[e.key], g = bestGroup(r);
  const cell = (i) => (S.res[i] != null || i < n ? `<div class="c" data-i="${i}" data-tip="${esc(L(`第 ${i + 1} 张 · ${i < e.key ? `触发前 ${((e.key - i) * interval).toFixed(1)} 秒` : `触发后 ${((i - e.key) * interval).toFixed(1)} 秒`} · 冲突分 ${S.res[i] ? pct(frameScore(S.res[i])) : '—'}`, `Picture ${i + 1} · ${i < e.key ? `${((e.key - i) * interval).toFixed(1)} s before` : `${((i - e.key) * interval).toFixed(1)} s after`} · score ${S.res[i] ? pct(frameScore(S.res[i])) : '—'}`))}"><img src="${S.seq.frames[i].src}" alt=""><span>${i < e.key ? '−' : '+'}${Math.abs(i - e.key)}</span></div>` : '');
  const pad = (arr, side) => { const out = arr.map(cell); while (out.length < DEFAULTS.around) side === 'b' ? out.unshift(`<div class="c miss">${L('序列开头', 'start')}</div>`) : out.push(`<div class="c miss">${ready ? L('序列结束', 'end') : L('等待…', 'waiting…')}</div>`); return out.join(''); };
  const p = S.prompts.find((x) => x.key === `${S.seq.name}#${e.at}`);
  card.innerHTML = `<div class="ph2"><b>${L('疑似激烈肢体冲突', 'Possible violent conflict')}</b><span class="badge">${L('待人工复核', 'Awaiting review')}</span></div>
    <div class="key" data-i="${e.key}"><img src="${S.seq.frames[e.key].src}" alt=""><span>${L(`触发帧（冲突开始）· 第 ${e.key + 1} 张`, `Trigger (conflict starts) · picture ${e.key + 1}`)}</span></div>
    <div class="ctxlab" data-tip="${esc(L('触发帧之前的 5 张抓拍（每 0.5 秒一张）：看冲突是怎么开始的。', 'The 5 snapshots before the trigger (one every 0.5 s): how it started.'))}">${L(`前 5 张（${c.before.length} 张）`, `5 before (${c.before.length})`)}</div><div class="ctxrow">${pad(c.before, 'b')}</div>
    <div class="ctxlab" data-tip="${esc(L('触发帧之后的 5 张抓拍：看冲突是否持续、升级。', 'The 5 snapshots after the trigger: whether it continued or escalated.'))}">${L(`后 5 张（${c.after.length} 张）`, `5 after (${c.after.length})`)}</div><div class="ctxrow">${pad(c.after, 'a')}</div>
    <div class="facts">
      <div data-tip="${esc(L('事件内最高的单张冲突分。只是模型的把握程度，不是结论。', 'Highest single-picture score within the event. It is the model\'s confidence, not a verdict.'))}"><small>${L('置信度', 'Confidence')}</small><br><b>${pct(e.peak)}</b></div>
      <div data-tip="${esc(L('除冲突外最像的情况。复核员据此排除打闹、拥抱、跳舞、表演。', 'What it most resembles besides conflict — helps the reviewer rule out horseplay, hugs, dancing, performance.'))}"><small>${L('其次像', 'Otherwise like')}</small><br><b>${g ? `${app.kind(g.alt)} ${pct(g.altP)}` : '—'}</b></div>
      <div data-tip="${esc(L('从冲突开始那一张（触发帧）到确认提示经过的时间（按抓拍间隔计）。', 'Time from the picture where the conflict starts (trigger) to the confirmed prompt (by snapshot interval).'))}"><small>${L('确认用时', 'Confirm time')}</small><br><b>${((e.at - e.key) * interval).toFixed(1)} s</b></div>
      <div data-tip="${esc(L('本机提示记录；#10 统一预警看板是否收到（看板是可选的，连不上也不影响本机提示）。', 'Saved in the local prompt log; whether the #10 unified alert board received it (the board is optional).'))}"><small>${L('记录 · 看板', 'Log · board')}</small><br><b>${p ? `✓ · ${p.board === 'ok' ? '✓' : L('未连接', 'off')}` : ready ? '…' : L('等后 5 张', 'after 5')}</b></div>
    </div>
    <p class="hint">${L('系统只给提示，是否冲突、如何处置由值班民警判断。', 'This is only a prompt; duty officers decide whether it is a conflict and what to do.')}</p>`;
}
const toJpeg = (src, w, q = 0.72) => new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = Math.round((im.naturalHeight / im.naturalWidth) * w); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res({ c, url: c.toDataURL('image/jpeg', q) }); }; im.onerror = rej; im.src = src; });
async function makeSheet(e, c) {
  const W = 960, key = await toJpeg(S.seq.frames[e.key].src, W), kh = key.c.height, tw = W / 5, th = Math.round(tw * kh / W);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = kh + 2 * th + 4; const x = cv.getContext('2d');
  x.fillStyle = '#111'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(key.c, 0, 0);
  const row = async (arr, y0) => { for (let j = 0; j < arr.length; j++) { const t = await toJpeg(S.seq.frames[arr[j]].src, tw); x.drawImage(t.c, j * tw, y0, tw - 2, th - 2); } };
  await row(c.before.slice(-5), kh + 2); await row(c.after.slice(0, 5), kh + th + 4);
  x.fillStyle = '#d9480f'; x.fillRect(0, 0, 260, 28); x.fillStyle = '#fff'; x.font = '600 15px sans-serif'; x.fillText(`疑似激烈肢体冲突 ${pct(e.peak)} · 待人工复核`, 8, 19);
  let q = 0.7, url = cv.toDataURL('image/jpeg', q); while (url.length > 260000 && q > 0.3) { q -= 0.1; url = cv.toDataURL('image/jpeg', q); }
  return url;
}
async function sendPrompt(e, c) {
  try {
    const frames = [];
    for (const i of [...c.before, e.key, ...c.after]) frames.push({ i, role: i < e.key ? 'before' : i === e.key ? 'trigger' : 'after', score: frameScore(S.res[i]) || 0, img: (await toJpeg(S.seq.frames[i].src, 400, 0.7)).url });
    const r = S.res[e.key], g = bestGroup(r);
    const loc = g ? { x: (g.box[0] + g.box[2] / 2) / r.w, y: (g.box[1] + g.box[3] / 2) / r.h } : { x: 0.5, y: 0.5 };
    const rec = await api('/api/alerts', { method: 'POST', body: JSON.stringify({ level: e.peak >= 0.8 ? 'red' : 'orange', camera: S.seq.camera || 'C01', time: new Date().toISOString(), title: `疑似激烈肢体冲突（附前后各 5 张抓拍）· ${S.seq.title.zh}`.slice(0, 120), confidence: +e.peak.toFixed(3), location: loc, seq: S.seq.kind === 'sample' ? S.seq.name : 'upload', at: e.key, confirmedAt: e.at, frames, sheet: await makeSheet(e, c) }) });
    S.prompts.unshift({ ...rec, key: `${S.seq.name}#${e.at}` }); renderLog();
    toast(L('已生成提示，交人工复核', 'Prompt created and sent for human review'));
  } catch (err) { toast(`${L('提示保存失败：', 'Could not save the prompt: ')}${err.message}`); }
}
function renderLog() {
  if (!S.prompts.length) return;
  $('#log').innerHTML = S.prompts.map((p) => `<div class="li"><img src="${p.sheet || p.frames.find((f) => f.role === 'trigger').src}" alt="" data-big="${p.sheet || ''}"><div><b>${L('疑似激烈肢体冲突', 'Possible violent conflict')} ${pct(p.confidence)}</b><br><small>${fmtTime(p.time)} · ${p.camera} · ${p.frames.length} ${L('张抓拍', 'snapshots')} · ${L('看板', 'board')} ${p.board === 'ok' ? '✓' : L('未连接', 'off')}</small></div></div>`).join('');
}

function applyOpts() {
  $('#thr').value = Math.round(S.opts.threshold * 100); $('#thrV').textContent = pct(S.opts.threshold);
  $$('#km button').forEach((b) => b.classList.toggle('cur', Number(b.dataset.k) === S.opts.k && Number(b.dataset.m) === S.opts.m));
  if (!S.seq || S.cur < 0) return;
  show(S.cur); maybePrompt(!S.playing);
}
app.setOpts = (o) => { Object.assign(S.opts, o); applyOpts(); };
app.rerun = async () => {
  const f = S.seq.frames[S.cur];
  const r = await analyze(f.sample ? { sample: f.sample, nocache: true } : { blob: f.blob });
  S.res[S.cur] = r; show(S.cur); return r;
};
app.waitIdle = async () => { while (S.playing) await wait(150); };

(async () => {
  initLang(); initTips();
  try { app.boot = await api('/api/boot'); } catch (e) { toast(`${L('服务没有响应：', 'Service not responding: ')}${e.message}`, 8000); return; }
  renderTabs(); renderSeqs();
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) app.showTab(b.dataset.k); });
  $('#seqs').addEventListener('click', (e) => { const b = e.target.closest('.seq'); if (b) app.openSeq(b.dataset.name); });
  $('#file').addEventListener('change', (e) => { upload(e.target.files); e.target.value = ''; });
  $('#btnPlay').addEventListener('click', () => { if (!S.seq) return toast(L('先选一段示例', 'Pick a sample first')); if (S.playing) { S.playing = false; } else resume(); });
  const step = (d) => { if (!S.seq) return; S.playing = false; S.run++; busy(); setPlayBtn(); const i = Math.max(0, Math.min(S.res.length - 1, S.cur + d)); if (S.res[i]) show(i); };
  $('#btnPrev').addEventListener('click', () => step(-1)); $('#btnNext').addEventListener('click', () => step(1));
  $('#strip').addEventListener('click', (e) => { const b = e.target.closest('.th'); if (!b) return; const i = Number(b.dataset.i); if (S.res[i]) { S.playing = false; S.run++; busy(); setPlayBtn(); show(i); } else lightbox(S.seq.frames[i].src); });
  $('#viewer').addEventListener('click', () => { if (S.seq && S.cur >= 0) lightbox($('#frame').src, $('#fno').textContent); });
  $('#promptCard').addEventListener('click', (e) => { const c = e.target.closest('[data-i]'); if (c) lightbox(S.seq.frames[Number(c.dataset.i)].src, L(`第 ${Number(c.dataset.i) + 1} 张`, `Picture ${Number(c.dataset.i) + 1}`)); });
  $('#log').addEventListener('click', (e) => { const im = e.target.closest('img'); if (im) lightbox(im.dataset.big || im.src, L('提示拼图：触发帧 + 前后各 5 张', 'Prompt sheet: trigger + 5 before / 5 after')); });
  $('#thr').addEventListener('input', (e) => app.setOpts({ threshold: Number(e.target.value) / 100 }));
  $('#km').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) app.setOpts({ k: Number(b.dataset.k), m: Number(b.dataset.m) }); });
  addEventListener('resize', () => S.cur >= 0 && drawBoxes(S.res[S.cur]));
  document.addEventListener('langchange', () => { renderTabs(); renderSeqs(); if (S.seq && S.cur >= 0) { show(S.cur); maybePrompt(!S.playing); } renderLog(); });
  initJudge(app); initTour(app);
  const q = new URLSearchParams(location.search).get('seq');
  if (q && app.boot.seqs[q]) app.openSeq(q);
})();
