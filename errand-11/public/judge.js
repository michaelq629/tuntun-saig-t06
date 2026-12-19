import { $, esc, L, T, sheet, getJSON, postJSON, errMsg, toast, pct } from '/ui.js';
import { joinExternal } from '/extagent.js';

let app;
const STEPS = [
  { id: 's1', pts: 35, zh: '一句话到完成一单全流程跑通', en: 'One sentence to a finished errand, end to end',
    dz: '在你的手机里输入演示句子，然后自动去点每一部手机上的按钮：发单 → 同学的豚豚筛选、问主人 → 选人成交 → 出发/取到/送到 → 确认付款 → 互评。另一个按钮在服务器上随机跑 50 单。', de: 'Types the demo sentence on your phone, then really taps the buttons on every phone: post → screening and asking owners → deal → heading out / picked up / delivered → pay → rate. The other button runs 50 random errands on the server.',
    acts: [['run1', '演示这一步：自动跑完一单', 'Run: play one whole errand'], ['sim', '随机跑 50 单', 'Run 50 random errands']] },
  { id: 's2', pts: 20, zh: '每一步花钱、见面的决定都经过主人确认', en: 'Every spend or meet decision is confirmed by the owner',
    dz: '核对这个世界里每一次动钱和每一条需要授权的消息有没有主人签名；再让一只豚豚试着不经主人发单，看总线拒收。', de: 'Checks that every money move and every consent-carrying message in this world has an owner signature, then has a Tuntun try to post without its owner and shows the bus refusing it.',
    acts: [['consent', '演示这一步', 'Run this step']] },
  { id: 's3', pts: 20, zh: '消息格式文档清楚、别人能照着接', en: 'The message-format doc is clear enough to integrate from',
    dz: '① 往总线塞 6 种坏消息，看每一种被拒收的原因；② 浏览器扮演“别的团队”，只按协议文档生成密钥、注册一只外部豚豚、签名回消息，接进这个世界。', de: '① Push 6 kinds of bad message into the bus and show each refusal code. ② The browser plays an outside team: from the protocol doc alone it makes keys, registers an external Tuntun, signs its replies and joins this world.',
    acts: [['bad', '演示：塞坏消息', 'Run: push bad messages'], ['ext', '演示：现场接入外部豚豚', 'Run: plug in an outside Tuntun'], ['doc', '打开协议文档', 'Open the protocol doc']] },
  { id: 's4', pts: 15, zh: '对话自然、主人随时看得到进度', en: 'Natural conversation; the owner always sees progress',
    dz: '问你的豚豚一句“到哪了？”，看它按性格回答当前进度；列出这一单每一步主人收到的进度消息。', de: 'Asks your Tuntun "where is it?" and shows its in-character progress reply, plus every progress message the owner received for this errand.',
    acts: [['talk', '演示这一步', 'Run this step']] },
  { id: 's5', pts: 10, zh: '说明完整', en: 'Complete write-up',
    dz: '一页说明（含 5 张关键截图）、协议文档、GitHub README、自动测试报告。', de: 'One-page write-up (with 5 key screenshots), protocol doc, GitHub README, automated test report.',
    acts: [['docs', '演示这一步', 'Run this step']] },
];

function open(reopen) {
  const s = sheet(`<h2>${esc(L('验收清单', 'Acceptance checklist'))}</h2>
    <p class="hint">${esc(L('按 #11 的验收标准逐条现场证明。数字都是刚刚测出来的，不是写死的。', 'Proves each #11 rubric line live. Every number is measured just now, not typed in.'))}</p>
    <div id="jReport" class="hint" style="margin-top:8px"></div>
    <div class="steps">${STEPS.map((x) => `<div class="step" id="${x.id}"><div class="h"><b>${esc(T(x))}</b><span class="pts">${x.pts} ${esc(L('分', 'pts'))}</span></div><p>${esc(L(x.dz, x.de))}</p><div class="acts">${x.acts.map(([k, zh, en], i) => `<button class="btn${i === 0 ? ' pri' : ''}" data-j="${k}">${esc(L(zh, en))}</button>`).join('')}</div><div class="res" id="r-${x.id}">${reopen?.[x.id] || ''}</div></div>`).join('')}</div>`, { wide: true });
  s.el.addEventListener('click', (e) => { const b = e.target.closest('[data-j]'); if (b) run(b.dataset.j, b); });
  getJSON('/api/report').then((r) => { if (r && $('#jReport')) $('#jReport').textContent = L(`最近一次自动验收：${r.at?.slice(0, 16).replace('T', ' ')}，${r.passed}/${r.total} 项通过（详见“说明”页）。`, `Last automated acceptance run: ${r.at?.slice(0, 16).replace('T', ' ')}, ${r.passed}/${r.total} checks passed (see the write-up page).`); }).catch(() => {});
  return s;
}
const results = {};
const setRes = (id, html) => { results[id] = html; const el = $(`#r-${id}`); if (el) el.innerHTML = html; };
const spin = (t) => `<span class="spin"></span> ${esc(t)}`;
const ok = (b) => `<span class="${b ? 'pass' : 'failc'}">${b ? '✓' : '✗'}</span>`;

async function run(k, btn) {
  btn.disabled = true;
  try {
    if (k === 'run1') {
      $('.mask')?._close?.();
      toast(L('开始自动跑一单：看每部手机上的按钮被点', 'Playing one errand: watch the buttons get tapped'));
      const r = await app.autoplay({});
      const o = app.currentOrder();
      const a = await getJSON(`/api/world/${app.wid}/audit`);
      setRes('s1', `${ok(r.ok)} ${esc(L(`一句话 → ${o?.stage === 'rated' ? '完成并互评' : o?.stage}：用时 ${(r.ms / 1000).toFixed(1)} 秒（含动画），这一单 ${r.msgs} 条总线消息，${new Set(app.state.log.filter((m) => m.thread === o?.id && m.from.startsWith('tt:')).map((m) => m.from)).size} 个豚豚参与；格式合格 ${a.schema.ok}/${a.schema.total}。`, `Sentence → ${o?.stage === 'rated' ? 'done and rated' : o?.stage}: ${(r.ms / 1000).toFixed(1)} s (with animation), ${r.msgs} bus messages, ${new Set(app.state.log.filter((m) => m.thread === o?.id && m.from.startsWith('tt:')).map((m) => m.from)).size} Tuntuns involved; schema-valid ${a.schema.ok}/${a.schema.total}.`))}`);
      open(results);
    } else if (k === 'sim') {
      setRes('s1', spin(L('正在服务器上随机跑 50 单（每条消息都走 HTTP 总线）…', 'Running 50 random errands on the server (every message over the HTTP bus)…')));
      const r = await postJSON('/api/sim', { n: 50 });
      setRes('s1', simTable(r));
    } else if (k === 'consent') {
      setRes('s2', spin(L('正在核对…', 'Checking…')));
      const a = await getJSON(`/api/world/${app.wid}/audit`);
      const inj = await postJSON(`/api/world/${app.wid}/inject`, { kind: 'no_consent' });
      const rows = Object.entries(a.consent.byWhat).map(([w, [n, y]]) => `<tr><td>${esc(w)}</td><td class="n">${y}/${n}</td></tr>`).join('');
      setRes('s2', `${ok(a.consent.ok === a.consent.total)} ${esc(L(`这个世界里需要主人点头的步骤：${a.consent.ok}/${a.consent.total} 有有效的主人签名（${pct(a.consent.rate || 1)}）。`, `Steps that need the owner in this world: ${a.consent.ok}/${a.consent.total} carry a valid owner signature (${pct(a.consent.rate || 1)}).`))}
        ${rows ? `<table><tbody>${rows}</tbody></table>` : `<p>${esc(L('这个世界还没跑单，先点第 1 步。', 'No errands in this world yet; run step 1 first.'))}</p>`}
        <p style="margin-top:8px">${ok(inj.code === 'CONSENT_MISSING' || inj.code === 'NO_SAMPLE')} ${esc(inj.code === 'NO_SAMPLE' ? T(inj) : L(`让 赵子轩的豚豚 不经主人同意直接发任务卡 → 总线拒收：${inj.code}（${inj.detail}），没有投递给任何人。`, `Zhao Zixuan's Tuntun tries to post a card without its owner → refused: ${inj.code} (${inj.detail}); delivered to nobody.`))}</p>
        <p>${esc(L('另外担保网关自己也查一遍：没有主人签名的冻结/放款，账本直接拒绝（自动测试里有这一条）。', 'The escrow gateway checks again on its own: a freeze or release without an owner signature is refused (covered in the automated tests).'))}</p>`);
    } else if (k === 'bad') {
      setRes('s3', spin(L('正在往总线塞坏消息…', 'Pushing bad messages…')));
      const kinds = [['bad_json', '不是 JSON', 'Not JSON'], ['missing_field', '缺字段', 'Missing field'], ['over_cap', '跑腿费 80 超上限', 'Fee 80 over cap'], ['bad_signature', '签名被改', 'Tampered signature'], ['replay', '重放旧消息', 'Replayed message'], ['no_consent', '没有主人同意', 'No owner consent']];
      const out = [];
      for (const [kind, zh, en] of kinds) { const r = await postJSON(`/api/world/${app.wid}/inject`, { kind }); out.push(`<tr><td>${esc(L(zh, en))}</td><td>${r.code === 'NO_SAMPLE' ? esc(T(r)) : `${ok(!r.ok && !r.delivered)} <code>${esc(r.code)}</code>`}</td><td class="mono">${esc(String(r.detail || '').slice(0, 70))}</td></tr>`); }
      setRes('s3', `<table><thead><tr><th>${esc(L('坏消息', 'Bad message'))}</th><th>${esc(L('总线结果', 'Bus result'))}</th><th>${esc(L('原因', 'Reason'))}</th></tr></thead><tbody>${out.join('')}</tbody></table><p style="margin-top:8px">${esc(L('拒收的消息在“A2A 总线 → 拒收”里能看到；收件人一条都收不到。', 'Refused messages show under "A2A bus → Refused"; recipients never see them.'))} <a href="/protocol#errors">${esc(L('错误码表 →', 'Error codes →'))}</a></p>`);
    } else if (k === 'ext') {
      setRes('s3', spin(L('浏览器正在扮演别的团队：生成 P-384 密钥、注册外部豚豚…', 'The browser plays an outside team: making P-384 keys, registering…')));
      const r = await joinExternal(app.wid, (line) => setRes('s3', `<ol style="margin:0;padding-left:20px">${line.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`));
      toast(r.ok ? L('外部豚豚已接入：现在发一单，它会收到任务卡并按协议回复', 'Outside Tuntun joined: post an errand and it will reply by the protocol') : L('接入失败', 'Join failed'), !r.ok);
    } else if (k === 'doc') { location.href = '/protocol'; }
    else if (k === 'talk') {
      const o = app.currentOrder();
      if (!o) { setRes('s4', esc(L('先跑一单（第 1 步），再来问进度。', 'Run an errand first (step 1), then ask for progress.'))); return; }
      const n0 = app.state.log.length;
      await postJSON(`/api/world/${app.wid}/say`, { uid: 'c01', text: '到哪了？' });
      await new Promise((r) => setTimeout(r, 1200));
      const reply = app.state.log.slice(n0).find((m) => m.type === 'chat' && m.to === 'owner:c01');
      const prog = app.state.log.filter((m) => m.thread === o.id && m.to === 'owner:c01' && m.type === 'chat' && m.body.stage);
      const asks = app.state.log.filter((m) => m.thread === o.id && m.to === 'owner:c01' && m.type === 'confirm_request').length;
      setRes('s4', `<p>${esc(L('你：到哪了？', 'You: 到哪了? (where is it?)'))}</p><p><b>${esc(L('豚豚：', 'Tuntun: '))}</b>${esc(T(reply?.body.say) || L('（没收到回复）', '(no reply)'))}</p>
        <p style="margin-top:8px">${ok(prog.length > 0)} ${esc(L(`这一单你的手机共收到 ${prog.length} 条带进度的消息、${asks} 个要你拍板的问题；手机顶上的进度条和“这一单”的时间线随时可看。`, `Your phone got ${prog.length} progress messages and ${asks} decisions for this errand; the bar at the top of the phone and the timeline are always visible.`))}</p>
        <p>${esc(L('三种性格（沿用 #16）说同一件事：', 'The three personalities (from #16) saying the same thing:'))}</p><ul style="margin:4px 0;padding-left:20px">${personaLines().map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
    } else if (k === 'docs') {
      const r = await getJSON('/api/report').catch(() => null);
      setRes('s5', `<ul style="margin:0;padding-left:20px"><li><a href="/guide">${esc(L('一页说明 + 5 张关键截图', 'One-page write-up + 5 key screenshots'))}</a></li><li><a href="/protocol">${esc(L('协议文档（网页）', 'Protocol doc (page)'))}</a> · <a href="/PROTOCOL.md">PROTOCOL.md</a> · <a href="/a2a/v1/schemas">JSON Schema</a></li><li><a href="/admin">${esc(L('管理后台', 'Admin dashboard'))}</a></li></ul>
        ${r ? `<p style="margin-top:8px">${ok(r.passed === r.total)} ${esc(L(`自动验收 ${r.passed}/${r.total} 项通过（${r.at?.slice(0, 16).replace('T', ' ')}）。`, `Automated acceptance: ${r.passed}/${r.total} passed (${r.at?.slice(0, 16).replace('T', ' ')}).`))}</p>` : ''}`);
    }
  } catch (e) { const id = { run1: 's1', sim: 's1', consent: 's2', bad: 's3', ext: 's3', talk: 's4', docs: 's5' }[k]; setRes(id, `<span class="failc">✗</span> ${esc(errMsg(e))}`); }
  finally { btn.disabled = false; }
}

export function simTable(r) {
  const s = r.summary; const out = Object.entries(s.outcomes).map(([k, v]) => `${k} ${v}`).join(' · ');
  const adv = r.adversarial.map((a) => `<tr><td>${esc(T(a))}</td><td>${ok(a.pass)}</td></tr>`).join('');
  return `<table><tbody>
    <tr><td>${esc(L('跑了几单（随机同学、随机说法）', 'Errands run (random people and phrasing)'))}</td><td class="n">${s.n}</td></tr>
    <tr><td>${esc(L('找到人并送到、付款、互评', 'Matched, delivered, paid, rated'))}</td><td class="n">${s.done}/${s.n}（${pct(s.completion)}）</td></tr>
    <tr><td>${esc(L('其余结局（没人接 = 全额退款）', 'Other outcomes (no taker = full refund)'))}</td><td class="n">${esc(out)}</td></tr>
    <tr><td>${esc(L('一句话拆成任务卡，五个字段全对', 'Sentence → card, all 5 fields right'))}</td><td class="n">${pct(r.parse.allRight, 1)}</td></tr>
    <tr><td>${esc(L('花钱/见面步骤有主人签名', 'Spend/meet steps with owner signature'))}</td><td class="n">${r.consent.ok}/${r.consent.total}</td></tr>
    <tr><td>${esc(L('总线消息格式 + 签名合格', 'Bus messages valid (schema + signature)'))}</td><td class="n">${r.schema.ok}/${r.schema.total}</td></tr>
    <tr><td>${esc(L('账本对平（7 项对账）', 'Ledger balances (7 checks)'))}</td><td class="n">${ok(r.ledger.ok)}</td></tr>
    <tr><td>${esc(L('每单用时（中位 / 最长，服务器实际耗时）', 'Time per errand (median / max, real server time)'))}</td><td class="n">${(s.msMedian / 1000).toFixed(2)} s / ${(s.msMax / 1000).toFixed(2)} s</td></tr>
    <tr><td>${esc(L('每单校园时间（中位，走路+排队）', 'Campus time per errand (median, walking + queue)'))}</td><td class="n">${s.simMinMedian} ${esc(L('分钟', 'min'))}</td></tr>
  </tbody></table>
  <p style="margin-top:8px"><b>${esc(L('捣乱用例', 'Adversarial cases'))}</b></p><table><tbody>${adv}</tbody></table>
  <p class="cap" style="margin-top:8px">${esc(L(`发单时间按校园跑腿高峰抽样（午饭 45%、晚饭 35%、夜宵 20%，假设）；80% 从最近的店买，20% 指定远处的店。种子 ${r.seed}，总耗时 ${(r.ms / 1000).toFixed(1)} 秒。`, `Times sampled from campus errand peaks (lunch 45%, dinner 35%, late snack 20%, an assumption); 80% buy from the nearest shop, 20% name a far one. Seed ${r.seed}, total ${(r.ms / 1000).toFixed(1)} s.`))}</p>`;
}
function personaLines() {
  return [
    L('元气话痨：冲鸭！王可可出发了（11:41）！🐷', 'Bubbly: Let\'s go! Wang Keke is heading out (11:41)! 🐷'),
    L('高冷毒舌：行吧。王可可出发了（11:41）。', 'Cool: Fine. Wang Keke is heading out (11:41).'),
    L('温柔慢热：嗯…王可可出发了（11:41）呢 🌱', 'Gentle: Mm… Wang Keke is heading out (11:41) 🌱'),
  ];
}

export function initJudge(a) {
  app = a;
  $('#btnJudge').onclick = () => open(results);
  if (/[?&]judge/.test(location.search)) setTimeout(() => open(results), 400);
}
