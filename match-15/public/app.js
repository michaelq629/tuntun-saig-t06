import { $, $$, esc, L, T, applyLang, initLang, initTips, getJSON, postJSON, errMsg, toast, busy, storeGet, storeSet } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { initTour } from '/tour.js';
import { openJudge } from '/judge.js';

const SESSION_KEY = 'match15.session';
const SESSION_GOAL = 10;
const SAMPLES_SHOWN = 3;
const REVEAL_MS = 450;
const FEATURE_LABELS = { distance: ['距离', 'Distance'], freeTime: ['空闲', 'Free time'], willingness: ['意愿', 'Willingness'], credit: ['信用', 'Credit'] };
const PRESET_LABELS = { balanced: ['均衡', 'Balanced'], nearby: ['顺路优先', 'Nearby first'], reliable: ['靠谱优先', 'Reliable first'] };
const SOURCE_LABELS = { said: ['你说的', 'you said'], default: ['默认', 'default'], guessed: ['猜的', 'guessed'], capped: ['封顶 50', 'capped at 50'] };

const state = { world: null, preset: 'balanced', perRound: 3, sampleOffset: 0, last: null, session: loadSession() };
export const app = { state, runText, lastResult: () => state.last?.result || null };

function loadSession() {
  try { return JSON.parse(storeGet(SESSION_KEY) || '[]'); } catch { return []; }
}
const saveSession = () => storeSet(SESSION_KEY, JSON.stringify(state.session));

const person = (id) => state.world.classmates.find((c) => c.id === id);
const placeName = (id) => (id ? T(state.world.places[id]) : L('不用取', 'nothing to fetch'));
const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const toMinutes = (text) => { const [h, m] = String(text).split(':').map(Number); return Number.isInteger(h) && Number.isInteger(m) ? h * 60 + m : undefined; };
const pct = (x) => `${Math.round(x * 100)}`;

function weightsTip(weights) {
  return Object.entries(weights).map(([k, w]) => `${L(...FEATURE_LABELS[k])} ${pct(w)}%`).join(' · ');
}

function renderPresets() {
  $('#presetSeg').innerHTML = Object.keys(state.world.presets).map((id) => `<button type="button" role="radio" aria-checked="${id === state.preset}" class="${id === state.preset ? 'cur' : ''}" data-preset="${id}" data-tip="${esc(weightsTip(state.world.presets[id]))}">${esc(L(...PRESET_LABELS[id]))}</button>`).join('');
  $('#presetHelp').textContent = L(`权重：${weightsTip(state.world.presets[state.preset])}。每个权重为什么这么定，见“说明”页。`, `Weights: ${weightsTip(state.world.presets[state.preset])}. Why each weight: see the write-up.`);
}

function renderPerRound() {
  $('#perRoundSeg').innerHTML = [1, 2, 3].map((n) => `<button type="button" role="radio" aria-checked="${n === state.perRound}" class="${n === state.perRound ? 'cur' : ''}" data-per="${n}">${n} ${esc(L('人', n === 1 ? 'person' : 'people'))}</button>`).join('');
}

function renderRequesters() {
  const sel = $('#requester');
  const current = sel.value || state.world.defaultRequester;
  sel.innerHTML = state.world.classmates.map((c) => `<option value="${c.id}"${c.id === current ? ' selected' : ''}>${esc(T(c))} · ${esc(placeName(c.building))} · ${esc(T(c.tag))}</option>`).join('');
}

function renderSamples() {
  const all = state.world.samples;
  const shown = Array.from({ length: SAMPLES_SHOWN }, (_, i) => all[(state.sampleOffset + i) % all.length]);
  $('#sampleChips').innerHTML = shown.map((s) => `<button type="button" data-sample="${esc(T(s))}">${esc(T(s))}</button>`).join('') + `<button type="button" id="btnMoreSamples">${esc(L('换一批', 'More samples'))}</button>`;
}

function renderTally() {
  const done = state.session;
  const matched = done.filter((d) => d.matched);
  $('#tSent').textContent = `${done.length}/${SESSION_GOAL}`;
  $('#tAvg').textContent = matched.length ? (matched.reduce((s, d) => s + d.rounds, 0) / matched.length).toFixed(2) : '–';
  $('#tMax').textContent = done.length ? String(Math.max(...done.map((d) => d.maxAsked))) : '–';
  $('#tSaved').textContent = done.length ? String(done.reduce((s, d) => s + d.saved, 0)) : '–';
  $('#history').innerHTML = done.map((d, i) => `<li><span class="no">${i + 1}</span><button type="button" data-replay="${i}" title="${esc(d.text)}">${esc(d.text)}</button><span class="st ${d.matched ? 'ok' : 'no'}">${d.matched ? esc(L(`第 ${d.rounds} 轮有人接`, `yes in round ${d.rounds}`)) : esc(L('没人接', 'no taker'))}</span></li>`).join('');
}

function sourceTag(source) {
  return source ? `<span class="src ${source}">${esc(L(...SOURCE_LABELS[source]))}</span>` : '';
}

function renderParsed(parsed, request, sources) {
  const cat = state.world.categories[request.category];
  const timeText = request.timeKind === 'now' ? L(`现在 ${hhmm(request.timeMin)}`, `now ${hhmm(request.timeMin)}`) : `${request.timeKind === 'by' ? L('', 'by ') : L('', 'at ')}${hhmm(request.timeMin)}${request.timeKind === 'by' ? L(' 前', '') : ''}`;
  const field = (k, v, src) => `<div class="field"><div class="k">${esc(k)}${sourceTag(src)}</div><div class="v">${esc(v)}</div></div>`;
  const via = parsed ? (parsed.via === 'llm' ? L(`AI 只负责把这句话拆成字段${parsed.cached ? '（缓存）' : ''}，谁去问由代码决定`, `AI only split the sentence into fields${parsed.cached ? ' (cached)' : ''}; code decides who is asked`) : L('规则把这句话拆成字段（没用 AI）', 'Rules split the sentence into fields (no AI)')) : L('按你改过的字段重新派单', 'Re-dispatched with your edited fields');
  const notices = [];
  if (parsed?.hidden?.length) notices.push(L(`已隐去：${parsed.hidden.map((h) => h.zh).join('、')}。只用虚构同学，不保存真实信息。`, `Hidden: ${parsed.hidden.map((h) => h.en).join(', ')}. Only fictional classmates; no real info is kept.`));
  if (parsed?.truncated) notices.push(L('这句话超过 300 字，只看了前 300 字。', 'Over 300 characters: only the first 300 were read.'));
  if (parsed?.unknownPlace) notices.push(L(`校园地图上没有“${parsed.unknownPlace}”，先按${placeName(request.dropoff)}派单；不对的话在下面改“送到”。`, `There is no "${parsed.unknownPlace}" on the campus map, so ${placeName(request.dropoff)} was used; change "Deliver to" below if that is wrong.`));
  if (sources.fee === 'capped') notices.push(L('跑腿费上限 ¥50（防止变成大额交易），已按 ¥50 算。', 'Fees are capped at ¥50 (no large deals), so ¥50 was used.'));
  if (parsed?.text && /群发|所有人|全部|everyone|all of them|\d{2,}\s*个人/i.test(parsed.text)) notices.push(L('这句话要求群发：照样每轮最多问 3 人，这是代码里的硬上限，文字改不了。', 'The text asks for a broadcast: still at most 3 per round. The cap is hard-coded; text cannot change it.'));
  $('#parsedCard').innerHTML = `<div class="ch"><h2>${esc(L('豚豚理解成', 'Tuntun understood'))}</h2><span class="via">${esc(via)}</span></div>
    ${parsed?.text ? `<p class="hint">“${esc(parsed.text)}”</p>` : ''}
    <div class="fields" style="margin-top:12px">
      ${field(L('要帮什么', 'Help with'), `${T(cat)}${request.item ? ` · ${request.item}` : ''}`, sources.category)}
      ${field(L('从哪取', 'Pick up at'), placeName(request.pickup), request.pickup ? sources.pickup : null)}
      ${field(L('送到 / 在哪', 'Deliver to / meet at'), placeName(request.dropoff), sources.dropoff)}
      ${field(L('时间', 'Time'), timeText, sources.time)}
      ${field(L('跑腿费', 'Fee'), `¥${request.fee}`, sources.fee)}
      ${field(L('谁在求助', 'Asked by'), T(person(state.last.result.requesterId)), null)}
    </div>
    ${notices.map((n) => `<p class="notice">${esc(n)}</p>`).join('')}
    <details class="more" id="editBox"><summary>${esc(L('理解得不对？改一下再派', 'Not right? Edit and re-dispatch'))}</summary>${editForm(request)}</details>`;
}

function editForm(request) {
  const options = (entries, current) => entries.map(([v, label]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
  const places = Object.entries(state.world.places);
  return `<div class="edit">
    <label><span class="lab">${esc(L('要帮什么', 'Help with'))}</span><select class="in" id="eCat">${options(Object.entries(state.world.categories).map(([id, c]) => [id, T(c)]), request.category)}</select></label>
    <label><span class="lab">${esc(L('从哪取', 'Pick up at'))}</span><select class="in" id="ePick">${options([['', L('不用取', 'nothing to fetch')], ...places.map(([id, p]) => [id, T(p)])], request.pickup || '')}</select></label>
    <label><span class="lab">${esc(L('送到 / 在哪', 'Deliver to'))}</span><select class="in" id="eDrop">${options(places.map(([id, p]) => [id, T(p)]), request.dropoff)}</select></label>
    <label><span class="lab">${esc(L('时间', 'Time'))}</span><input class="in" type="time" id="eTime" value="${hhmm(request.timeMin)}"></label>
    <label><span class="lab">${esc(L('几点前 / 几点开始', 'By / at'))}</span><select class="in" id="eKind">${options([['now', L('现在', 'now')], ['by', L('几点前', 'by')], ['at', L('几点开始', 'at')]], request.timeKind)}</select></label>
    <label><span class="lab">${esc(L('跑腿费（元）', 'Fee (¥)'))}</span><input class="in" type="number" inputmode="numeric" min="0" max="50" id="eFee" value="${request.fee}"></label>
  </div><button class="btn out" type="button" id="btnReDispatch">${esc(L('按修改重新派单', 'Re-dispatch with these'))}</button>`;
}

function readEditForm() {
  return {
    category: $('#eCat').value, item: state.last.result.request.item || '', pickup: $('#ePick').value || null, dropoff: $('#eDrop').value,
    timeMin: toMinutes($('#eTime').value), timeKind: $('#eKind').value, fee: Number($('#eFee').value),
  };
}

function compareBars(result) {
  const naive = result.baselines.naive.messagesSent;
  const max = result.broadcastMessages;
  const bar = (cls, label, n, tip) => `<div class="bar ${cls}" data-tip="${esc(tip)}"><span>${esc(label)}</span><span class="track"><span class="fill" style="display:block;width:${Math.max(2, (n / max) * 100)}%"></span></span><span class="n">${n}</span></div>`;
  return `<div class="bars">
    ${bar('me', L('豚豚派单（这次）', 'Tuntun Match (this)'), result.messagesSent, L('这次一共发出的求助消息条数 = 每轮问的人数相加。', 'Request messages actually sent = people asked, summed over rounds.'))}
    ${bar('', L('随便问 3 个（不筛不排）', 'Ask 3 at random'), naive, L('对照组：同样每轮 3 人，但不看规则、不排序，随机挑同学问到有人接为止（同一个种子模拟）。', 'Baseline: also 3 per round, but no filtering or ranking; random classmates until someone says yes (same seed).'))}
    ${bar('', L('群发给所有人', 'Broadcast to all'), max, L(`群发 = 一次发给除自己外全部 ${max} 位同学。`, `Broadcast = one message to every other classmate (${max}).`))}
  </div>`;
}

function renderOutcome(result) {
  const winner = result.winnerId && person(result.winnerId);
  const head = winner
    ? `<div class="banner"><span class="av">${mascotSvg(winner.persona, { size: 52 })}</span><div><h2>${esc(L(`${winner.zh} 接了`, `${winner.en} said yes`))}</h2><p>${esc(L(`第 ${result.roundsUsed} 轮有人接 · 一共问了 ${result.messagesSent} 人 · 模拟约 ${result.minutesToAnswer} 分钟有回音`, `Yes in round ${result.roundsUsed} · asked ${result.messagesSent} people · about ${result.minutesToAnswer} min to an answer (simulated)`))}</p></div></div>`
    : `<div class="banner no"><span class="av">${mascotSvg('wenrou', { size: 52 })}</span><div><h2>${esc(result.ranked.length ? L('这次没人接', 'Nobody said yes this time') : L('这个时间没有合适的人可问', 'Nobody suitable to ask at this time'))}</h2><p>${esc(result.ranked.length ? L(`能问的 ${result.ranked.length} 人都问过了（${result.roundsUsed} 轮），没有再打扰别人。`, `All ${result.ranked.length} suitable classmates were asked (${result.roundsUsed} rounds); nobody else was bothered.`) : L('没有一个人既在线、又有空、又接这类求助，所以一条消息都没发。', 'Nobody is online, free and open to this kind of request, so no message was sent.'))}</p></div></div>`;
  const fix = result.suggestion ? `<div class="fix"><span>${esc(L('建议：', 'Suggestion: '))}${esc(T(result.suggestion))}</span><button class="btn out" type="button" id="btnFix">${esc(L('按建议重发', 'Resend with this'))}</button></div>` : '';
  $('#outcomeCard').innerHTML = `${head}${fix}<h3 style="margin-top:24px">${esc(L('打扰了多少人（条消息）', 'How many people were bothered (messages)'))}</h3>${compareBars(result)}`;
}

function scoreTip(candidate, weights) {
  const parts = Object.keys(weights).map((k) => `${L(...FEATURE_LABELS[k])} ${weights[k].toFixed(2)}×${candidate.values[k].toFixed(2)}=${candidate.parts[k].toFixed(2)}`);
  return L(`匹配分 ${Math.round(candidate.score * 100)} / 100 = (${parts.join(' + ')})×100`, `Match score ${Math.round(candidate.score * 100)} / 100 = (${parts.join(' + ')})×100`);
}

function responseBadge(response, winnerId) {
  if (response.id === winnerId) return `<span class="st acc">${esc(L(`接了 · ${response.replyMin} 分钟`, `Yes · ${response.replyMin} min`))}</span>`;
  if (response.outcome === 'accept') return `<span class="st ok">${esc(L('也想接，晚了一步', 'Also yes, a bit later'))}</span>`;
  if (response.outcome === 'silent') return `<span class="st no">${esc(L(`${response.replyMin} 分钟没回`, `No reply in ${response.replyMin} min`))}</span>`;
  return `<span class="st no">${esc(L('婉拒', 'Declined'))}</span>`;
}

function roundHtml(round, result) {
  const ringText = round.ringMin ? L(`步行 ${round.ringMin} 分钟圈内`, `within a ${round.ringMin}-min walk`) : L('全校范围', 'whole campus');
  const widened = round.widened ? L(' · 上一轮没人接，扩大范围', ' · nobody said yes, circle widened') : round.number > 1 ? L(' · 上一轮没人接，问下一批', ' · nobody said yes, next batch') : '';
  const rows = round.asked.map((candidate, i) => {
    const c = person(candidate.id);
    const response = round.responses[i];
    const probabilityTip = L(`模拟接单概率 ${pct(response.probability)}%：由他自己的接单率、空闲、路程、今天已帮几单、信用、跑腿费算出，再乘上今天心情（${response.mood.toFixed(2)}，种子决定）。`, `Simulated yes-chance ${pct(response.probability)}%: from their own accept rate, free time, walk, jobs done today, credit and fee, times today's mood (${response.mood.toFixed(2)}, from the seed).`);
    return `<div class="cand" data-cand="${c.id}">
      <span class="av">${mascotSvg(c.persona, { size: 40 })}</span>
      <div><div class="nm">#${candidate.rank} ${esc(T(c))}<small>${esc(T(state.world.personas[c.persona]))} · ${esc(placeName(c.building))}</small></div>
        <div class="why">${esc(T(candidate.reason))}</div>
        <div class="say" data-tip="${esc(probabilityTip)}">${esc(T(response.line))}</div></div>
      <div class="side"><span class="score" tabindex="0" data-tip="${esc(scoreTip(candidate, result.weights))}">${Math.round(candidate.score * 100)}</span>${responseBadge(response, round.winnerId)}</div>
    </div>`;
  }).join('');
  return `<div class="round${round.winnerId ? ' win' : ''}" data-round="${round.number}"><div class="rh"><b>${esc(L(`第 ${round.number} 轮 · 问 ${round.asked.length} 人`, `Round ${round.number} · asked ${round.asked.length}`))}</b><span>${esc(ringText + widened)}</span></div>${rows}</div>`;
}

function renderRounds(result) {
  const intro = L(`按匹配分从高到低，每轮最多问 ${result.perRound} 人；先在近处找，没人接再扩大。分数可点开看怎么算的。`, `Highest match score first, at most ${result.perRound} per round; nearby first, wider only if nobody says yes. Tap a score to see how it was worked out.`);
  $('#roundsCard').innerHTML = `<div class="ch"><h2>${esc(L('一轮一轮问了谁、为什么', 'Who was asked, round by round, and why'))}</h2></div><p class="hint" style="margin-bottom:12px">${esc(intro)}</p>
    ${result.rounds.length ? `<div class="rounds">${result.rounds.map((r) => roundHtml(r, result)).join('')}</div>` : `<p>${esc(L('没有可以问的人，所以一轮也没发。', 'Nobody to ask, so no round was sent.'))}</p>`}`;
}

function renderRanking(result) {
  const askedIn = {};
  for (const round of result.rounds) for (const c of round.asked) askedIn[c.id] = round.number;
  const rows = result.ranked.map((c) => `<tr><td class="n">${c.rank}</td><td>${esc(T(person(c.id)))}</td><td>${esc(T(c.reason))}</td><td class="n"><span class="score" tabindex="0" data-tip="${esc(scoreTip(c, result.weights))}">${Math.round(c.score * 100)}</span></td><td>${askedIn[c.id] ? esc(L(`第 ${askedIn[c.id]} 轮`, `round ${askedIn[c.id]}`)) : esc(L('没打扰', 'not bothered'))}</td></tr>`).join('');
  const excluded = result.excluded.map((e) => `<li><b>${esc(T(person(e.id)))}</b><span>${esc(T(e.reason))}</span></li>`).join('');
  $('#rankCard').innerHTML = `<details class="more" id="rankBox"><summary>${esc(L(`完整排名：${result.ranked.length} 人可问 · ${result.excluded.length} 人按规则不问`, `Full ranking: ${result.ranked.length} askable · ${result.excluded.length} skipped by rule`))}</summary>
    <div class="tablewrap rank"><table class="t"><thead><tr><th class="n">#</th><th>${esc(L('同学', 'Classmate'))}</th><th>${esc(L('排序理由', 'Why this rank'))}</th><th class="n">${esc(L('匹配分', 'Score'))}</th><th>${esc(L('问了吗', 'Asked?'))}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h3 style="margin-top:24px">${esc(L('按规则不问的人（问了也白问，还算打扰）', 'Skipped by rule (asking would only be a bother)'))}</h3><ul class="xlist">${excluded}</ul></details>`;
}

async function revealRounds() {
  const rounds = $$('#roundsCard .round');
  if (prefersReducedMotion()) return;
  for (const round of rounds) round.hidden = true;
  for (const round of rounds) {
    round.hidden = false;
    const cands = $$('.cand', round);
    cands.forEach((c) => c.classList.add('pending'));
    await new Promise((r) => setTimeout(r, REVEAL_MS));
    cands.forEach((c) => c.classList.remove('pending'));
    await new Promise((r) => setTimeout(r, REVEAL_MS / 2));
  }
}

function showResult(parsed, result, sources) {
  state.last = { parsed, result, sources };
  $('#emptyCard').hidden = true;
  for (const id of ['parsedCard', 'outcomeCard', 'roundsCard', 'rankCard']) $(`#${id}`).hidden = false;
  renderParsed(parsed, result.request, sources);
  renderOutcome(result);
  renderRounds(result);
  renderRanking(result);
}

function record(text, result) {
  state.session.push({ text: text.slice(0, 80), matched: result.matched, rounds: result.roundsUsed, maxAsked: result.maxAskedInARound, saved: result.messagesSaved });
  saveSession();
  renderTally();
}

function options() {
  return { requesterId: $('#requester').value, preset: state.preset, perRound: state.perRound, nowMin: toMinutes($('#clock').value), seed: $('#seed').value.trim() || undefined, useModel: !$('#rulesOnly').checked };
}

async function runText(text, { scroll = true } = {}) {
  const out = await postJSON('/api/ask', { text, ...options() });
  showResult(out.parsed, out.result, out.parsed.sources);
  record(out.parsed.text, out.result);
  if (scroll && innerWidth <= 1180) $('#parsedCard').scrollIntoView({ behavior: prefersReducedMotion() ? 'instant' : 'smooth', block: 'start' });
  await revealRounds();
  return out;
}

async function runRequest(request, label) {
  const out = await postJSON('/api/match', { request, ...options() });
  showResult(null, out.result, { category: 'said', pickup: 'said', dropoff: 'said', time: 'said', fee: 'said' });
  record(label, out.result);
  await revealRounds();
  return out;
}

function bindEvents() {
  $('#askForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#reqText').value.trim();
    if (!text) { toast(L('先写一句求助，或者点一条示例', 'Type a request first, or tap a sample'), true); $('#reqText').focus(); return; }
    busy($('#btnGo'), async () => {
      $('#btnGo').textContent = L('正在理解和派单…', 'Understanding and dispatching…');
      try { await runText(text); } catch (err) { toast(errMsg(err), true); } finally { $('#btnGo').textContent = L('派给最合适的豚豚', 'Find the best helpers'); }
    });
  });
  $('#reqText').addEventListener('input', () => { $('#reqCount').textContent = $('#reqText').value.length; });
  document.addEventListener('click', (e) => {
    const sample = e.target.closest('[data-sample]');
    if (sample) { $('#reqText').value = sample.dataset.sample; $('#reqCount').textContent = sample.dataset.sample.length; $('#askForm').requestSubmit(); return; }
    if (e.target.closest('#btnMoreSamples')) { state.sampleOffset = (state.sampleOffset + SAMPLES_SHOWN) % state.world.samples.length; renderSamples(); return; }
    const preset = e.target.closest('[data-preset]');
    if (preset) { state.preset = preset.dataset.preset; renderPresets(); return; }
    const per = e.target.closest('[data-per]');
    if (per) { state.perRound = Number(per.dataset.per); renderPerRound(); return; }
    const replay = e.target.closest('[data-replay]');
    if (replay) { const item = state.session[Number(replay.dataset.replay)]; $('#reqText').value = item.text; $('#askForm').requestSubmit(); return; }
    if (e.target.closest('#btnFix')) { const s = state.last.result.suggestion; busy(e.target.closest('button'), () => runRequest(s.request, `${L('按建议重发', 'Resent')}: ${T(s)}`).catch((err) => toast(errMsg(err), true))); return; }
    if (e.target.closest('#btnReDispatch')) { const req = readEditForm(); busy(e.target.closest('button'), () => runRequest(req, L('改过字段后重新派单', 'Re-dispatched after edit')).catch((err) => toast(errMsg(err), true))); }
  });
  $('#btnClear').addEventListener('click', () => { state.session = []; saveSession(); renderTally(); toast(L('本场记录已清空', 'Session cleared')); });
  $('#btnJudge').addEventListener('click', () => openJudge(app));
}

function rerenderForLanguage() {
  renderPresets(); renderPerRound(); renderRequesters(); renderSamples(); renderTally();
  if (state.last) showResult(state.last.parsed, state.last.result, state.last.sources);
}

async function main() {
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 36 });
  $('#emptyArt').innerHTML = mascotSvg('yuanqi', { size: 96 });
  initTips();
  try { state.world = await getJSON('/api/world'); } catch (err) { toast(errMsg(err), true); return; }
  initLang(rerenderForLanguage);
  rerenderForLanguage();
  bindEvents();
  initTour(app);
  applyLang();
  if (/[?&]judge/.test(location.search)) openJudge(app);
}

main();
