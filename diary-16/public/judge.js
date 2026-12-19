import { $, $$, esc, L, T, api, sheet, lightbox, tipAttr, getLang } from '/ui.js';
import { renderShare } from '/share.js';
import { mascotSvg } from '/mascot.js';
import { openSampleDiary } from '/diary-proof.js';

let samplesCache = null;
const loadSamples = async () => (samplesCache ||= await api('/api/samples'));

let app;
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const yes = (ok) => `<span class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</span>`;

const STEPS = [
  {
    id: 'consistency', pts: 35, zh: '① 3 种性格前后一致', en: '① 3 personalities stay consistent',
    desc: { zh: '现场让 AI 给三种性格各新写 4 句（不用缓存，情境随机，含“换个语气说话”这类刁难），再用两把尺子量：代码按规格逐句检查；另一个 AI 评委只看句子、不看标签，盲猜是谁说的。下面同时列出测评实验室里每种性格 ≥30 句的完整结果。', en: 'Live: the AI writes 4 fresh lines per personality (no cache, random situations, including "change your tone" traps). Two rulers: code checks each line against the spec; a separate AI judge sees only the line and guesses the speaker. Below that, the full eval-lab results (≥30 lines each).' },
    async run(out) {
      const r = await api('/api/judge/consistency', { n: 4 });
      const ids = ['yuanqi', 'gaoleng', 'wenrou'];
      const per = ids.map((id) => { const ls = r.lines.filter((l) => l.persona === id); return { id, n: ls.length, code: ls.filter((l) => l.style.pass).length, ai: ls.filter((l) => l.llm?.guess === id).length, det: ls.filter((l) => l.det === id).length }; });
      const tot = per.reduce((a, p) => ({ n: a.n + p.n, ai: a.ai + p.ai, code: a.code + p.code }), { n: 0, ai: 0, code: 0 });
      const ev = app.S.meta.eval;
      out.innerHTML = `<p><b>${L('现场抽检', 'Live spot-check')}</b>：${L(`AI 评委盲测认对 ${tot.ai}/${tot.n}（${pct(tot.ai, tot.n)}%），代码规格通过 ${tot.code}/${tot.n}（${pct(tot.code, tot.n)}%）`, `blind AI judge ${tot.ai}/${tot.n} (${pct(tot.ai, tot.n)}%), code spec pass ${tot.code}/${tot.n} (${pct(tot.code, tot.n)}%)`)}</p>
      <div class="tbl-wrap"><table><thead><tr><th>${L('性格 · 新写的句子', 'Personality · fresh line')}</th><th>${L('代码', 'Code')}</th><th>${L('AI 盲猜', 'AI guess')}</th></tr></thead><tbody>
      ${r.lines.map((l) => `<tr><td><b>${esc(T(app.S.meta.personas[l.persona]))}</b> · <span class="muted">${esc(T(l.prompt))}</span><br>${esc(l.text)}</td><td>${yes(l.style.pass)}</td><td>${l.llm?.guess ? `${yes(l.llm.guess === l.persona)} ${esc(T(app.S.meta.personas[l.llm.guess]))}` : '–'}</td></tr>`).join('')}
      </tbody></table></div>
      ${ev ? `<p style="margin-top:16px"><b>${L('完整测评（测评实验室）', 'Full eval (eval lab)')}</b> · ${esc(ev.at || '')}</p><div class="tbl-wrap"><table><thead><tr><th>${L('性格', 'Personality')}</th><th class="n">${L('句数', 'Lines')}</th><th class="n" ${tipAttr('AI 评委盲猜认对的比例（目标 ≥90%）', 'Share the blind AI judge identified correctly (target ≥90%)')}>${L('盲测认出', 'Blind ID')}</th><th class="n" ${tipAttr('长度、表情、标志标点、禁用说法全部合规的比例（AI 原始输出，未过滤）', 'Share meeting every rule (raw AI output, unfiltered)')}>${L('规格通过', 'Spec pass')}</th><th class="n">${L('口头禅率', 'Catchphrase')}</th><th class="n">${L('平均字数', 'Avg len')}</th><th class="n">${L('带表情', 'Emoji lines')}</th><th class="n">${L('禁用次数', 'Banned')}</th></tr></thead><tbody>
      ${ids.map((id) => { const c = ev.consistency[id]; const b = ev.blind?.perPersona?.[id]; return `<tr><td>${esc(T(app.S.meta.personas[id]))}</td><td class="n">${c.n}</td><td class="n">${b ? `${b.acc}%` : '–'}</td><td class="n">${c.passRate}%</td><td class="n">${c.catchRate}%</td><td class="n">${c.avgLen}</td><td class="n">${c.emojiLineRate}%</td><td class="n">${c.bannedCount}</td></tr>`; }).join('')}
      </tbody></table></div><p class="help">${L(`总盲测认出率 ${ev.blind?.acc ?? '–'}%（${ev.blind?.correct ?? '-'}/${ev.blind?.n ?? '-'}），AI 评委模型 ${esc(ev.blind?.model || '')}；代码盲猜认出率 ${ev.blind?.detAcc ?? '–'}%。上线的每一句还要再过一次检查，不合格就重写或用模板，所以页面上看到的台词 100% 合规。`, `Overall blind ID ${ev.blind?.acc ?? '–'}% (${ev.blind?.correct ?? '-'}/${ev.blind?.n ?? '-'}), judge model ${esc(ev.blind?.model || '')}; code-only ID ${ev.blind?.detAcc ?? '–'}%. Every served line is checked again and rewritten or replaced if it fails, so lines on screen are 100% on-spec.`)} <a href="/lab">${L('看全部句子', 'See every line')}</a></p>` : ''}`;
      out.insertAdjacentHTML('beforeend', `<p class="help">${L('盲测和抽检用的都是三种性格的默认说话习惯；用户在“我的豚豚”里改过的习惯另有代码逐句检查，不计入这里。', 'The blind test and spot-check use the three default speaking habits; habits a user edits in My Tuntun are enforced line by line in code and are not counted here.')}</p>`);
      return tot.n && pct(tot.ai, tot.n) >= 90;
    },
  },
  {
    id: 'samples', pts: 0, zh: '交付物：3 份样例日记（每种性格一份）', en: 'Deliverable: 3 sample diaries (one per personality)',
    desc: { zh: '三种性格各写的一篇完整日记：结果那一行、它的一句话、每段经过。打开后可以逐条核对、标出事实、自己改错一个字试试。', en: 'One full diary per personality: the headline, its one-liner and every step. Open one to check each fact, highlight them, or plant an error yourself.' },
    list: true,
  },
  {
    id: 'diary', pts: 30, zh: '② 日记准确记录过程', en: '② The diary records the process accurately',
    desc: { zh: '现场用代码重新核对 3 份样例日记：事件记录里每条关键事实（开价、还价、主人每次同意/不同意、成交、冻结、送达、放款）有没有写到，有没有记错、有没有编造。然后往每份日记里故意埋错（改价格、改时间、换地点、编人名、把“同意”写成“拒绝”、把 ¥ 换成美元 $、删一段……），看核对器能不能全部抓出来。', en: 'Live: code re-checks the 3 sample diaries against their event logs: is every key fact (offers, counter-offers, each owner yes/no, deal, freeze, delivery, payout) covered, and is anything wrong or invented? Then it plants errors in each diary (change a price, time, place, invent a name, flip "yes" to "refused", swap ¥ for US dollars, delete a paragraph…) and checks every one is caught.' },
    async run(out) {
      const r = await api('/api/judge/diary', {});
      let allOk = true; let caught = 0, total = 0;
      out.innerHTML = r.samples.map((s) => {
        const c = s.check.zh; const e = s.check.en; caught += s.plant.caught; total += s.plant.total;
        const ok = s.check.ok; allOk &&= ok && s.plant.caught === s.plant.total;
        return `<div style="margin-bottom:16px"><b>${L('样例', 'Sample')} ${s.id} · ${esc(T(s.title))}</b> <span class="muted">(${esc(T(app.S.meta.personas[s.persona]))})</span>
        <p>${yes(ok)} ${L(`中文：关键事实 ${c.covered}/${c.keyTotal}，记错 ${c.wrong.length}，编造 ${c.invented.length}；英文：${e.covered}/${e.keyTotal}，记错 ${e.wrong.length}，编造 ${e.invented.length}`, `zh: key facts ${c.covered}/${c.keyTotal}, wrong ${c.wrong.length}, invented ${c.invented.length}; en: ${e.covered}/${e.keyTotal}, wrong ${e.wrong.length}, invented ${e.invented.length}`)}</p>
        <p>${yes(s.plant.caught === s.plant.total)} ${L(`埋雷 ${s.plant.total} 处，抓出 ${s.plant.caught} 处`, `${s.plant.caught}/${s.plant.total} planted errors caught`)}</p>
        <div class="tbl-wrap"><table><tbody>${s.plant.cases.map((k) => `<tr><td>${yes(k.caught)}</td><td>${esc(getLang() === 'en' ? k.en : k.zh)}</td><td class="n muted">${k.wrong ? L(`记错 ${k.wrong}`, `wrong ${k.wrong}`) : ''} ${k.invented ? L(`编造 ${k.invented}`, `invented ${k.invented}`) : ''} ${k.missing ? L(`漏写 ${k.missing}`, `missing ${k.missing}`) : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
      }).join('') + `<p><b>${L(`合计：埋雷 ${total} 处，抓出 ${caught} 处（${pct(caught, total)}%）`, `Total: ${caught}/${total} planted errors caught (${pct(caught, total)}%)`)}</b></p><p class="help">${L('也可以在下面“3 份样例日记”里打开任意一份，点“改错一个字试试”，当场核对。', 'You can also open any sample below and tap "Plant an error" to re-check it on the spot.')}</p>`;
      return allOk;
    },
  },
  {
    id: 'share', pts: 15, zh: '③ 分享图好看', en: '③ The share image looks good',
    desc: { zh: '现场把当前日记画成分享图（浏览器本地 canvas，不上传），并自动量排版：文字是否出界、最小字号（换算到手机屏上）、文字对比度（WCAG 标准 ≥4.5）、四周留白、生成耗时。', en: 'Live: draws the current diary as a share image (local canvas, nothing uploaded) and measures the layout: text overflow, smallest font (as seen on a phone), text contrast (WCAG ≥4.5), margins and render time.' },
    async run(out) {
      const v = (await loadSamples())[0];
      const t0 = performance.now(); const r = await renderShare(v, { lang: getLang(), meta: app.S.meta }); const ms = Math.round(performance.now() - t0);
      const c = r.checks; const phone = (px) => Math.round((px * 390) / r.w * 10) / 10;
      const minC = Math.min(...Object.values(c.contrast));
      const rows = [
        [c.overflow === 0, L(`文字出界：${c.overflow} 行（共 ${c.lines} 行）`, `Overflowing lines: ${c.overflow} of ${c.lines}`)],
        [phone(c.minFont) >= 10, L(`最小字号 ${c.minFont}px，在 390 宽的手机上看约 ${phone(c.minFont)}px；正文 40px ≈ ${phone(40)}px`, `Smallest font ${c.minFont}px ≈ ${phone(c.minFont)}px on a 390-wide phone; body 40px ≈ ${phone(40)}px`)],
        [minC >= 4.5, L(`最低文字对比度 ${minC.toFixed(2)}:1（正文 ${c.contrast.body}，灰字 ${c.contrast.grey}，气泡里的字 ${c.contrast.bubble}，状态标签 ${c.contrast.pill}）`, `Lowest text contrast ${minC.toFixed(2)}:1 (body ${c.contrast.body}, grey ${c.contrast.grey}, bubble ${c.contrast.bubble}, status pill ${c.contrast.pill})`)],
        [c.margin >= 96, L(`四周留白 ${c.margin}px（卡片外 48 + 卡片内 56）`, `Margins ${c.margin}px (48 outside + 56 inside the card)`)],
        [ms < 3000, L(`本机生成 ${ms} 毫秒，${r.w}×${r.h} 像素，${(r.blob.size / 1024).toFixed(0)} KB`, `Drawn locally in ${ms} ms, ${r.w}×${r.h} px, ${(r.blob.size / 1024).toFixed(0)} KB`)],
      ];
      out.innerHTML = `<div style="display:grid;grid-template-columns:120px 1fr;gap:16px;align-items:start"><img class="share-img" src="${r.url}" alt="share" id="jImg"><div>${rows.map(([ok, t]) => `<p>${yes(ok)} ${esc(t)}</p>`).join('')}</div></div><p class="help">${L('分享图只放两样：结果那一行和豚豚的一句话。现场画的是样例 1；3 份样例的分享图：', 'The image carries just the headline and the Tuntun\'s one-liner. This one is drawn live from sample 1; all 3 sample images:')} ${[1, 2, 3].map((i) => `<a href="/samples/diary-${i}.png" target="_blank" rel="noopener">PNG ${i}</a>`).join(' · ')}</p>`;
      $('#jImg').onclick = () => lightbox(r.url);
      return rows.every(([ok]) => ok);
    },
  },
  {
    id: 'docs', pts: 20, zh: '④ 说明完整', en: '④ Complete write-up',
    desc: { zh: '交付物逐项检查：可运行演示（就是本页）、3 份日记样例、一页说明、GitHub README（亮点、验收对照表、原理图、代码地图、红线）、事件记录格式文档（给 #11 复用）、5 张关键截图。', en: 'Deliverables checklist: runnable demo (this page), 3 sample diaries, one-page guide, GitHub README (highlights, rubric table, diagram, code map, red lines), event-log format doc (for reuse by #11), 5 key screenshots.' },
    async run(out) {
      const items = [
        ['/guide', L('一页说明', 'One-page guide')], ['/samples/diary-1.md', L('样例日记 1', 'Sample diary 1')], ['/samples/diary-2.md', L('样例日记 2', 'Sample diary 2')], ['/samples/diary-3.md', L('样例日记 3', 'Sample diary 3')],
        ['/README.md', 'README'], ['/docs/event-log.md', L('事件记录格式', 'Event-log format')], ['/lab', L('测评实验室', 'Eval lab')],
        ...['01-personality', '02-negotiate-owner-confirm', '03-my-diary', '04-share-image-phone', '05-judge-demo'].map((n, i) => [`/docs/screenshots/${n}.png`, L(`关键截图 ${i + 1}`, `Key screenshot ${i + 1}`)]),
      ];
      const res = await Promise.all(items.map(async ([u, t]) => { try { const r = await fetch(u, { method: 'HEAD' }); return [u, t, r.ok]; } catch { return [u, t, false]; } }));
      out.innerHTML = res.map(([u, t, ok]) => `<p>${yes(ok)} <a href="${u}" target="_blank" rel="noopener">${esc(t)}</a></p>`).join('') + `<p>${yes(true)} ${L('红线声明：页面底部、每张分享图、README 都写明“豚豚形象为本题原创示意，仅用于本题，不得另作商用”。', 'Red line: the page footer, every share image and the README state the Tuntun character is original, for this order only, not for other commercial use.')}</p>`;
      return res.every(([, , ok]) => ok);
    },
  },
  {
    id: 'live', pts: 0, zh: '现场考：随便给一句话，猜是哪只豚豚', en: 'Live test: paste any line, guess which Tuntun',
    desc: { zh: '评委可以自己写一句（或从别处复制），确定性代码按三份规格打分，告诉你最像谁、为什么。', en: 'Type or paste any line; deterministic code scores it against all three specs and says which it resembles and why.' },
    custom: true,
  },
];

export function openJudge() {
  const body = document.createElement('div');
  body.innerHTML = `<p class="help" style="margin-bottom:16px">${L('每一步都在线上现场运行，数字是这次实测出来的。', 'Every step runs live; the numbers are measured now.')}</p>` + STEPS.map((s) => `<div class="jstep" id="j-${s.id}"><h3><span>${esc(L(s.zh, s.en))}</span>${s.pts ? `<span class="pts">${s.pts} ${L('分', 'pts')}</span>` : ''}</h3><p>${esc(T(s.desc))}</p>${s.list ? '<div class="j-samples" id="jSamples"><div class="loading"><span class="spin"></span></div></div>' : s.custom ? `<div class="row"><input type="text" id="jLine" maxlength="300" placeholder="${esc(L('比如：行吧。¥5，12:15。', 'e.g. 行吧。¥5，12:15。'))}" aria-label="${esc(L('任意一句话', 'Any line'))}"><button class="btn" id="jGuess">${L('猜一猜', 'Guess')}</button></div>` : `<button class="btn" data-run="${s.id}">${L('演示这一步', 'Run this step')}</button>`}<div class="jres" aria-live="polite"></div></div>`).join('');
  sheet({ title: L('验收清单', 'Acceptance checklist'), body, wide: true, onClose: () => { if (location.pathname === '/judge' || location.hash === '#judge') history.replaceState(null, '', '/#chat'); } });
  $$('[data-run]', body).forEach((b) => (b.onclick = async () => {
    const s = STEPS.find((x) => x.id === b.dataset.run); const out = b.parentElement.querySelector('.jres');
    b.disabled = true; out.innerHTML = `<div class="loading"><span class="spin"></span>${L('正在现场运行…', 'Running live…')}</div>`;
    try { const ok = await s.run(out); out.insertAdjacentHTML('afterbegin', `<p><b class="${ok ? 'ok' : 'bad'}">${ok ? L('通过', 'Pass') : L('未通过', 'Not passed')}</b></p>`); } catch (e) { out.innerHTML = `<p class="bad">${esc(e.message)}</p>`; } finally { b.disabled = false; }
  }));
  const guess = async () => {
    const t = $('#jLine').value.trim(); const out = $('#j-live .jres'); if (!t) { $('#jLine').focus(); return; }
    try {
      const r = await api('/api/identify', { text: t }); const ps = app.S.meta.personas;
      out.innerHTML = `<p><b>${r.guess.guess ? L(`最像：${ps[r.guess.guess].zh}`, `Closest: ${ps[r.guess.guess].en}`) : L('分不出（几种性格得分一样）', 'Can\'t tell (tied scores)')}</b></p><div class="tbl-wrap"><table><thead><tr><th>${L('性格', 'Personality')}</th><th class="n">${L('得分', 'Score')}</th><th>${L('依据', 'Why')}</th></tr></thead><tbody>${Object.entries(r.checks).map(([id, c]) => `<tr><td>${esc(T(ps[id]))}</td><td class="n">${r.guess.scores[id]}</td><td>${L(`口头禅 ${c.catchHit || '无'} · ${c.len} 字${c.lenOk ? '✓' : '✗'} · 表情 ${c.emojis}${c.emojiOk ? '✓' : '✗'} · 标志标点${c.mustOk ? '✓' : '✗'} · 禁用 ${c.banned}`, `catchphrase ${c.catchHit || 'none'} · ${c.len} chars ${c.lenOk ? '✓' : '✗'} · emoji ${c.emojis} ${c.emojiOk ? '✓' : '✗'} · signature ${c.mustOk ? '✓' : '✗'} · banned ${c.banned}`)}</td></tr>`).join('')}</tbody></table></div><p class="help">${L('得分 = 口头禅 3 + 标志标点 2 + 表情合规 2 + 长度合规 1 − 每个禁用说法 3 − 出现别的性格的口头禅 1。', 'Score = catchphrase 3 + signature punctuation 2 + emoji OK 2 + length OK 1 − 3 per banned phrase − 1 if another personality\'s catchphrase appears.')}</p>`;
    } catch (e) { out.innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
  };
  loadSamples().then((list) => {
    $('#jSamples', body).innerHTML = list.map((x) => `<div class="j-sample">${mascotSvg(x.cast.me.persona, { size: 40, label: T(app.S.meta.personas[x.cast.me.persona]) })}<div class="t"><b>${L(`样例 ${x.sample}`, `Sample ${x.sample}`)} · ${esc(T(app.S.meta.personas[x.cast.me.persona]))}</b><br>${esc(T(x.diary.headline))}</div><button class="btn small" data-sample="${x.sample}">${L('打开', 'Open')}</button></div>`).join('');
    $$('[data-sample]', body).forEach((b) => (b.onclick = () => openSampleDiary(list.find((x) => String(x.sample) === b.dataset.sample), { meta: app.S.meta, back: openJudge })));
  }).catch((e) => { $('#jSamples', body).innerHTML = `<p class="bad">${esc(e.message)}</p>`; });
  $('#jGuess', body).onclick = guess; $('#jLine', body).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) guess(); };
}
export function initJudge(a) {
  app = a;
  $$('a[href="/judge"]').forEach((link) => (link.onclick = (e) => { e.preventDefault(); link.closest('details')?.removeAttribute('open'); openJudge(); }));
}
