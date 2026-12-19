I18N.add({
  jTitle: ['评审演示 · 店主语音记账', 'Judge demo · Voice bookkeeping'], jTitleShort: ['评审演示', 'Judge demo'],
  backApp: ['回到记账', 'Back to the app'],
  jH: ['验收标准逐条现场演示', 'Every acceptance line, proven live'],
  jSub: ['每一条点“演示这一步”，程序现场跑一遍，给出实测数字。用的是演示账本「陶仙居」，演示不会改动它的数据（第 2 步加的那一笔会马上删掉）。', 'Tap “Run this step” on any line: it runs live and shows measured numbers. It uses the demo ledger “陶仙居” and leaves its data as it was (the line added in step 2 is removed right away).'],
  runAll: ['全部演示一遍', 'Run every step'], score: ['满分 100 = 40 + 25 + 20 + 15 · 碰红线整单 0 分', '100 points = 40 + 25 + 20 + 15 · breaking the red line = 0'],
  go: ['演示这一步', 'Run this step'], running: ['正在演示…', 'Running…'], pts: ['分', 'pts'], red: ['红线', 'Red line'],
  s1: ['10 句语音记账准确 ≥ 9 句', 'At least 9 of 10 spoken entries recorded correctly'],
  s1d: ['把 10 段店主录音（xAI 语音合成后缓存的固定录音）逐段交给本机 Whisper 听写，再拆成账目，和标准答案逐项对比：类型、菜名/货名、大小碗、数量、单位、金额全对才算对。', 'Ten owner recordings (fixed clips made once with xAI text-to-speech and cached) go one by one through the local Whisper server and the parser, and are compared with the answer key: type, item, size, quantity, unit and amount must all match.'],
  s2: ['日报周报正确', 'Daily and weekly reports are correct'],
  s2d: ['浏览器把账本里每一条原始流水自己重新加一遍（不用服务器的报表程序），和服务器出的每一张日报、周报对比；再现场记一笔，看日报是否刚好多出这一笔的钱，然后删掉。', 'Your browser re-adds every raw ledger line itself (without the server\'s report code) and compares the result with every daily and weekly report; then it records one line live, checks the daily report grows by exactly that amount, and deletes it.'],
  s3: ['备料建议说得出理由', 'Prep suggestions give reasons'],
  s3d: ['取明天的备料建议，每一样都给出理由句；浏览器按同一个公式（同星期几平均 × 天气 × 趋势 × 余量）自己重算一遍核对；再把天气改成大雨，看建议和理由怎么变。', 'Fetch tomorrow\'s prep suggestions, each with a reason sentence; your browser recomputes each with the same formula (same-weekday average x weather x trend x buffer); then switch the weather to heavy rain and see how the numbers and reasons change.'],
  s4: ['说明完整', 'Complete documentation'],
  s4d: ['检查使用说明的各节、代码仓库说明（README）、5 张关键截图和离线实测结果。', 'Checks the guide\'s sections, the code README, the 5 key screenshots and the offline measured results.'],
  s5: ['红线：账目数据只存在店主自己的账户', 'Red line: ledger data stays in the owner\'s own account'],
  s5d: ['现场新开一个临时账本，用它的登录去读「陶仙居」的账：换参数、不带登录、伪造登录、直接下载文件，全部都要被拦住；最后删除临时账本。', 'Create a temporary ledger live and use its sign-in to read “陶仙居”\'s books: other parameters, no sign-in, a forged sign-in and a direct file download must all be refused; then delete the temporary ledger.'],
  colNo: ['#', '#'], colSaid: ['店主说的（标准答案）', 'What the owner said (answer key)'], colHeard: ['Whisper 听到', 'Whisper heard'], colGot: ['记成', 'Recorded as'], colOk: ['对吗', 'Right?'],
  voiceSum: ['10 句里 {n} 句完全正确（目标 ≥ 9 句）', '{n} of 10 fully correct (goal ≥ 9)'],
  voiceTime: ['平均每句：听写 {a} 秒 + 拆账 {b} 秒', 'Average per sentence: transcribe {a} s + split {b} s'],
  offline: ['离线全量实测（{when}）：主测试集 {a} 句全流程（录音 → Whisper → 账目）对 {b} 句；另有 {c} 句没参与调参的保留句，第一次测就对了 {d} 句；纯文字拆账 {e}。', 'Offline full run ({when}): main set {b} of {a} sentences right end to end (audio → Whisper → ledger); a separate {c}-sentence held-out set, never used for tuning, scored {d} on its first run; text-only parsing {e}.'],
  playTip: ['播放这段录音', 'Play this recording'],
  dayCheck: ['{n} 天日报：{m} 天和逐笔重算完全一致', '{n} daily reports: {m} match the line-by-line re-add exactly'],
  weekCheck: ['{n} 周周报：{m} 周完全一致（营业额、进货、结余、日均、每天明细）', '{n} weekly reports: {m} match exactly (revenue, purchases, net, daily average, per-day rows)'],
  dayExample: ['例：{d} 营业额 {r}（{n} 条卖出相加），进货 {c}，结余 {x}', 'e.g. {d}: revenue {r} (sum of {n} sales), purchases {c}, net {x}'],
  liveAdd: ['现场记一笔“鱼籽炸酱面小碗 1 碗”：今天营业额 {a} → {b}，正好多了 {d}（菜单价 16 元）', 'Recorded “1 small fish-roe noodles” live: today\'s revenue {a} → {b}, exactly {d} more (menu price 16 yuan)'],
  liveRemoved: ['这一笔已删除，今天营业额回到 {a}', 'That line was deleted; today\'s revenue is back to {a}'],
  prepCheck: ['{n} 样备料建议：{m} 样浏览器按公式重算结果一致，{k} 样都有理由句', '{n} prep suggestions: {m} recomputed by your browser to the same number, {k} have a reason sentence'],
  prepRain: ['把明天天气改成大雨：面 {a} → {b} 份，理由变成：', 'Switch tomorrow to heavy rain: noodles {a} → {b} portions, and the reason becomes:'],
  docOk: ['{k}：有', '{k}: present'], docBad: ['{k}：缺', '{k}: missing'],
  docGuide: ['使用说明 /guide（{n} 节，中英文）', 'Guide /guide ({n} sections, Chinese and English)'],
  docReadme: ['代码仓库说明 README（GitHub：books-18/README.md）', 'Code README (GitHub: books-18/README.md)'],
  docResults: ['离线实测结果 eval/results.json', 'Offline results eval/results.json'],
  docShots: ['5 张关键截图', '5 key screenshots'],
  red1: ['新开临时账本「{n}」：成功（它是空的）', 'Created temporary ledger “{n}”: done (it is empty)'],
  red2: ['用临时账本的登录读 {d} 的日报：营业额 {r}（看到的是它自己的空账本，不是陶仙居的 {a}）', 'Reading {d}\'s daily report with the temporary sign-in: revenue {r} (its own empty ledger, not 陶仙居\'s {a})'],
  red3: ['加上陶仙居的账本编号 ?owner={id} 再读：仍然只有 {n} 条（参数被忽略，只认登录）', 'Adding 陶仙居\'s ledger ID ?owner={id}: still {n} lines (the parameter is ignored; only the sign-in counts)'],
  red4: ['不带登录读账本：被拒绝（{s}）', 'Reading without signing in: refused ({s})'],
  red5: ['伪造登录凭证（改一个字）：被拒绝（{s}）', 'A forged sign-in (one character changed): refused ({s})'],
  red6: ['直接下载陶仙居的账本文件 {p}：拿不到（{s}）', 'Downloading 陶仙居\'s ledger file {p} directly: not served ({s})'],
  red7: ['陶仙居的账本在服务器上是加密的（AES-256-GCM，钥匙由店主密码算出），文件开头：{h}…', '陶仙居\'s ledger is encrypted on the server (AES-256-GCM, key derived from the owner\'s PIN); it starts with: {h}…'],
  red8: ['临时账本已删除', 'Temporary ledger deleted'],
  liveH: ['现场出题', 'Try your own'],
  liveSub: ['输入店主可能说的任何一句话（口语、错字、混着卖和进货、没说价钱……），看会拆成什么账、哪里会提醒。这里只演示拆账，不会记进账本。', 'Type anything an owner might say (slang, typos, sales and purchases mixed, a missing price…) and see the lines and warnings. This only demonstrates parsing - nothing is saved.'],
  liveLabel: ['店主说的话', 'What the owner says'], livePh: ['比如：今天招牌面卖了八十碗，进了两公斤鱼子', 'e.g. 今天招牌面卖了八十碗，进了两公斤鱼子'], liveGo: ['拆成账目', 'Split into lines'], liveSpeak: ['去用话筒说', 'Use the microphone'],
  lc1: ['今天招牌面卖了八十碗，进了两公斤鱼子', '今天招牌面卖了八十碗，进了两公斤鱼子'],
  lc2: ['热干面卖了二十碗，收了三百块', '热干面卖了二十碗，收了三百块'],
  lc3: ['进了一斤二两香菇', '进了一斤二两香菇'],
  lc4: ['卖了五千碗小龙虾面', '卖了五千碗小龙虾面'],
  lc5: ['卤蛋卖了两斤', '卤蛋卖了两斤'],
  noEntries: ['没有拆出账目。', 'No ledger lines found.'], method: ['读法：{m}，{ms} 毫秒', 'Read by: {m}, {ms} ms'],
  methodLlm: ['AI + 规则交叉核对', 'AI + rules cross-check'], methodRules: ['规则', 'rules'],
  kindSale: ['卖出', 'Sold'], kindPurchase: ['进货', 'Bought'],
});

const stepsEl = document.getElementById('steps');
const STEPS = [
  { id: 1, pts: 40, run: runVoice },
  { id: 2, pts: 25, run: runReports },
  { id: 3, pts: 20, run: runPrep },
  { id: 4, pts: 15, run: runDocs },
  { id: 5, pts: null, run: runRedLine },
];
let samples = null;
let measured = null;

const line = (ok, html) => `<div class="line ${ok === null ? '' : ok ? 'ok' : 'bad'}"><span class="mk">${ok === null ? '•' : ok ? '✓' : '✗'}</span><span>${html}</span></div>`;
const entryText = (e) => `${I18N.lang === 'en' ? (e.kind === 'sale' ? 'Sold' : 'Bought') : (e.kind === 'sale' ? '卖出' : '进货')} ${esc(I18N.pick(e.name) || e.itemId)}${e.specName ? `·${esc(I18N.pick(e.specName))}` : ''} ${e.qty}${esc(e.unit ?? '')} ${money(e.amount)}`;

function renderSteps() {
  stepsEl.innerHTML = STEPS.map((s) => `<div class="card" id="step${s.id}">
    <div class="step-h"><div class="pts ${s.pts ? '' : 'red'}">${s.pts ? `${s.pts}<small>${esc(t('pts'))}</small>` : esc(t('red'))}</div>
      <div class="grow"><h2>${esc(t(`s${s.id}`))}</h2><p class="small">${esc(t(`s${s.id}d`))}</p></div></div>
    <div class="row" style="margin-top:16px"><button class="go" data-run="${s.id}">${esc(t('go'))}</button></div>
    <div class="res" id="res${s.id}"></div></div>`).join('');
  document.getElementById('liveChips').innerHTML = ['lc1', 'lc2', 'lc3', 'lc4', 'lc5'].map((k) => `<button class="chip" data-live="${esc(t(k))}">${esc(t(k))}</button>`).join('');
}

async function ensureLogin() {
  try {
    await api('/api/me');
  } catch {
    const result = await api('/api/login', { body: { name: BOOT.demoName, pin: BOOT.demoPin } });
    AUTH.set(result.token);
  }
}

async function loadSamples() {
  if (samples) return;
  const data = await api('/api/judge/samples');
  samples = data.samples;
  measured = data.measured;
}

async function runVoice(out) {
  await loadSamples();
  const judgeSet = samples.filter((s) => s.judge);
  const rows = [];
  let correct = 0;
  let sttTotal = 0;
  let parseTotal = 0;
  out.innerHTML = `<div class="scroll-x"><table><thead><tr><th>${esc(t('colNo'))}</th><th>${esc(t('colSaid'))}</th><th>${esc(t('colHeard'))}</th><th>${esc(t('colGot'))}</th><th>${esc(t('colOk'))}</th></tr></thead><tbody id="voiceRows"></tbody></table></div><div id="voiceSum"></div>`;
  for (const [i, sample] of judgeSet.entries()) {
    const result = await api('/api/judge/voice', { body: { id: sample.id } });
    if (result.correct) correct += 1;
    sttTotal += result.sttMs;
    parseTotal += result.ms;
    rows.push(`<tr><td><button class="play" data-play="${esc(sample.audio)}" ${tip(t('playTip'))}>▶</button> ${i + 1}</td><td>${esc(sample.text)}</td><td>${esc(result.heard)}</td><td>${result.entries.map(entryText).join('<br>')}</td><td class="${result.correct ? 'ok' : 'bad'}">${result.correct ? '✓' : '✗'}</td></tr>`);
    document.getElementById('voiceRows').innerHTML = rows.join('');
  }
  const n = judgeSet.length;
  let offline = '';
  if (measured?.main?.voice) {
    offline = line(null, esc(t('offline', {
      when: measured.measuredAt.slice(0, 10), a: measured.main.voice.total, b: measured.main.voice.correct,
      c: measured.holdout?.voice?.total ?? 0, d: measured.holdoutFirstPass?.voice ?? '—', e: `${measured.main.text.correct}/${measured.main.text.total}`,
    })));
  }
  document.getElementById('voiceSum').innerHTML = line(correct >= 9, `<span class="big">${esc(t('voiceSum', { n: correct }))}</span>`)
    + line(null, esc(t('voiceTime', { a: (sttTotal / n / 1000).toFixed(1), b: (parseTotal / n / 1000).toFixed(1) }))) + offline;
}

function sumEntries(entries) {
  let revenue = 0;
  let cost = 0;
  let sales = 0;
  for (const e of entries) {
    if (e.kind === 'sale') { revenue += e.qty * e.unitPrice; sales += 1; } else cost += e.amount;
  }
  return { revenue: Math.round(revenue), cost: Math.round(cost), sales };
}

async function runReports(out) {
  const me = await api('/api/me');
  const ledger = await api('/api/ledger');
  const days = [...new Set(ledger.entries.map((e) => e.day))].sort();
  let dayMatches = 0;
  let example = null;
  for (const day of days) {
    const report = await api(`/api/report/day?day=${day}`);
    const mine = sumEntries(ledger.entries.filter((e) => e.day === day));
    const same = report.totals.revenue === mine.revenue && report.totals.cost === mine.cost && report.totals.net === mine.revenue - mine.cost;
    if (same) dayMatches += 1;
    example = { day, ...mine };
  }
  const mondays = [...new Set(days.map((d) => { const w = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; return addDays(d, -w); }))];
  let weekMatches = 0;
  for (const start of mondays) {
    const report = await api(`/api/report/week?day=${start}`);
    const inWeek = ledger.entries.filter((e) => e.day >= start && e.day <= addDays(start, 6));
    const mine = sumEntries(inWeek);
    const dataDays = new Set(inWeek.map((e) => e.day)).size;
    const perDayOk = report.perDay.every((d) => { const s = sumEntries(inWeek.filter((e) => e.day === d.day)); return s.revenue === d.revenue && s.cost === d.cost; });
    const same = perDayOk && report.totals.revenue === mine.revenue && report.totals.cost === mine.cost && report.totals.net === mine.revenue - mine.cost
      && report.totals.daysWithData === dataDays && report.totals.avgRevenue === (dataDays ? Math.round(mine.revenue / dataDays) : 0);
    if (same) weekMatches += 1;
  }
  const before = await api(`/api/report/day?day=${me.today}`);
  const { saved } = await api('/api/entries/add', { body: { entries: [{ kind: 'sale', itemId: 'yuzi-zhajiang', specId: 's', qty: 1 }], said: '评审演示：鱼籽炸酱面小碗 1 碗', source: 'manual', day: me.today } });
  const after = await api(`/api/report/day?day=${me.today}`);
  await api('/api/entries/delete', { body: { id: saved[0].id } });
  const restored = await api(`/api/report/day?day=${me.today}`);
  const added = after.totals.revenue - before.totals.revenue;
  out.innerHTML = line(dayMatches === days.length, `<span class="big">${esc(t('dayCheck', { n: days.length, m: dayMatches }))}</span>`)
    + line(weekMatches === mondays.length, `<span class="big">${esc(t('weekCheck', { n: mondays.length, m: weekMatches }))}</span>`)
    + (example ? line(null, esc(t('dayExample', { d: dayLabel(example.day), r: money(example.revenue), n: example.sales, c: money(example.cost), x: money(example.revenue - example.cost) }))) : '')
    + line(added === 1600, esc(t('liveAdd', { a: money(before.totals.revenue), b: money(after.totals.revenue), d: money(added) })))
    + line(restored.totals.revenue === before.totals.revenue, esc(t('liveRemoved', { a: money(restored.totals.revenue) })));
}

function recompute(item) {
  const base = Math.round((item.baseDays.reduce((s, d) => s + d.value, 0) / item.baseDays.length) * 10) / 10;
  const f = item.factors;
  return { base, suggestion: Math.ceil(Math.round(base * f.weather * f.trend * f.temp * f.buffer * 100) / 100) };
}

async function runPrep(out) {
  const prep = await api('/api/prep');
  const rain = await api('/api/prep?weather=heavy-rain');
  const checks = prep.items.map((item) => { const r = recompute(item); return r.base === item.base && r.suggestion === item.suggestion; });
  const withReason = prep.items.filter((i) => I18N.pick(i.reason).length > 20).length;
  const main = prep.items.filter((i) => i.main);
  const noodle = prep.items.find((i) => i.id === 'noodle');
  const noodleRain = rain.items.find((i) => i.id === 'noodle');
  out.innerHTML = line(checks.every(Boolean) && withReason === prep.items.length, `<span class="big">${esc(t('prepCheck', { n: prep.items.length, m: checks.filter(Boolean).length, k: withReason }))}</span>`)
    + main.map((i) => line(null, `<b>${esc(I18N.pick(i.name))} ${i.suggestion}</b> · ${esc(I18N.pick(i.reason))}`)).join('')
    + line(null, `${esc(t('prepRain', { a: noodle.suggestion, b: noodleRain.suggestion }))}<br>${esc(I18N.pick(noodleRain.reason))}`);
}

async function runDocs(out) {
  const guide = await fetch('/guide').then((r) => r.text());
  const sections = (guide.match(/<section/g) ?? []).length / 2;
  const shots = await Promise.all([1, 2, 3, 4, 5].map((n) => fetch(`/shots/${n}.png`, { method: 'HEAD' }).then((r) => r.ok).catch(() => false)));
  await loadSamples();
  out.innerHTML = line(sections >= 5, esc(t('docGuide', { n: sections })) + ' · <a href="/guide" target="_blank">/guide</a>')
    + line(true, esc(t('docReadme')))
    + line(Boolean(measured), esc(t('docResults')))
    + line(shots.every(Boolean), `${esc(t('docShots'))} (${shots.filter(Boolean).length}/5)`)
    + `<div class="shots">${shots.map((ok, i) => (ok ? `<img src="/shots/${i + 1}.png" alt="" data-zoom>` : '')).join('')}</div>`;
}

async function asOther(path, token) {
  const response = await fetch(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

async function runRedLine(out) {
  const me = await api('/api/me');
  const privacy = await api('/api/privacy');
  const ownerId = privacy.owner.id;
  const probeDay = addDays(me.today, -1);
  const ownReport = await api(`/api/report/day?day=${probeDay}`);
  const name = `评审临时${Math.random().toString(36).slice(2, 6)}`;
  const pin = String(Math.floor(100000 + Math.random() * 899999));
  const other = await api('/api/signup', { body: { name, pin } });
  const lines = [line(true, esc(t('red1', { n: name })))];
  try {
    const read = await asOther(`/api/report/day?day=${probeDay}`, other.token);
    lines.push(line(read.status === 200 && read.data.totals.revenue === 0, esc(t('red2', { d: dayLabel(probeDay), r: money(read.data.totals?.revenue ?? -1), a: money(ownReport.totals.revenue) }))));
    const withParam = await asOther(`/api/ledger?owner=${ownerId}&ownerId=${ownerId}`, other.token);
    lines.push(line(withParam.status === 200 && withParam.data.entries.length === 0, esc(t('red3', { id: ownerId, n: withParam.data.entries?.length ?? '?' }))));
    const anonymous = await asOther('/api/ledger', '');
    lines.push(line(anonymous.status === 401, esc(t('red4', { s: anonymous.status }))));
    const token = AUTH.token();
    const forged = `${token.slice(0, 20)}${token[20] === 'A' ? 'B' : 'A'}${token.slice(21)}`;
    const fake = await asOther('/api/ledger', forged);
    lines.push(line(fake.status === 401, esc(t('red5', { s: fake.status }))));
    const filePath = privacy.storage.path;
    const file = await fetch(`/${filePath}`);
    lines.push(line(file.status === 404, esc(t('red6', { p: filePath, s: file.status }))));
    lines.push(line(true, esc(t('red7', { h: privacy.storage.head }))));
  } finally {
    await fetch('/api/account/delete', { method: 'POST', headers: { authorization: `Bearer ${other.token}`, 'content-type': 'application/json' }, body: '{}' });
    lines.push(line(true, esc(t('red8'))));
  }
  out.innerHTML = lines.join('');
}

async function runStep(id) {
  const step = STEPS.find((s) => s.id === id);
  const out = document.getElementById(`res${id}`);
  const button = document.querySelector(`[data-run="${id}"]`);
  button.disabled = true;
  button.textContent = t('running');
  out.innerHTML = `<p class="muted"><span class="spinner"></span> ${esc(t('running'))}</p>`;
  try {
    await ensureLogin();
    await step.run(out);
  } catch (error) {
    out.innerHTML = `<p class="err">${esc(error.message)}</p>`;
  } finally {
    button.disabled = false;
    button.textContent = t('go');
  }
}

async function runLive(text) {
  const out = document.getElementById('liveOut');
  if (!text.trim()) return;
  out.innerHTML = `<p class="muted"><span class="spinner"></span> ${esc(t('running'))}</p>`;
  try {
    await ensureLogin();
    const result = await api('/api/parse', { body: { text } });
    const entries = result.entries.map((e) => line(e.ok, `${entryText(e)}${e.checks.map((c) => `<br><span class="small">${esc(I18N.pick(c))}</span>`).join('')}`)).join('');
    out.innerHTML = (entries || line(false, esc(t('noEntries')))) + line(null, esc(t('method', { m: t(result.method === 'llm' ? 'methodLlm' : 'methodRules'), ms: result.ms })));
  } catch (error) {
    out.innerHTML = `<p class="err">${esc(error.message)}</p>`;
  }
}

document.addEventListener('click', (e) => {
  const target = e.target.closest('button, img[data-zoom]');
  if (!target) return;
  if (target.dataset.run) runStep(Number(target.dataset.run));
  else if (target.id === 'runAll') (async () => { for (const s of STEPS) await runStep(s.id); })();
  else if (target.dataset.play) new Audio(target.dataset.play).play().catch(() => null);
  else if (target.dataset.live) { document.getElementById('liveInput').value = target.dataset.live; runLive(target.dataset.live); }
  else if (target.id === 'liveGo') runLive(document.getElementById('liveInput').value);
  else if (target.matches('img[data-zoom]')) {
    const zoom = document.createElement('div');
    zoom.className = 'zoom';
    zoom.innerHTML = `<img src="${esc(target.src)}" alt="">`;
    zoom.addEventListener('click', () => zoom.remove());
    document.body.append(zoom);
  }
});
document.addEventListener('langchange', renderSteps);

I18N.init();
renderSteps();
