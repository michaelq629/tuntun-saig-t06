import { $, esc, L, T, storeGet, storeSet, initLang, initTips, getJSON, postJSON, sheet, confirmDialog, toast, errMsg, busy, hm, hmIso, pct } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { simTable } from '/judge.js';

let W = null, META = null, AUD = null, LED = null, SIM = null, OVER = null, showAll = false;
const STN = { draft: ['任务卡待确认', 'Card to confirm'], matching: ['在找人', 'Finding'], accepting: ['等核对', 'Confirming'], deal: ['已成交', 'Deal'], heading_out: ['出发了', 'Heading out'], picked_up: ['已取到', 'Picked up'], on_the_way: ['在路上', 'On the way'], arrived: ['到楼下', 'Arrived'], delivered: ['已送到', 'Delivered'], paid: ['已付款', 'Paid'], rated: ['已完成', 'Done'], cancelled: ['已取消', 'Cancelled'] };
const CAT = { food: ['饭', 'food'], drink: ['饮料', 'drink'], parcel: ['快递', 'parcel'], shop: ['超市', 'shop'] };
const catList = (cats) => (cats || []).map((c) => L(...(CAT[c] || [c, c]))).join(L('、', ', '));
const stName = (s) => L(...(STN[s] || [s, s]));
const place = (id) => T(META.places[id]) || id;
const nm = (uid) => { const c = W.classmates.find((x) => x.id === uid); return c ? T(c) : uid; };

async function load() {
  META = await getJSON('/api/meta');
  const wid = storeGet('wid11');
  try { if (!wid) throw new Error('no world yet'); W = await getJSON(`/api/world/${wid}/state`); } catch { const r = await postJSON('/api/world'); storeSet('wid11', r.wid); W = await getJSON(`/api/world/${r.wid}/state`); }
  [AUD, LED, SIM, OVER] = await Promise.all([getJSON(`/api/world/${W.id}/audit`), getJSON(`/api/world/${W.id}/ledger`), getJSON('/api/sim/last'), getJSON('/api/admin/overview')]);
  render();
}
function tiles() {
  const os = W.orders; const done = os.filter((o) => o.stage === 'rated').length; const canc = os.filter((o) => o.stage === 'cancelled').length;
  const t = (v, zh, en, tz, te) => `<div class="tile"><div class="v" data-tip="${esc(L(tz, te))}">${esc(v)}</div><div class="l">${esc(L(zh, en))}</div></div>`;
  return [
    t(os.length, '互助单（这个世界）', 'Errands (this world)', '你在演示页发过的单数（含取消的）。', 'Errands posted on the demo page in this browser, including cancelled ones.'),
    t(os.length ? `${done}/${os.length}` : '—', '已完成并互评', 'Done and rated', '走到“双方互评”的单数 / 总单数。', 'Errands that reached mutual rating / all errands.'),
    t(`${AUD.consent.ok}/${AUD.consent.total}`, '主人签名覆盖', 'Owner-signed steps', '需要主人点头的步骤（冻结、改价、接单、成交、付款、评价）里带有效主人签名的。', 'Steps that need the owner (freeze, re-price, take, deal, pay, rate) carrying a valid owner signature.'),
    t(LED.reconcile.ok ? '✓' : '✗', '账本对平', 'Ledger balances', `从第一条流水重算的 ${LED.reconcile.checks.length} 项对账全部通过 = ✓。`, `All ${LED.reconcile.checks.length} reconciliation checks re-added from the first entry pass = ✓.`),
    t(W.log.length, '总线消息', 'Bus messages', '投递成功的签名消息条数。', 'Signed messages delivered.'),
    t(W.refused.length, '总线拒收', 'Refused by the bus', '格式、签名、重放、方向或主人授权不通过而被拒收的消息。', 'Messages refused for shape, signature, replay, direction or missing owner consent.'),
    t(canc, '取消 / 退款', 'Cancelled / refunded', '主人没同意发出、没人接或中途取消的单；冻结的跑腿费全部退回。', 'Not posted, no taker, or cancelled; every held fee went back.'),
    t(SIM ? pct(SIM.summary.completion) : '—', '最近压力测试完成率', 'Last stress-test completion', SIM ? `${SIM.summary.done}/${SIM.summary.n} 单找到人并送到；其余没人接已全额退款。` : '还没跑过，点下面的按钮。', SIM ? `${SIM.summary.done}/${SIM.summary.n} matched and delivered; the rest had no taker and were refunded.` : 'Not run yet; use the button below.'),
  ].join('');
}
function orderRows() {
  const f = $('#fStage').value;
  return W.orders.filter((o) => !f || (f === 'done' ? o.stage === 'rated' : f === 'cancelled' ? o.stage === 'cancelled' : !['rated', 'cancelled'].includes(o.stage))).sort((a, b) => b.t0 - a.t0);
}
function people() {
  const b = $('#fBld').value, p = $('#fPer').value;
  return W.classmates.filter((c) => (!b || c.building === b) && (!p || c.persona === p));
}
function liveRows() {
  const rows = [];
  for (const w of OVER?.worlds || []) for (const o of w.orders) rows.push({ ...o, duo: w.duo });
  rows.sort((a, b) => {
    const ap = !['rated', 'cancelled'].includes(a.stage);
    const bp = !['rated', 'cancelled'].includes(b.stage);
    if (ap !== bp) return ap ? -1 : 1;
    return (b.t0 || 0) - (a.t0 || 0);
  });
  return rows;
}
function renderLive() {
  const all = liveRows();
  const open = all.filter((o) => !['rated', 'cancelled'].includes(o.stage));
  const view = showAll || !open.length ? all : open;
  const who = (p) => (p ? esc(T(p)) : '—');
  $('#live').innerHTML = `<thead><tr><th>${L('要什么', 'What')}</th><th>${L('发单人', 'Requester')}</th><th>${L('跑腿人', 'Runner')}</th><th class="n">${L('跑腿费', 'Fee')}</th><th>${L('状态', 'State')}</th></tr></thead><tbody>${view.map((o) => `<tr><td>${esc(o.what || '')}</td><td>${who(o.requester)}</td><td>${who(o.runner)}</td><td class="n">¥${o.fee ?? '—'}</td><td><span class="st ${o.stage === 'rated' ? 'ok' : o.stage === 'cancelled' ? 'no' : 'wait'}">${esc(stName(o.stage))}</span></td></tr>`).join('') || `<tr><td colspan="5" class="muted">${esc(L('还没有单。首页选「我要带饭」。', 'No errands yet. Start one from the home page.'))}</td></tr>`}</tbody>`;
  const btn = $('#btnAll');
  if (btn) { btn.textContent = showAll ? L('只看进行中', 'In progress only') : L('看全部', 'See all'); btn.dataset.en = showAll ? 'In progress only' : 'See all'; btn.dataset.zh = showAll ? '只看进行中' : '看全部'; }
}
function render() {
  if (!W) return;
  renderLive();
  $('#tiles').innerHTML = tiles();
  const os = orderRows();
  $('#orders').innerHTML = `<thead><tr><th>${L('单号', 'Errand')}</th><th>${L('发单人', 'Requester')}</th><th>${L('要什么', 'What')}</th><th class="n">${L('跑腿费', 'Fee')}</th><th>${L('跑腿人', 'Runner')}</th><th>${L('状态', 'State')}</th><th class="n" data-tip="${esc(L('校园时间：从发单到这一单结束（或现在）。', 'Campus minutes from posting to the end (or now).'))}">${L('校园用时', 'Campus time')}</th></tr></thead><tbody>${os.map((o) => `<tr class="click" data-o="${esc(o.id)}" tabindex="0"><td class="mono">${esc(o.id.slice(-8))}</td><td>${esc(nm(o.requester))}</td><td>${esc(o.terms.what)}</td><td class="n">¥${o.terms.fee}</td><td>${o.deal ? esc(nm(o.deal.runner)) : '—'}</td><td><span class="st ${o.stage === 'rated' ? 'ok' : o.stage === 'cancelled' ? 'no' : 'wait'}">${esc(stName(o.stage))}</span></td><td class="n">${Math.round(((o.clock1 || o.clock) - (o.timeline[0]?.at || o.clock)) / 60e3)} ${L('分', 'min')}</td></tr>`).join('') || `<tr><td colspan="7" class="muted">${esc(L('还没有单。首页选「我要带饭」。', 'No errands yet. Start one from the home page.'))}</td></tr>`}</tbody>`;
  const bl = [...new Set(W.classmates.map((c) => c.building))].sort();
  if (!$('#fBld').options.length) {
    $('#fBld').innerHTML = `<option value="">${esc(L('全部楼栋', 'All dorms'))}</option>${bl.map((b) => `<option value="${b}">${esc(place(b))}</option>`).join('')}`;
    $('#fPer').innerHTML = `<option value="">${esc(L('全部性格', 'All personalities'))}</option>${Object.values(META.personas).map((p) => `<option value="${p.id}">${esc(T(p))}</option>`).join('')}`;
  }
  $('#people').innerHTML = `<thead><tr><th>${L('同学', 'Classmate')}</th><th>${L('楼栋', 'Dorm')}</th><th>${L('豚豚性格', 'Personality')}</th><th class="n" data-tip="${esc(L('主人设的最低跑腿费（元）。', 'Owner\'s minimum fee (¥).'))}">${L('最低价', 'Min fee')}</th><th class="n" data-tip="${esc(L('最多愿意走几分钟（自己楼 → 取货点 → 送达点）。', 'Max walking minutes (own dorm → pickup → drop-off).'))}">${L('最多走', 'Max walk')}</th><th>${L('有空', 'Free')}</th><th class="n" data-tip="${esc(L('演示余额：可用的钱（开学发 ¥100），不扣真钱。', 'Demo balance available (everyone starts with ¥100); no real money.'))}">${L('演示余额', 'Demo wallet')}</th><th class="n" data-tip="${esc(L('虚构的历史平均评分 / 帮过的单数。', 'Fictional past average rating / errands done.'))}">${L('信用', 'Rating')}</th></tr></thead><tbody>${people().map((c) => `<tr class="click" data-p="${c.id}" tabindex="0"><td><span style="display:inline-flex;align-items:center;gap:8px">${mascotSvg(c.persona, { size: 24 })}<b>${esc(T(c))}</b>${c.online ? '' : ` <span class="st no">${esc(L('不在线', 'offline'))}</span>`}${c.external ? ` <span class="st acc">${esc(L('外部接入', 'external'))}</span>` : ''}</span></td><td>${esc(place(c.building))}</td><td>${esc(T(META.personas[c.persona]))}</td><td class="n">¥${c.rules.minFee}</td><td class="n">${c.rules.maxWalk}</td><td>${esc(c.rules.free.map((f) => f.join('–')).join(', '))}</td><td class="n">${c.wallet ? `¥${(c.wallet.available / 100).toFixed(0)}` : '—'}</td><td class="n">${c.rating ?? '—'} / ${c.jobs ?? 0}</td></tr>`).join('')}</tbody>`;
  $('#simOut').innerHTML = SIM ? simTable(SIM) : esc(L('还没跑过。点“开始压力测试”。', 'Not run yet. Press "Run the stress test".'));
}
function openOrder(id) {
  const o = W.orders.find((x) => x.id === id); if (!o) return;
  sheet(`<h2>${esc(o.terms.what)} · ${esc(stName(o.stage))}</h2><p class="hint">“${esc(o.text)}”</p>
    <dl class="kv" style="margin-top:12px"><dt>${L('从 → 到', 'From → to')}</dt><dd>${esc(place(o.terms.pickup))} → ${esc(place(o.terms.dropoff))} ${esc(o.terms.spot)}</dd><dt>${L('几点前', 'By')}</dt><dd>${esc(hmIso(o.terms.deliver_by))}</dd><dt>${L('跑腿费', 'Fee')}</dt><dd>¥${o.terms.fee}</dd><dt>${L('担保流水', 'Escrow lines')}</dt><dd>${esc((o.escrow || []).map((e) => `${e.op} ¥${e.pts} ${e.ref}`).join(' · ') || '—')}</dd><dt>${L('发给', 'Sent to')}</dt><dd>${esc(o.contacted.map((c) => `${nm(c.uid)}(${c.status})`).join(L('、', ', ')))}</dd></dl>
    <ul class="tl">${o.timeline.map((x) => `<li><span>${hm(x.at)}</span><div>${esc(T(x))}</div></li>`).join('')}</ul>`, { wide: true });
}
function openPerson(id) {
  const c = W.classmates.find((x) => x.id === id); if (!c) return;
  const r = c.rules;
  sheet(`<h2>${esc(T(c))}</h2><p class="hint">${esc(T(c.tag))} · ${esc(T(c.trait))}</p>
    <dl class="kv" style="margin-top:12px"><dt>${L('住', 'Dorm')}</dt><dd>${esc(place(c.building))}</dd><dt>${L('豚豚性格', 'Personality')}</dt><dd>${esc(T(META.personas[c.persona]))}：${esc(T(META.personas[c.persona].tagline))}</dd>
    <dt>${L('最低跑腿费', 'Min fee')}</dt><dd>¥${r.minFee}${r.counter ? L(`（差 ≤¥${META.rules.counterGap} 时会问主人要不要加价接）`, ` (asks the owner to counter when ≤¥${META.rules.counterGap} short)`) : L('（不还价）', ' (never counters)')}</dd>
    <dt>${L('最多走', 'Max walk')}</dt><dd>${r.maxWalk} ${L('分钟', 'min')}</dd><dt>${L('每天最多', 'Per day')}</dt><dd>${r.perDay}（${L('今天', 'today')} ${r.doneToday}）</dd><dt>${L('接哪些', 'Takes')}</dt><dd>${esc(catList(r.cats))}</dd><dt>${L('有空', 'Free')}</dt><dd>${esc(r.free.map((f) => f.join('–')).join(', '))}</dd>
    <dt>${L('演示余额', 'Demo wallet')}</dt><dd>${c.wallet ? L(`可用 ¥${(c.wallet.available / 100).toFixed(0)}，冻结 ¥${(c.wallet.frozen / 100).toFixed(0)}，待收 ¥${(c.wallet.incoming / 100).toFixed(0)}`, `available ¥${(c.wallet.available / 100).toFixed(0)}, frozen ¥${(c.wallet.frozen / 100).toFixed(0)}, incoming ¥${(c.wallet.incoming / 100).toFixed(0)}`) : '—'}</dd></dl>
    `);
}
function csv(rows) { return rows.map((r) => r.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); }
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

function showDesk() {
  $('#gate').hidden = true;
  $('#desk').hidden = false;
  load().catch((e) => toast(errMsg(e), true));
}
async function boot() {
  initLang(() => { if (!W) return; $('#fBld').innerHTML = ''; render(); }); initTips();
  $('#logo').innerHTML = mascotSvg('wenrou', { size: 36, label: 'Tuntun' });
  $('#pinForm').onsubmit = (e) => {
    e.preventDefault();
    if ($('#pin').value.trim() === '2026') { sessionStorage.setItem('admin11', 'ok'); $('#pinErr').hidden = true; showDesk(); }
    else { $('#pinErr').hidden = false; $('#pinErr').textContent = L('PIN 不对', 'Wrong PIN'); }
  };
  if (sessionStorage.getItem('admin11') === 'ok') showDesk();
  document.addEventListener('click', (e) => { const o = e.target.closest('[data-o]'); if (o) openOrder(o.dataset.o); const p = e.target.closest('[data-p]'); if (p) openPerson(p.dataset.p); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const o = e.target.closest?.('[data-o]'); if (o) openOrder(o.dataset.o); const p = e.target.closest?.('[data-p]'); if (p) openPerson(p.dataset.p); } });
  $('#fStage').onchange = render; $('#fBld').onchange = render; $('#fPer').onchange = render;
  $('#csvOrders').onclick = () => download('errands.csv', csv([['id', 'requester', 'what', 'fee', 'pickup', 'dropoff', 'deadline', 'runner', 'state'], ...orderRows().map((o) => [o.id, nm(o.requester), o.terms.what, o.terms.fee, place(o.terms.pickup), place(o.terms.dropoff), hmIso(o.terms.deliver_by), o.deal ? nm(o.deal.runner) : '', stName(o.stage)])]));
  $('#csvPeople').onclick = () => download('classmates.csv', csv([['id', 'name', 'dorm', 'personality', 'min_fee', 'max_walk', 'per_day', 'free', 'balance_yuan'], ...people().map((c) => [c.id, T(c), place(c.building), T(META.personas[c.persona]), c.rules.minFee, c.rules.maxWalk, c.rules.perDay, c.rules.free.map((f) => f.join('-')).join(' '), c.wallet ? c.wallet.available / 100 : ''])]));
  $('#btnAll').onclick = () => { showAll = !showAll; renderLive(); };
  $('#btnSim').onclick = (e) => busy(e.currentTarget, async () => {
    const n = Number($('#simN').value);
    const ok = await confirmDialog({ title: L('开始压力测试？', 'Run the stress test?'), body: L(`将在服务器上跑 ${n} 单，大约要半分钟。`, `This runs ${n} errands on the server and takes about half a minute.`), ok: L('开始', 'Run') });
    if (!ok) return;
    $('#simOut').innerHTML = `<span class="spin"></span> ${esc(L('正在跑…', 'Running…'))}`;
    try { SIM = await postJSON('/api/sim', { n }); render(); toast(L('压力测试跑完了', 'Stress test finished')); }
    catch (err) { toast(errMsg(err), true); $('#simOut').textContent = ''; }
  });
}
boot();
