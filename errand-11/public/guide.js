import { $, esc, L, T, initLang, initTips, initShots, getJSON } from '/ui.js';
import { mascotSvg } from '/mascot.js';

let REP = null, META = null;
const SHOTS = [
  ['1-sentence', '① 一句话 → 任务卡：每个字段标了来源', '① One sentence → task card, each field labelled with its source'],
  ['2-screen', '② 附近同学的豚豚先按规则筛，再问主人', '② Nearby Tuntuns screen by rules first, then ask their owners'],
  ['3-deal', '③ 主人拍板选人；双方核对同一个条件指纹', '③ The owner picks; both sides check the same terms fingerprint'],
  ['4-done', '④ 送到 → 确认付款 → 互评，账本对平', '④ Delivered → pay → rate; the ledger balances'],
  ['5-protocol', '⑤ 协议文档：Schema、签名、完整示例、校验器', '⑤ Protocol doc: schemas, signing, full example, validator'],
];
function render() {
  const rows = REP?.rubric || [];
  $('#rubric').innerHTML = `<thead><tr><th>${L('验收标准', 'Rubric line')}</th><th class="n">${L('分', 'Pts')}</th><th>${L('实测', 'Measured')}</th><th>${L('结果', 'Result')}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(T(r.line))}</td><td class="n">${r.pts}</td><td>${esc(T(r.measured))}</td><td class="${r.pass ? 'pass' : 'failc'}">${r.pass ? '✓' : '✗'}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">${esc(L('还没有测试报告（运行 npm run accept 生成）。', 'No test report yet (run npm run accept).'))}</td></tr>`}</tbody>`;
  $('#repAt').textContent = REP ? L(`来自自动验收 tests/acceptance.mjs，${REP.at.slice(0, 16).replace('T', ' ')}，${REP.passed}/${REP.total} 项通过。`, `From the automated acceptance run tests/acceptance.mjs, ${REP.at.slice(0, 16).replace('T', ' ')}, ${REP.passed}/${REP.total} checks passed.`) : '';
  $('#shots').innerHTML = SHOTS.map(([f, zh, en]) => `<button data-zoom="/shots/${f}${document.documentElement.lang === 'en' ? '-en' : ''}.png" data-cap="${esc(L(zh, en))}"><img src="/shots/${f}${document.documentElement.lang === 'en' ? '-en' : ''}.png" alt="${esc(L(zh, en))}" loading="lazy"><span>${esc(L(zh, en))}</span></button>`).join('');
  $('#arch').innerHTML = archSvg();
  const r = META.rules;
  const A = [
    [`附近 = 在线、总路程（自己楼 → 取货点 → 送达点）≤ ${r.nearby.maxDetour} 分钟的同学，最多发 ${r.nearby.maxContacts} 位（假设：再远就不叫顺路）。`, `Nearby = online, total walk (own dorm → pickup → drop-off) ≤ ${r.nearby.maxDetour} min; at most ${r.nearby.maxContacts} people (assumption: farther isn't "on the way").`],
    [`步行 ${r.walk} 米/分钟，校园里沿路走（曼哈顿距离）。`, `Walking ${r.walk} m/min along paths (Manhattan distance).`],
    [`建议跑腿费 = ${r.fee.base} + ${r.fee.perMin} × 步行分钟，四舍五入，范围 ${r.fee.min}–${r.fee.max}；单笔上限 ${r.cap}（与 #13 一致）。`, `Suggested fee = ${r.fee.base} + ${r.fee.perMin} × walking minutes, rounded, within ${r.fee.min}–${r.fee.max}; cap ${r.cap} per errand (same as #13).`],
    ['排队：每家店有平均排队分钟，午饭 11:50–12:20、晚饭 17:30–18:00 高峰各多 4 分钟（假设：下课后半小时最挤）。', 'Queue: each shop has an average queue; +4 min at the 11:50–12:20 and 17:30–18:00 peaks (assumption: the half hour after class is busiest).'],
    [`跑腿费差 ≤ ${r.counterGap} 积分时，对方豚豚可以问主人“要不要加价接”。`, `If the fee is ≤ ${r.counterGap} points short, the other Tuntun may ask its owner whether to counter.`],
    ['报价排序：先比跑腿费，同价比谁先到，再比信用分，最后按编号。', 'Offer ranking: fee first, then earliest arrival, then rating, then id.'],
    [`压力测试的发单时间按校园跑腿高峰抽样：${r.peaks.map((p) => `${p.zh} ${Math.round(p.p * 100)}%`).join('、')}（假设）。`, `Stress-test times follow campus errand peaks: ${r.peaks.map((p) => `${p.en} ${Math.round(p.p * 100)}%`).join(', ')} (assumption).`],
  ];
  $('#assume').innerHTML = A.map(([zh, en]) => `<li>${esc(L(zh, en))}</li>`).join('');
}
function archSvg() {
  const box = (x, y, w, h, t1, t2, c = '#1d1d1f', bg = '#fff') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${bg}" stroke="${c}" stroke-width="1.4"/><text x="${x + w / 2}" y="${y + h / 2 - 2}" text-anchor="middle" font-size="13" font-weight="600" fill="#1d1d1f">${esc(t1)}</text><text x="${x + w / 2}" y="${y + h / 2 + 16}" text-anchor="middle" font-size="12" fill="#6e6e73">${esc(t2)}</text>`;
  const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#6e6e73" stroke-width="1.4" marker-end="url(#ah)"/>`;
  return `<svg viewBox="0 0 720 300" width="100%" style="min-width:600px;background:#fff;border-radius:16px" role="img" aria-label="${esc(L('架构图', 'Architecture'))}"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#6e6e73"/></marker></defs>
    ${box(16, 24, 150, 56, L('主人的手机 ×24', 'Owner phones ×24'), L('点按钮 = 签名同意', 'tap = signed consent'))}
    ${box(16, 120, 150, 56, L('豚豚智能体 ×24', 'Tuntun agents ×24'), L('各自状态 + 主人规则', 'own state + rules'))}
    ${box(16, 216, 150, 56, L('外部豚豚', 'Outside Tuntuns'), L('照协议文档接入', 'join from the doc'))}
    ${box(270, 96, 180, 104, L('A2A 总线（HTTP）', 'A2A bus (HTTP)'), L('格式·签名·防重放·授权', 'schema·sig·replay·consent'), '#c2255c', '#fdeef4')}
    ${box(554, 24, 150, 56, L('#13 担保账本', '#13 escrow ledger'), L('冻结/放款再查签名', 'checks consent again'))}
    ${box(554, 120, 150, 56, L('规则代码', 'Rule code'), L('筛选·定价·排序', 'screen·price·rank'))}
    ${box(554, 216, 150, 56, L('大模型 Grok', 'LLM (Grok)'), L('只负责听懂句子', 'only reads phrasing'))}
    ${arrow(166, 52, 270, 120)}${arrow(166, 148, 270, 148)}${arrow(166, 244, 270, 176)}${arrow(450, 120, 554, 56)}${arrow(450, 148, 554, 148)}${arrow(166, 160, 554, 236)}
  </svg>`;
}
async function boot() {
  initLang(render); initTips(); initShots();
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 36, label: 'Tuntun' });
  [REP, META] = await Promise.all([getJSON('/api/report').catch(() => null), getJSON('/api/meta')]);
  render();
}
boot();
