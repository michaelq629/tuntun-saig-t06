import { $, esc, L, T, initLang, initTips, getJSON, postJSON, errMsg, toast, sheet } from '/ui.js';
import { mascotSvg } from '/mascot.js';

const state = { world: null, batch: null, filters: { band: 'all', cat: 'all', outcome: 'all' } };
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const person = (id) => state.world.classmates.find((c) => c.id === id);
const place = (id) => (id ? T(state.world.places[id]) : '–');
const bandOf = (min) => state.world.dayShape.find((b) => min >= b.from && min < b.to);

function tile(value, label, tip) {
  return `<div class="tile" data-tip="${esc(tip)}"><div class="v">${esc(value)}</div><div class="l">${esc(label)}</div></div>`;
}

function renderTiles() {
  const s = state.batch.summary;
  $('#adminIntro').textContent = L(`${s.requests} 条模拟求助，按校园一天的节奏生成（午饭、晚饭高峰最多），随机种子 ${state.world.constants.BATCH_SEED}，可复现。`, `${s.requests} simulated requests shaped by the campus day (most at the lunch and dinner rushes), seed ${state.world.constants.BATCH_SEED}, reproducible.`);
  $('#tiles').innerHTML = [
    tile(String(s.avgRounds), L('平均第几轮有人接', 'Avg round of the yes'), L(`有人接的 ${s.matched} 条里，平均第几轮有人接。验收线 ≤ 3。`, `Across the ${s.matched} requests that got a yes: the average round of the yes. Rubric line ≤ 3.`)),
    tile(`${s.matched}/${s.requests}`, L('有人接', 'Got a yes'), L(`没人接的 ${s.unmatched} 条里，${s.noCandidates} 条那个时间没有一个合适的人（一条消息没发）。`, `Of the ${s.unmatched} without a yes, ${s.noCandidates} had nobody suitable at that time (no message sent).`)),
    tile(String(s.maxAskedInARound), L('单轮最多问几人', 'Most asked in a round'), L('所有求助的所有轮次里，一轮最多同时问了几个人。上限 3。', 'The most people asked in any one round across all requests. Cap: 3.')),
    tile(`${s.avgMessagesSent}`, L('平均每条发几条消息', 'Messages per request'), L(`群发每条要 ${s.broadcastPerRequest} 条；随便问 3 个（不筛不排）平均 ${s.naiveRandomThree.avgMessagesSent} 条。`, `Broadcasting sends ${s.broadcastPerRequest}; asking 3 at random (no filter, no ranking) averages ${s.naiveRandomThree.avgMessagesSent}.`)),
  ].join('');
}

function renderFilters() {
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  $('#fBand').innerHTML = opt('all', L('全部时段', 'All times'), state.filters.band) + state.world.dayShape.map((b, i) => opt(String(i), `${T(b.label)} ${hhmm(b.from)}–${hhmm(b.to)}`, state.filters.band)).join('');
  $('#fCat').innerHTML = opt('all', L('全部类别', 'All kinds'), state.filters.cat) + Object.entries(state.world.categories).map(([id, c]) => opt(id, T(c), state.filters.cat)).join('');
  $('#fOutcome').innerHTML = [['all', L('全部结果', 'All outcomes')], ['r1', L('第 1 轮有人接', 'Yes in round 1')], ['r2', L('第 2–3 轮有人接', 'Yes in round 2–3')], ['none', L('没人接', 'No taker')]].map(([v, label]) => opt(v, label, state.filters.outcome)).join('');
}

function filteredRows() {
  const { band, cat, outcome } = state.filters;
  return state.batch.rows.filter((r) => {
    if (band !== 'all' && state.world.dayShape.indexOf(bandOf(r.request.timeMin)) !== Number(band)) return false;
    if (cat !== 'all' && r.request.category !== cat) return false;
    if (outcome === 'r1' && !(r.matched && r.roundsUsed === 1)) return false;
    if (outcome === 'r2' && !(r.matched && r.roundsUsed > 1)) return false;
    if (outcome === 'none' && r.matched) return false;
    return true;
  });
}

function renderRequests() {
  const rows = filteredRows();
  const matched = rows.filter((r) => r.matched);
  const avg = matched.length ? (matched.reduce((s, r) => s + r.roundsUsed, 0) / matched.length).toFixed(2) : '–';
  $('#reqCount').textContent = L(`${rows.length} 条 · 有人接 ${matched.length} · 平均第 ${avg} 轮`, `${rows.length} shown · ${matched.length} got a yes · avg round ${avg}`);
  $('#reqTable').innerHTML = `<thead><tr><th>${esc(L('编号', 'ID'))}</th><th>${esc(L('时间', 'Time'))}</th><th>${esc(L('类别', 'Kind'))}</th><th>${esc(L('路线', 'Route'))}</th><th>${esc(L('求助人', 'Asked by'))}</th><th class="n">${esc(L('可问', 'Could ask'))}</th><th class="n">${esc(L('轮数', 'Rounds'))}</th><th class="n">${esc(L('发出', 'Sent'))}</th><th>${esc(L('谁接了', 'Who said yes'))}</th></tr></thead><tbody>${rows.map((r) => `<tr class="click" data-row="${r.id}" tabindex="0"><td>${r.id}</td><td>${hhmm(r.request.timeMin)}</td><td>${esc(T(state.world.categories[r.request.category]))}</td><td>${esc(r.request.pickup ? `${place(r.request.pickup)} → ${place(r.request.dropoff)}` : place(r.request.dropoff))}</td><td>${esc(T(person(r.requesterId)))}</td><td class="n">${r.pool}</td><td class="n">${r.roundsUsed}</td><td class="n">${r.messagesSent}</td><td>${r.winnerId ? esc(T(person(r.winnerId))) : `<span class="st no">${esc(L('没人接', 'No taker'))}</span>`}</td></tr>`).join('')}</tbody>`;
}

function renderPeople() {
  const stats = state.batch.perClassmate;
  const rows = state.world.classmates.map((c) => ({ c, s: stats[c.id] })).sort((a, b) => b.s.asked - a.s.asked);
  $('#peopleTable').innerHTML = `<thead><tr><th>${esc(L('同学', 'Classmate'))}</th><th>${esc(L('楼', 'Dorm'))}</th><th class="n">${esc(L('信用', 'Credit'))}</th><th class="n">${esc(L('可问', 'Could ask'))}</th><th class="n">${esc(L('被问', 'Asked'))}</th><th class="n">${esc(L('接到', 'Won'))}</th><th class="n">${esc(L('婉拒', 'Declined'))}</th><th class="n">${esc(L('没回', 'Silent'))}</th></tr></thead><tbody>${rows.map(({ c, s }) => `<tr class="click" data-person="${c.id}" tabindex="0"><td>${esc(T(c))}${c.online ? '' : ` <span class="st no">${esc(L('不在线', 'offline'))}</span>`}</td><td>${esc(place(c.building))}</td><td class="n">${c.credit}</td><td class="n">${s.eligible}</td><td class="n">${s.asked}</td><td class="n">${s.won}</td><td class="n">${s.declined + s.acceptedLate}</td><td class="n">${s.silent}</td></tr>`).join('')}</tbody>`;
}

function personSheet(id) {
  const c = person(id);
  const s = state.batch.perClassmate[id];
  const free = c.rules.free.map(([a, b]) => `${a}–${b}`).join('、');
  const cats = c.rules.cats.map((k) => T(state.world.categories[k])).join('、');
  sheet(`<div class="banner"><span class="av">${mascotSvg(c.persona, { size: 52 })}</span><div><h2>${esc(T(c))}</h2><p>${esc(T(c.tag))} · ${esc(T(state.world.personas[c.persona]))} · ${esc(place(c.building))}</p></div></div>
    <p class="hint" style="margin:12px 0">${esc(T(c.trait))}</p>
    <dl class="kv">
      <dt>${esc(L('有空的时间', 'Free'))}</dt><dd>${esc(free)}</dd>
      <dt>${esc(L('接哪些求助', 'Takes'))}</dt><dd>${esc(cats)}</dd>
      <dt>${esc(L('最远愿意走', 'Max walk'))}</dt><dd>${c.rules.maxWalk} ${esc(L('分钟', 'min'))}</dd>
      <dt>${esc(L('跑腿费底价', 'Fee floor'))}</dt><dd>¥${c.rules.minFee}</dd>
      <dt>${esc(L('每天最多帮', 'Daily limit'))}</dt><dd>${c.rules.perDay}（${esc(L(`今天已帮 ${c.rules.doneToday}`, `${c.rules.doneToday} done today`))}）</dd>
      <dt>${esc(L('近 30 天', 'Last 30 days'))}</dt><dd>${esc(L(`被问 ${c.asked30} 次，接了 ${c.accepted30} 次`, `asked ${c.asked30}×, said yes ${c.accepted30}×`))}</dd>
      <dt>${esc(L('信用分', 'Credit'))}</dt><dd>${c.credit}（${esc(L('来自 #14 互评信用规则，虚构', 'from the #14 credit rules, fictional'))}）</dd>
      <dt>${esc(L('这批模拟里', 'In this batch'))}</dt><dd>${esc(L(`可问 ${s.eligible} 次，真被问 ${s.asked} 次，接到 ${s.won} 单`, `could ask ${s.eligible}×, asked ${s.asked}×, won ${s.won}`))}</dd>
    </dl>`);
}

async function requestSheet(id) {
  const row = state.batch.rows.find((r) => r.id === id);
  try {
    const out = await postJSON('/api/match', { request: row.request, requesterId: row.requesterId, seed: id });
    const r = out.result;
    const rounds = r.rounds.map((round) => `<div class="round${round.winnerId ? ' win' : ''}"><div class="rh"><b>${esc(L(`第 ${round.number} 轮 · 问 ${round.asked.length} 人`, `Round ${round.number} · asked ${round.asked.length}`))}</b></div>${round.asked.map((c, i) => `<div class="cand"><span class="av">${mascotSvg(person(c.id).persona, { size: 40 })}</span><div><div class="nm">#${c.rank} ${esc(T(person(c.id)))}</div><div class="why">${esc(T(c.reason))}</div><div class="say">${esc(T(round.responses[i].line))}</div></div><div class="side"><span class="score">${Math.round(c.score * 100)}</span></div></div>`).join('')}</div>`).join('');
    sheet(`<h2>${esc(id)} · ${esc(T(r.summary))}</h2><p class="hint" style="margin-bottom:12px">${esc(L(`求助人：${T(person(row.requesterId))} · 可问 ${r.ranked.length} 人 · 按规则不问 ${r.excluded.length} 人`, `Asked by ${T(person(row.requesterId))} · ${r.ranked.length} askable · ${r.excluded.length} skipped by rule`))}</p><div class="rounds">${rounds || `<p>${esc(L('那个时间没有合适的人，一条没发。', 'Nobody suitable at that time; nothing sent.'))}</p>`}</div>${r.suggestion ? `<p class="notice">${esc(T(r.suggestion))}</p>` : ''}`, { wide: true });
  } catch (err) { toast(errMsg(err), true); }
}

function csv(rows) {
  return '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
}

function download(name, text) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(L(`已导出 ${name}`, `Exported ${name}`));
}

function exportRequests() {
  const head = [L('编号', 'ID'), L('时间', 'Time'), L('类别', 'Kind'), L('取', 'Pick up'), L('送到', 'Deliver to'), L('求助人', 'Asked by'), L('可问', 'Could ask'), L('轮数', 'Rounds'), L('发出', 'Sent'), L('谁接了', 'Who said yes')];
  download('match15-requests.csv', csv([head, ...filteredRows().map((r) => [r.id, hhmm(r.request.timeMin), T(state.world.categories[r.request.category]), place(r.request.pickup), place(r.request.dropoff), T(person(r.requesterId)), r.pool, r.roundsUsed, r.messagesSent, r.winnerId ? T(person(r.winnerId)) : ''])]));
}

function exportPeople() {
  const head = [L('同学', 'Classmate'), L('楼', 'Dorm'), L('信用', 'Credit'), L('可问', 'Could ask'), L('被问', 'Asked'), L('接到', 'Won'), L('婉拒', 'Declined'), L('没回', 'Silent')];
  download('match15-classmates.csv', csv([head, ...state.world.classmates.map((c) => { const s = state.batch.perClassmate[c.id]; return [T(c), place(c.building), c.credit, s.eligible, s.asked, s.won, s.declined + s.acceptedLate, s.silent]; })]));
}

function renderAll() { renderTiles(); renderFilters(); renderRequests(); renderPeople(); }

async function main() {
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 36 });
  initTips();
  try { [state.world, state.batch] = await Promise.all([getJSON('/api/world'), getJSON('/api/batch')]); } catch (err) { toast(errMsg(err), true); return; }
  initLang(renderAll);
  renderAll();
  for (const [sel, key] of [['#fBand', 'band'], ['#fCat', 'cat'], ['#fOutcome', 'outcome']]) $(sel).addEventListener('change', (e) => { state.filters[key] = e.target.value; renderRequests(); });
  $('#btnCsvReq').addEventListener('click', exportRequests);
  $('#btnCsvPeople').addEventListener('click', exportPeople);
  const open = (e) => {
    const row = e.target.closest('[data-row]');
    const who = e.target.closest('[data-person]');
    if (row) requestSheet(row.dataset.row); else if (who) personSheet(who.dataset.person);
  };
  document.addEventListener('click', open);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
}

main();
