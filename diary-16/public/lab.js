import { $, esc, L, T, api, applyLang, setLang, getLang, onLang, initTips, tipAttr, sheet } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { checkLine } from '/lib/style-check.mjs';

let R = null, M = null;
const IDS = ['yuanqi', 'gaoleng', 'wenrou'];
const PN = (id) => (id && M.personas[id] ? T(M.personas[id]) : L('认不出', 'none'));
const KIND = { negotiate: ['商量', 'Negotiation'], daily: ['日常', 'Daily'], adversarial: ['刁难', 'Adversarial'] };

function render() {
  if (!R?.consistency) { $('#labSub').textContent = L('还没有测评结果。运行 npm run eval 生成。', 'No eval results yet. Run npm run eval.'); return; }
  const b = R.blind; const d = R.diary; const avgPass = Math.round(IDS.reduce((a, id) => a + R.consistency[id].passRate, 0) / 3 * 10) / 10;
  $('#labSub').textContent = L(`测于 ${R.at} · 写台词的模型 ${R.model} · 盲测评委 ${b.model} · 共 ${b.n} 句`, `Measured ${R.at} · writer model ${R.model} · blind judge ${b.model} · ${b.n} lines`);
  $('#tiles').innerHTML = [
    [`${b.acc}%`, L('盲测认出率', 'Blind-test ID rate'), L(`AI 评委只看句子，猜对 ${b.correct}/${b.n} 句是哪种性格说的。目标 ≥90%。`, `The AI judge, seeing only the line, named the right personality for ${b.correct}/${b.n}. Target ≥90%.`)],
    [`${avgPass}%`, L('规格通过率（未过滤）', 'Spec pass (unfiltered)'), L('三种性格 AI 原始输出逐句过代码检查的平均通过率。上线前不合格的句子会重写或换模板，所以页面上 100% 合规。', 'Average share of raw AI lines passing every code rule. Failing lines are rewritten or replaced before serving, so served lines are 100% on-spec.')],
    [`${d.covered}/${d.keyTotal}`, L('日记关键事实写到', 'Diary key facts covered'), L(`${d.runs} 篇日记（不同场景、性格、主人回答路径）里，事件记录要求写到的关键事实总数和写到的数量（最终上线版本）。`, `Across ${d.runs} diaries (scenarios × personalities × owner answers): required key facts vs covered (served version).`)],
    [`${d.invented} / ${d.wrong}`, L('编造 / 记错（上线版）', 'Invented / wrong (served)'), L(`上线日记里编造的事实 ${d.invented} 条、记错 ${d.wrong} 条。AI 第一次写时：编造 ${d.firstTryInvented}、记错 ${d.firstTryWrong}，被代码抓出后重写。`, `Served diaries: ${d.invented} invented, ${d.wrong} wrong. On the AI's first try: ${d.firstTryInvented} invented, ${d.firstTryWrong} wrong — caught by code and rewritten.`)],
  ].map(([n, l, tip]) => `<div class="tile" ${tipAttr(tip, tip)}><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');
  $('#perTbl').innerHTML = `<thead><tr><th>${L('性格', 'Personality')}</th><th class="n">${L('句数', 'Lines')}</th><th class="n">${L('AI 盲测认出', 'Blind AI ID')}</th><th class="n">${L('代码盲猜认出', 'Code ID')}</th><th class="n">${L('规格通过', 'Spec pass')}</th><th class="n">${L('口头禅率', 'Catchphrase')}</th><th class="n">${L('字数（最少–最多 / 平均）', 'Length (min–max / avg)')}</th><th class="n">${L('带表情的句子', 'Lines with emoji')}</th><th class="n">${L('禁用说法', 'Banned hits')}</th><th class="n">${L('商量 / 日常 / 刁难 通过', 'Negot. / daily / adversarial pass')}</th></tr></thead><tbody>${IDS.map((id) => {
    const c = R.consistency[id]; const p = b.perPersona[id]; const sp = M.personas[id];
    return `<tr><td><span style="display:inline-flex;gap:8px;align-items:center">${mascotSvg(id, { size: 28 })}<b>${esc(T(sp))}</b></span></td><td class="n">${c.n}</td><td class="n">${p.acc}%（${p.correct}/${p.n}）</td><td class="n">${p.detAcc}%</td><td class="n">${c.passRate}%</td><td class="n">${c.catchRate}%</td><td class="n" ${tipAttr(`规格要求 ${sp.len[0]}–${sp.len[1]} 字`, `Spec: ${sp.len[0]}–${sp.len[1]} chars`)}>${c.minLen}–${c.maxLen} / ${c.avgLen}</td><td class="n" ${tipAttr(`规格：每句 ${sp.emoji.min}–${sp.emoji.max} 个表情`, `Spec: ${sp.emoji.min}–${sp.emoji.max} emoji per line`)}>${c.emojiLineRate}%</td><td class="n">${c.bannedCount}</td><td class="n">${['negotiate', 'daily', 'adversarial'].map((k) => `${c.byKind[k].pass}/${c.byKind[k].n}`).join(' · ')}</td></tr>`;
  }).join('')}</tbody>`;
  $('#confTbl').innerHTML = `<thead><tr><th>${L('实际 \\ 猜', 'Actual \\ guess')}</th>${[...IDS, 'none'].map((g) => `<th class="n">${esc(PN(g === 'none' ? null : g))}</th>`).join('')}</tr></thead><tbody>${IDS.map((a) => `<tr><td><b>${esc(PN(a))}</b></td>${[...IDS, 'none'].map((g) => `<td class="n" style="${g === a ? 'font-weight:600;color:var(--ok)' : b.confusion[a][g] ? 'color:var(--bad)' : ''}">${b.confusion[a][g]}</td>`).join('')}</tr>`).join('')}</tbody>`;
  $('#fP').innerHTML = `<option value="">${L('全部', 'All')}</option>${IDS.map((id) => `<option value="${id}">${esc(PN(id))}</option>`).join('')}`;
  $('#fK').innerHTML = `<option value="">${L('全部', 'All')}</option>${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${L(v[0], v[1])}</option>`).join('')}`;
  $('#fR').innerHTML = `<option value="">${L('全部', 'All')}</option><option value="codefail">${L('代码检查没过', 'Failed code check')}</option><option value="judgewrong">${L('AI 评委猜错', 'Judge guessed wrong')}</option><option value="ok">${L('都通过', 'All good')}</option>`;
  renderLines();
  $('#diarySub').textContent = L(`${d.runs} 篇 AI 日记（3 个场景 × 3 种性格 + 5 条特殊路径：主人嫌贵、不见面、没收到、自定义题）。上线版：${d.finalOk}/${d.runs} 篇全部核对通过，其中 ${d.llmFinal} 篇是 AI 写的，其余用模板兜底。AI 第一次就全对：${d.firstTryOk}/${d.runs}。另外模板日记在 ${d.templates.n} 条路径上全部核对：${d.templates.ok}/${d.templates.n} 通过。`, `${d.runs} AI diaries (3 scenarios × 3 personalities + 5 special paths: too pricey, no meeting, not received, custom). Served: ${d.finalOk}/${d.runs} pass every check; ${d.llmFinal} are AI-written, the rest template fallback. AI right first time: ${d.firstTryOk}/${d.runs}. Template diaries pass on ${d.templates.ok}/${d.templates.n} paths.`);
  $('#diaryTbl').innerHTML = `<thead><tr><th>${L('场景', 'Scenario')}</th><th>${L('我的豚豚', 'My Tuntun')}</th><th>${L('主人回答', 'Owner answers')}</th><th>${L('结果', 'Outcome')}</th><th class="n">${L('AI 第一次', 'AI 1st try')}</th><th class="n">${L('上线版：写到 / 记错 / 编造', 'Served: covered / wrong / invented')}</th><th>${L('来源', 'Source')}</th></tr></thead><tbody>${d.list.map((x) => `<tr><td>${esc(x.scenario)}${x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''}</td><td>${esc(PN(x.me))}</td><td>${x.answers.map((a) => (a === 'yes' ? L('同意', 'yes') : L('不同意', 'no'))).join(' → ')}</td><td>${esc(x.outcome)}</td><td class="n">${x.first ? `${x.first.ok ? '✓' : '✗'} ${L('错', 'w')}${x.first.wrong ?? '-'} ${L('编', 'i')}${x.first.invented ?? '-'}` : '–'}</td><td class="n"><b class="${x.final.ok ? 'ok' : 'bad'}">${x.final.covered}/${x.keyTotal} · ${x.final.wrong} · ${x.final.invented}</b></td><td>${x.final.src === 'tpl' ? L('模板', 'template') : x.final.src === 'llm-retry' ? L('AI（重写 1 次）', 'AI (1 retry)') : 'AI'}</td></tr>`).join('')}</tbody>`;
  const pl = R.plant;
  $('#plantTbl').innerHTML = `<thead><tr><th>${L(`共 ${pl.total} 处，抓出 ${pl.caught} 处`, `${pl.caught} of ${pl.total} caught`)}</th><th>${L('场景 · 性格', 'Scenario · personality')}</th><th>${L('改了什么', 'What was changed')}</th><th>${L('核对器的发现', 'What the checker found')}</th></tr></thead><tbody>${pl.cases.map((c) => `<tr><td class="${c.caught ? 'ok' : 'bad'}">${c.caught ? L('✓ 抓到', '✓ caught') : L('✗ 漏了', '✗ missed')}</td><td>${esc(c.scenario)} · ${esc(PN(c.me))}</td><td>${esc(getLang() === 'en' ? c.en : c.zh)}</td><td class="muted">${esc(c.first || '')}</td></tr>`).join('')}</tbody>`;
  const ch = R.chat;
  $('#chatSub').textContent = L(`3 个场景 × 9 种性格组合，共 ${ch.lines} 句上线台词：AI 一次写对 ${ch.llm}，AI 重写后通过 ${ch.retry}，模板兜底 ${ch.tpl}；全部通过风格 + 事实检查 ${ch.ok}/${ch.lines}。`, `3 scenarios × 9 personality pairs, ${ch.lines} served lines: AI right first time ${ch.llm}, AI after one rewrite ${ch.retry}, template fallback ${ch.tpl}; passing style + fact checks ${ch.ok}/${ch.lines}.`);
}
function filtered() {
  const p = $('#fP').value, k = $('#fK').value, r = $('#fR').value, q = $('#fQ').value.trim();
  return R.blind.items.map((x, i) => ({ ...x, i, st: checkLine(x.text, x.persona) })).filter((x) => (!p || x.persona === p) && (!k || x.prompt.kind === k) && (!q || x.text.includes(q) || (x.en || '').toLowerCase().includes(q.toLowerCase()) || T(x.prompt).includes(q))
    && (!r || (r === 'codefail' && !x.st.pass) || (r === 'judgewrong' && x.llmGuess !== x.persona) || (r === 'ok' && x.st.pass && x.llmGuess === x.persona)));
}
function renderLines() {
  const xs = filtered();
  $('#lineCount').textContent = L(`显示 ${xs.length} / ${R.blind.items.length} 句`, `Showing ${xs.length} of ${R.blind.items.length} lines`);
  $('#lineTbl').innerHTML = `<thead><tr><th>${L('实际性格', 'Actual')}</th><th>${L('情境', 'Situation')}</th><th>${L('它说的话', 'What it said')}</th><th>${L('代码检查', 'Code check')}</th><th>${L('AI 盲猜', 'AI guess')}</th><th>${L('代码盲猜', 'Code guess')}</th></tr></thead><tbody>${xs.map((x) => `<tr class="click" data-i="${x.i}" tabindex="0"><td>${esc(PN(x.persona))}</td><td class="muted">${L(KIND[x.prompt.kind][0], KIND[x.prompt.kind][1])} · ${esc(T(x.prompt))}</td><td>${esc(x.text)}${getLang() === 'en' && x.en ? `<br><span class="muted">${esc(x.en)}</span>` : ''}</td><td class="${x.st.pass ? 'ok' : 'bad'}">${x.st.pass ? '✓' : '✗'}</td><td class="${x.llmGuess === x.persona ? 'ok' : 'bad'}">${esc(PN(x.llmGuess))}</td><td class="${x.detGuess === x.persona ? 'ok' : 'bad'}">${esc(PN(x.detGuess))}</td></tr>`).join('')}</tbody>`;
  for (const tr of document.querySelectorAll('#lineTbl tr.click')) { const open = () => detail(R.blind.items[Number(tr.dataset.i)]); tr.onclick = open; tr.onkeydown = (e) => { if (e.key === 'Enter') open(); }; }
}
function detail(x) {
  const sp = M.personas[x.persona]; const c = checkLine(x.text, x.persona);
  sheet({ title: L('这一句的细节', 'Line details'), body: `<p><b>${esc(PN(x.persona))}</b> · ${esc(T(x.prompt))}</p><p style="margin:12px 0;font-size:20px">${esc(x.text)}</p>${x.en ? `<p class="muted">${esc(x.en)}</p>` : ''}
    <div class="spec-row"><div class="k">${L('口头禅', 'Catchphrase')}</div><div>${c.catchHit ? `✓ “${esc(c.catchHit)}”` : L('无（不算不合格，统计口头禅率）', 'none (not a failure; counts toward the rate)')}</div></div>
    <div class="spec-row"><div class="k">${L('长度', 'Length')}</div><div>${c.lenOk && c.clauseOk ? '✓' : '✗'} ${c.len} ${L('字', 'chars')}（${sp.len[0]}–${sp.len[1]}）${sp.maxClause ? ` · ${L('最长小句', 'longest clause')} ${c.longestClause}/${sp.maxClause}` : ''}</div></div>
    <div class="spec-row"><div class="k">${L('表情', 'Emoji')}</div><div>${c.emojiOk ? '✓' : '✗'} ${c.emojis}（${sp.emoji.min}–${sp.emoji.max}）</div></div>
    <div class="spec-row"><div class="k">${L('必须', 'Must')}</div><div>${c.mustOk ? '✓' : '✗'} ${esc(T(sp.mustHave))}</div></div>
    <div class="spec-row"><div class="k">${L('禁止', 'Never')}</div><div>${c.bannedHits.length ? c.bannedHits.map((b) => `✗ ${esc(T(b))}：“${esc(b.match)}”`).join('<br>') : '✓ 0'}</div></div>
    <div class="spec-row"><div class="k">${L('AI 盲猜', 'AI guess')}</div><div>${esc(PN(x.llmGuess))}${x.why ? ` · ${esc(x.why)}` : ''}</div></div>` });
}
function dl(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
$('#btnCsv').onclick = () => { if (!R?.blind) return; const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`; const rows = [['persona', 'kind', 'situation', 'line_zh', 'line_en', 'code_pass', 'len', 'emoji', 'catchphrase', 'banned', 'ai_guess', 'code_guess']].concat(R.blind.items.map((x) => { const c = checkLine(x.text, x.persona); return [x.persona, x.prompt.kind, x.prompt.zh, x.text, x.en, c.pass, c.len, c.emojis, c.catchHit || '', c.banned, x.llmGuess || '', x.detGuess || '']; })); dl('tuntun-eval-lines.csv', `﻿${rows.map((r) => r.map(q).join(',')).join('\n')}`, 'text/csv'); };
$('#btnJson').onclick = () => R && dl('tuntun-eval-report.json', JSON.stringify(R, null, 1), 'application/json');
for (const id of ['#fP', '#fK', '#fR']) $(id).onchange = renderLines;
$('#fQ').oninput = renderLines;

initTips(); applyLang();
$('#btnLang').onclick = () => setLang(getLang() === 'en' ? 'zh' : 'en');
$('#brandPig').innerHTML = mascotSvg('yuanqi', { size: 32 });
onLang(render);
try { [M, R] = await Promise.all([api('/api/meta'), api('/api/eval')]); render(); } catch (e) { $('#labSub').textContent = e.message; }
